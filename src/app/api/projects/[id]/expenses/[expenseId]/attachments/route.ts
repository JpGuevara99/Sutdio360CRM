import { NextResponse } from "next/server";
import { formatInTimeZone } from "date-fns-tz";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recordAudit } from "@/lib/crm/audit";
import { ensureProjectDriveFolder } from "@/lib/crm/drive-sync";
import { MAX_UPLOAD_BYTES, isBlockedUpload } from "@/lib/crm/file-safety";
import { PROJECT_EXPENSE_CATEGORY_LABELS } from "@/lib/crm/labels";
import { describeExpense } from "@/lib/crm/project-expense-audit";
import { serializeExpense } from "@/lib/crm/project-expense-metrics";
import { formatGoogleAuthError, isGoogleConfigured } from "@/lib/google/auth";
import {
  findOrCreateChildFolder,
  trashDriveFile,
  uploadFileToFolder,
} from "@/lib/google/drive";
import { db } from "@/lib/db";

const TZ = "America/Santiago";
/** Subcarpeta del proyecto donde quedan los comprobantes de gastos. */
const EXPENSES_FOLDER_NAME = "Gastos";

function safeName(text: string): string {
  return text.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();
}

async function loadExpense(projectId: string, expenseId: string) {
  const expense = await db.getProjectExpenseById(expenseId);
  if (!expense || expense.projectId !== projectId) return null;
  return expense;
}

/** Sube un comprobante a Drive: carpeta del proyecto › Gastos. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; expenseId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isGoogleConfigured()) {
    return NextResponse.json(
      { error: "Google Drive no está configurado" },
      { status: 503 },
    );
  }

  const { id, expenseId } = await context.params;
  const expense = await loadExpense(id, expenseId);
  if (!expense) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      {
        error: `El archivo supera el máximo de ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB`,
      },
      { status: 413 },
    );
  }
  const mimeType = file.type || "application/octet-stream";
  if (isBlockedUpload(file.name, mimeType)) {
    return NextResponse.json(
      {
        error:
          "Ese tipo de archivo no se permite (puede ejecutar código). Súbelo como PDF o imagen.",
      },
      { status: 415 },
    );
  }

  let project = await db.getProjectById(id);
  if (!project) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  let folderId: string;
  try {
    if (!project.driveFolderId) {
      project = await ensureProjectDriveFolder(id);
    }
    if (!project?.driveFolderId) {
      return NextResponse.json(
        { error: "No hay carpeta Drive para este proyecto" },
        { status: 400 },
      );
    }
    folderId = (
      await findOrCreateChildFolder({
        parentId: project.driveFolderId,
        name: EXPENSES_FOLDER_NAME,
      })
    ).folderId;
  } catch (error) {
    return NextResponse.json(
      { error: formatGoogleAuthError(error) },
      { status: 502 },
    );
  }

  // "2026-12-13 Materiales F5521 - factura.pdf": ordenado por fecha en Drive.
  const prefix = [
    formatInTimeZone(expense.expenseDate, TZ, "yyyy-MM-dd"),
    PROJECT_EXPENSE_CATEGORY_LABELS[expense.category],
    expense.invoiceNumber.trim() ? `F${expense.invoiceNumber.trim()}` : null,
  ]
    .filter(Boolean)
    .join(" ");
  const fileName = safeName(`${prefix} - ${file.name}`).slice(0, 180);

  const uploaded = await uploadFileToFolder({
    folderId,
    fileName,
    mimeType,
    buffer: Buffer.from(await file.arrayBuffer()),
  });

  const fresh = (await loadExpense(id, expenseId)) ?? expense;
  const updated = await db.updateProjectExpense(expenseId, {
    attachments: [
      ...fresh.attachments,
      {
        driveFileId: uploaded.fileId,
        name: fileName,
        mimeType: uploaded.mimeType,
        webViewLink: uploaded.webViewLink,
        uploadedAt: new Date(),
      },
    ],
  });
  await recordAudit({
    action: "PROJECT_EXPENSE_ATTACHMENT_ADD",
    actorEmail: session.email,
    target: id,
    detail: `${project.publicCode}: ${fileName} → ${describeExpense(updated)}`,
  });
  return NextResponse.json(
    { expense: serializeExpense(updated) },
    { status: 201 },
  );
}

/** Quita un comprobante: el archivo va a la papelera de Drive. */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; expenseId: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id, expenseId } = await context.params;
  const expense = await loadExpense(id, expenseId);
  if (!expense) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const driveFileId = new URL(request.url).searchParams.get("driveFileId");
  const attachment = expense.attachments.find(
    (a) => a.driveFileId === driveFileId,
  );
  if (!attachment) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (isGoogleConfigured()) {
    try {
      await trashDriveFile(attachment.driveFileId);
    } catch (error) {
      console.error("No se pudo mover el comprobante a la papelera", error);
    }
  }
  const updated = await db.updateProjectExpense(expenseId, {
    attachments: expense.attachments.filter(
      (a) => a.driveFileId !== attachment.driveFileId,
    ),
  });
  const project = await db.getProjectById(id);
  await recordAudit({
    action: "PROJECT_EXPENSE_ATTACHMENT_DELETE",
    actorEmail: session.email,
    target: id,
    detail: `${project?.publicCode ?? "Proyecto"}: ${attachment.name} ← ${describeExpense(updated)}`,
  });
  return NextResponse.json({ expense: serializeExpense(updated) });
}
