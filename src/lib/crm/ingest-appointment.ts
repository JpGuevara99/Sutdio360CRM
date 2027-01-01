import { db } from "@/lib/db";
import { getAppUrl } from "@/lib/env";
import { isGoogleConfigured } from "@/lib/google/auth";
import {
  annotateCalendarEvent,
  isLikelyAppointmentBooking,
  listRecentCalendarEvents,
  parseAppointmentEvent,
  type ParsedAppointment,
} from "@/lib/google/calendar";
import { ensureProjectDriveFolder } from "@/lib/crm/drive-sync";
import { autoVisitTitle, formatEntityCode } from "@/lib/crm/project-codes";
import { queueClientMatchReviews } from "@/lib/crm/client-match";
import { createIndependentClient } from "@/lib/crm/upsert-client";

function sameText(a: string | null | undefined, b: string | null | undefined) {
  return (a?.trim() || null) === (b?.trim() || null);
}

function sameTime(a: Date, b: Date) {
  return a.getTime() === b.getTime();
}

async function materializeAppointment(parsed: ParsedAppointment) {
  const existing = await db.getProjectByCalendarEventId(parsed.calendarEventId);
  if (existing) {
    // Solo se escribe lo que cambió: cada escritura cuesta cuota y además
    // vacía la caché de clientes, proyectos y visitas.
    let changed = false;
    const client = existing.client;
    // El nombre solo sigue a la cita mientras sea el automático: si alguien lo
    // editó en el CRM, la sincronización no lo pisa.
    // Se mira antes de actualizar al cliente, con el nombre que tenía.
    const hasAutoTitle =
      !existing.title?.trim() ||
      sameText(existing.title, autoVisitTitle(client));
    if (
      !sameText(client.firstName, parsed.firstName) ||
      !sameText(client.lastName, parsed.lastName) ||
      !sameText(client.email, parsed.email) ||
      !sameText(client.phone, parsed.phone) ||
      !sameText(client.address, parsed.address)
    ) {
      await db.updateClient(client.id, {
        firstName: parsed.firstName,
        lastName: parsed.lastName,
        email: parsed.email,
        phone: parsed.phone,
        address: parsed.address,
      });
      changed = true;
    }

    const visit = existing.visits[0];
    const notes = parsed.rawDescription ?? visit?.notes ?? null;
    if (
      visit &&
      (!sameTime(visit.bookedAt, parsed.bookedAt) ||
        !sameTime(visit.scheduledAt, parsed.scheduledAt) ||
        !sameText(visit.notes, notes))
    ) {
      await db.updateVisit(visit.id, {
        bookedAt: parsed.bookedAt,
        scheduledAt: parsed.scheduledAt,
        notes,
      });
      changed = true;
    }

    const title = autoVisitTitle(parsed);
    if (hasAutoTitle && !sameText(existing.title, title)) {
      await db.updateProject(existing.id, { title });
      changed = true;
    }

    if (!changed) return { project: existing, created: false, updated: false };
    const refreshed = await db.getProjectById(existing.id);
    return { project: refreshed ?? existing, created: false, updated: true };
  }

  const client = await createIndependentClient({
    firstName: parsed.firstName,
    lastName: parsed.lastName,
    email: parsed.email,
    phone: parsed.phone,
    address: parsed.address,
  });

  const publicCode = await db.nextPublicCode();

  const project = await db.createProject({
    publicCode,
    clientId: client.id,
    status: "RESERVADO",
    title: autoVisitTitle(client),
    calendarEventId: parsed.calendarEventId,
  });

  await db.createVisit({
    projectId: project.id,
    scheduledAt: parsed.scheduledAt,
    bookedAt: parsed.bookedAt,
    durationMin: parsed.durationMin,
    timezone: "America/Santiago",
    source: "APPOINTMENT_SCHEDULE",
    notes: parsed.rawDescription,
  });

  try {
    await ensureProjectDriveFolder(project.id);
  } catch (error) {
    console.error("materializeAppointment: Drive folder failed", error);
  }

  if (isGoogleConfigured()) {
    try {
      await annotateCalendarEvent({
        eventId: parsed.calendarEventId,
        publicCode: formatEntityCode(project.publicCode),
        projectUrl: `${getAppUrl()}/proyectos/${project.id}`,
        address: parsed.address,
      });
    } catch (error) {
      console.error("Failed to annotate calendar event", error);
    }
  }

  const refreshed = await db.getProjectById(project.id);
  if (!refreshed) {
    throw new Error("Project missing after create");
  }

  try {
    await queueClientMatchReviews({
      client,
      projectId: project.id,
    });
  } catch (error) {
    console.error("materializeAppointment: client match review failed", error);
  }

  return { project: refreshed, created: true, updated: false };
}

async function saveVersionsIfChanged(
  previous: Record<string, string>,
  next: Record<string, string>,
) {
  const prevKeys = Object.keys(previous);
  const nextKeys = Object.keys(next);
  const same =
    prevKeys.length === nextKeys.length &&
    nextKeys.every((key) => previous[key] === next[key]);
  if (!same) await db.setCalendarEventVersions(next);
}

export async function syncAppointmentsFromCalendar(options?: {
  forceFull?: boolean;
}) {
  if (!isGoogleConfigured()) {
    return {
      ok: false as const,
      error: "Google Calendar is not configured",
      created: 0,
      updated: 0,
      unchanged: 0,
      skipped: 0,
      scanned: 0,
    };
  }

  const syncToken = options?.forceFull
    ? null
    : await db.getCalendarSyncToken();

  const { events, nextSyncToken } = await listRecentCalendarEvents({
    syncToken,
  });

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let unchanged = 0;
  const samples: string[] = [];

  // Citas ya procesadas con la misma versión de Google: se saltan sin tocar
  // Firestore. Antes cada cita de la ventana costaba ~15 lecturas y 3
  // escrituras en cada sincronización automática (cada minuto).
  const previousVersions = await db.getCalendarEventVersions();
  // En un escaneo de ventana se descartan las citas que ya no aparecen; en uno
  // incremental (syncToken) solo llegan las cambiadas, así que se conserva todo.
  const versions: Record<string, string> = syncToken
    ? { ...previousVersions }
    : {};
  if (!syncToken) {
    for (const event of events) {
      const id = event.id;
      if (id && previousVersions[id]) versions[id] = previousVersions[id];
    }
  }

  for (const event of [...events].sort((a, b) => {
    // Asignar P- por orden de reserva (created), no por fecha de visita
    const aCreated = a.created ? new Date(a.created).getTime() : 0;
    const bCreated = b.created ? new Date(b.created).getTime() : 0;
    if (aCreated !== bCreated) return aCreated - bCreated;
    const aStart = a.start?.dateTime ?? a.start?.date ?? "";
    const bStart = b.start?.dateTime ?? b.start?.date ?? "";
    return aStart.localeCompare(bStart);
  })) {
    const parsed = parseAppointmentEvent(event);
    if (!parsed) {
      skipped += 1;
      continue;
    }

    if (!isLikelyAppointmentBooking(event, parsed)) {
      skipped += 1;
      if (samples.length < 5) {
        samples.push(
          `${parsed.scheduledAt.toISOString().slice(0, 16)} · ${parsed.summary || "(sin título)"}`,
        );
      }
      continue;
    }

    const version = event.updated ?? null;
    if (version && previousVersions[parsed.calendarEventId] === version) {
      unchanged += 1;
      skipped += 1;
      continue;
    }

    try {
      const result = await materializeAppointment(parsed);
      if (result.created) created += 1;
      else skipped += 1;
      if (result.updated) updated += 1;
      if (version) versions[parsed.calendarEventId] = version;
    } catch (error) {
      await saveVersionsIfChanged(previousVersions, versions);
      throw error;
    }
  }

  await saveVersionsIfChanged(previousVersions, versions);

  // Only persist sync token on incremental syncs; full window scans stay window-based
  if (nextSyncToken && syncToken) {
    await db.setCalendarSyncToken(nextSyncToken);
  }

  return {
    ok: true as const,
    created,
    updated,
    unchanged,
    skipped,
    scanned: events.length,
    hint:
      created === 0
        ? "Si tu cita de las 9:00 no apareció, revisa que esté en el Calendar de contacto@studio360.cl y vuelve a sincronizar."
        : null,
    skippedSamples: samples,
  };
}

export async function ingestSingleParsedAppointment(
  parsed: ParsedAppointment,
) {
  return materializeAppointment(parsed);
}
