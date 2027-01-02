"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PencilIcon, TrashIcon } from "@/components/crm/LineIcons";
import {
  FIELD,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from "@/components/crm/purchase-ui";
import type { SiiStatus } from "@/lib/crm/sii-status";

type View = {
  canEdit: boolean;
  status: SiiStatus;
  companyRut?: string;
  userRut?: string;
};

const LABEL = "mb-1 block text-xs font-medium text-muted-strong";

function when(iso: string) {
  return new Date(iso).toLocaleString("es-CL", {
    timeZone: "America/Santiago",
    dateStyle: "short",
    timeStyle: "short",
  });
}

/** Conexión con el SII dentro de Preferencias. Solo la edita un administrador. */
export function SiiConnectionSection() {
  const router = useRouter();
  const [view, setView] = useState<View | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/settings/sii")
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const json = (await res.json()) as View;
        if (active) setView(json);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  async function send(method: "PUT" | "DELETE", body?: unknown) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/sii", {
        method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json().catch(() => ({}))) as View & {
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? "No se pudo guardar");
        return;
      }
      setView(json);
      setMode("view");
      router.refresh();
    } catch {
      setError("Error de red");
    } finally {
      setSaving(false);
    }
  }

  const status = view?.status;
  const configured = status?.configured ?? false;

  return (
    <section className="mt-3 border-t border-border pt-3">
      <h3 className="text-xs font-medium text-muted">Conexión con el SII</h3>
      <div className="py-3 text-sm">
        {failed ? (
          <p className="text-danger">No se pudo cargar la conexión.</p>
        ) : !view || !status ? (
          <p className="text-muted">Cargando…</p>
        ) : mode === "edit" ? (
          <form
            autoComplete="off"
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void send("PUT", {
                companyRut: data.get("companyRut"),
                userRut: data.get("userRut"),
                password: data.get("siiPassword"),
                apiKey: data.get("apiKey"),
                monthlyLimit: Number(data.get("monthlyLimit")),
              });
            }}
          >
            <p className="text-xs text-muted">
              Usa un usuario autorizado con permisos limitados, no la clave
              principal de la empresa. En cada consulta, la clave se envía a
              SimpleAPI, la empresa que lee el SII.
            </p>
            <label className="block">
              <span className={LABEL}>RUT de la empresa</span>
              <input
                name="companyRut"
                required
                defaultValue={view.companyRut}
                placeholder="76.123.456-7"
                className={FIELD}
              />
            </label>
            <label className="block">
              <span className={LABEL}>RUT del usuario autorizado</span>
              <input
                name="userRut"
                required
                defaultValue={view.userRut}
                placeholder="12.345.678-9"
                className={FIELD}
              />
            </label>
            <label className="block">
              <span className={LABEL}>Clave del SII de ese usuario</span>
              <input
                name="siiPassword"
                type="password"
                autoComplete="new-password"
                required={!configured}
                placeholder={configured ? "Guardada. Escribe para cambiarla" : ""}
                className={FIELD}
              />
            </label>
            <label className="block">
              <span className={LABEL}>API key de SimpleAPI</span>
              <input
                name="apiKey"
                type="password"
                autoComplete="new-password"
                required={!configured}
                placeholder={configured ? "Guardada. Escribe para cambiarla" : ""}
                className={FIELD}
              />
            </label>
            <label className="block">
              <span className={LABEL}>Plan de SimpleAPI</span>
              <select
                name="monthlyLimit"
                defaultValue={configured ? status.monthlyLimit : 10}
                className={FIELD}
              >
                <option value={10}>10 consultas al mes (gratis)</option>
                <option value={100}>100 consultas al mes</option>
                <option value={1000}>1.000 consultas al mes</option>
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setError(null);
                  setMode("view");
                }}
                className={SECONDARY_BUTTON}
              >
                Cancelar
              </button>
              <button type="submit" disabled={saving} className={PRIMARY_BUTTON}>
                {saving ? "Guardando…" : "Guardar"}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-foreground">
                {!configured
                  ? "Sin conectar"
                  : status.blocked
                    ? "En pausa"
                    : "Conectado"}
              </p>
              <p className="text-xs text-muted">
                {configured
                  ? `${status.used} de ${status.monthlyLimit} consultas usadas este mes. ${
                      status.lastSuccessAt
                        ? `Última actualización: ${when(status.lastSuccessAt)}.`
                        : "Aún sin actualizar: abre Compras para traer las facturas."
                    }`
                  : "Trae las facturas de compra sin subir archivos."}
              </p>
              {status.lastError ? (
                <p className="mt-1 break-words text-xs text-danger">
                  {status.lastError}
                </p>
              ) : null}
              {!view.canEdit ? (
                <p className="mt-1 text-xs text-muted">
                  Solo un administrador puede cambiarla.
                </p>
              ) : null}
            </div>
            {!view.canEdit ? null : configured ? (
              <div className="flex shrink-0 gap-0.5">
                <button
                  type="button"
                  aria-label="Editar conexión con el SII"
                  title="Editar"
                  onClick={() => setMode("edit")}
                  className="rounded-full p-1.5 text-primary-text hover:bg-primary-soft"
                >
                  <PencilIcon />
                </button>
                <button
                  type="button"
                  aria-label="Eliminar conexión con el SII"
                  title="Eliminar"
                  onClick={() => setMode("delete")}
                  className="rounded-full p-1.5 text-danger hover:bg-danger-soft"
                >
                  <TrashIcon />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setMode("edit")}
                className={`shrink-0 ${SECONDARY_BUTTON}`}
              >
                Conectar
              </button>
            )}
          </div>
        )}
        {mode === "delete" ? (
          <div className="mt-3 space-y-2">
            <p className="text-muted-strong">
              ¿Eliminar la conexión y la clave guardada? Las compras ya
              importadas se mantienen.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setMode("view")}
                className={SECONDARY_BUTTON}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void send("DELETE")}
                className="rounded-full bg-danger-solid px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                Eliminar
              </button>
            </div>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="mt-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
