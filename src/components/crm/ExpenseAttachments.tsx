"use client";

import { useRef, useState } from "react";
import type { SerializedExpense } from "@/lib/crm/project-expense-metrics";

const ACCEPT = "application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.heic,.xlsx,.xls,.doc,.docx";

/** Sube los comprobantes elegidos a un gasto ya guardado. Devuelve el error, si hubo. */
export async function uploadExpenseAttachments(
  projectId: string,
  expenseId: string,
  files: File[],
): Promise<string | null> {
  const failed: string[] = [];
  let reason: string | null = null;
  for (const file of files) {
    const body = new FormData();
    body.append("file", file);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/expenses/${expenseId}/attachments`,
        { method: "POST", body },
      );
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        reason = json.error ?? (res.status === 413 ? "Archivo muy grande" : null);
        failed.push(file.name);
      }
    } catch {
      failed.push(file.name);
      reason = "Error de red";
    }
  }
  if (failed.length === 0) return null;
  return `El gasto se guardó, pero no se pudo adjuntar ${failed.join(", ")}${reason ? `: ${reason}` : ""}.`;
}

/** Selector opcional de comprobantes para el formulario de gasto. */
export function ExpenseAttachmentPicker({
  files,
  onChange,
  existingCount = 0,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  existingCount?: number;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="text-sm">
      <span className="mb-1 block text-muted">
        Comprobantes de pago (opcional)
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-strong hover:bg-hover"
        >
          <ClipIcon />
          Adjuntar archivo
        </button>
        {existingCount > 0 ? (
          <span className="text-xs text-muted">
            Ya tiene {existingCount}{" "}
            {existingCount === 1 ? "comprobante" : "comprobantes"}
          </span>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            onChange([...files, ...picked]);
            e.target.value = "";
          }}
        />
      </div>
      {files.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="flex items-center justify-between gap-2 rounded-lg bg-surface-muted px-2.5 py-1 text-xs"
            >
              <span className="truncate text-foreground">{file.name}</span>
              <button
                type="button"
                onClick={() => onChange(files.filter((_, i) => i !== index))}
                className="shrink-0 rounded-full px-1.5 text-muted hover:text-danger"
                aria-label={`Quitar ${file.name}`}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-1 text-xs text-muted">
        Se guardan en la carpeta Drive del proyecto, en la subcarpeta Gastos.
      </p>
    </div>
  );
}

/** Factura y comprobantes de un gasto, en las listas. */
export function ExpenseAttachmentList({
  projectId,
  expense,
  onChanged,
}: {
  projectId: string;
  expense: SerializedExpense;
  onChanged: () => void;
}) {
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!expense.invoiceNumber && expense.attachments.length === 0) return null;

  async function remove(driveFileId: string, name: string) {
    if (!window.confirm(`¿Quitar el comprobante "${name}"? Irá a la papelera de Drive.`)) {
      return;
    }
    setRemoving(driveFileId);
    setError(null);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/expenses/${expense.id}/attachments?driveFileId=${encodeURIComponent(driveFileId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) setError("No se pudo quitar el comprobante");
      else onChanged();
    } catch {
      setError("Error de red");
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="mt-1 space-y-0.5 text-xs">
      {expense.invoiceNumber ? (
        <p className="text-muted-strong">Factura N° {expense.invoiceNumber}</p>
      ) : null}
      {expense.attachments.map((a) => (
        <p key={a.driveFileId} className="flex items-center gap-1">
          <ClipIcon />
          {a.webViewLink ? (
            <a
              href={a.webViewLink}
              target="_blank"
              rel="noreferrer"
              className="truncate text-primary hover:underline"
            >
              {a.name}
            </a>
          ) : (
            <span className="truncate">{a.name}</span>
          )}
          <button
            type="button"
            disabled={removing === a.driveFileId}
            onClick={() => void remove(a.driveFileId, a.name)}
            className="shrink-0 rounded-full px-1 text-muted hover:text-danger"
            aria-label={`Quitar ${a.name}`}
            title="Quitar comprobante"
          >
            ×
          </button>
        </p>
      ))}
      {error ? <p className="text-danger">{error}</p> : null}
    </div>
  );
}

function ClipIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="shrink-0"
    >
      <path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" />
    </svg>
  );
}
