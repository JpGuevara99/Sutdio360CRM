import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/api-session";
import { clientFullName } from "@/lib/crm/labels";
import { projectDisplayName } from "@/lib/crm/project-codes";
import type { SearchEntry } from "@/lib/crm/search-index";
import { loadTaskItems } from "@/lib/crm/task-items";
import { compareTasks, formatTaskDay } from "@/lib/crm/tasks";
import { db } from "@/lib/db";

/**
 * Todo lo que encuentra el buscador de la barra general. Se pide una vez al
 * abrirlo y se filtra en el navegador: así escribir no gasta lecturas.
 */
export async function GET(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;

  const [projects, clients, tasks] = await Promise.all([
    db.listProjects(),
    db.listClients(),
    loadTaskItems(),
  ]);
  const newestFirst = (a: { createdAt: Date }, b: { createdAt: Date }) =>
    b.createdAt.getTime() - a.createdAt.getTime();
  const phoneText = (phone: string | null) =>
    phone ? `${phone} ${phone.replace(/\D/g, "")}` : "";

  const entries: SearchEntry[] = [
    ...clients
      .filter((c) => !c.deletedAt)
      .sort(newestFirst)
      .map((c): SearchEntry => ({
        kind: "client",
        id: c.id,
        title: clientFullName(c),
        detail: [c.phone, c.email].filter(Boolean).join(" · "),
        code: c.leadCode,
        href: `/clientes/${c.id}`,
        extra: [phoneText(c.phone), c.address].filter(Boolean).join(" "),
        done: false,
      })),
    ...projects
      .filter((p) => !p.deletedAt)
      .sort(newestFirst)
      .map((p): SearchEntry => ({
        kind: "project",
        id: p.id,
        title: projectDisplayName({
          title: p.title,
          address: p.client.address,
        }),
        detail: [clientFullName(p.client), p.client.address]
          .filter(Boolean)
          .join(" · "),
        code: p.publicCode,
        href: `/proyectos/${p.id}`,
        extra: phoneText(p.client.phone),
        done: false,
      })),
    ...tasks.sort(compareTasks).map((t): SearchEntry => {
      const done = t.status === "COMPLETADA";
      return {
        kind: "task",
        id: t.id,
        title: t.title,
        detail: [
          done
            ? "Completada"
            : t.dueDate
              ? `Vence ${formatTaskDay(t.dueDate)}`
              : "Sin fecha",
          t.link?.name,
        ]
          .filter(Boolean)
          .join(" · "),
        code: null,
        href:
          t.kind === "followUp" && t.link
            ? `/proyectos/${t.link.id}`
            : `/tareas?tarea=${encodeURIComponent(t.id)}`,
        extra: [t.link?.clientName, t.responsible].filter(Boolean).join(" "),
        done,
      };
    }),
  ];
  return NextResponse.json({ entries });
}
