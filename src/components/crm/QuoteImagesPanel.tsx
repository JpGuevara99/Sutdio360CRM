"use client";

import { useRef, useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  CloseIcon,
  ImageIcon,
  PencilIcon,
  TrashIcon,
} from "@/components/crm/LineIcons";
import {
  MAX_QUOTE_IMAGES,
  MAX_QUOTE_IMAGE_BYTES,
  MAX_QUOTE_IMAGE_CAPTION,
  quoteImageUrl,
  type SerializedQuoteImage,
} from "@/lib/crm/quote-images";

/** Lado mayor con el que se guarda la imagen (suficiente para una hoja A4). */
const MAX_SIDE = 2000;

/**
 * Comprime la imagen en el navegador a JPEG (fondo blanco para PNG con
 * transparencia) hasta que pese menos que el máximo permitido.
 */
async function compressImage(
  file: File,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  try {
    // Margen bajo el máximo: el servidor mide los bytes ya decodificados.
    const limit = MAX_QUOTE_IMAGE_BYTES * 0.95;
    for (const side of [MAX_SIDE, 1600, 1280, 1024]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      for (const quality of [0.88, 0.8, 0.7]) {
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const bytes = Math.floor(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);
        if (bytes <= limit) return { dataUrl, width, height };
      }
    }
    throw new Error("too-big");
  } finally {
    bitmap.close();
  }
}

/**
 * Imágenes adjuntas a la cotización (p. ej. renders de SketchUp). Se agregan
 * al final del PDF, en páginas propias con el mismo encabezado.
 */
export function QuoteImagesPanel({
  quoteId,
  initialImages,
}: {
  quoteId: string;
  initialImages: SerializedQuoteImage[];
}) {
  const [images, setImages] = useState(initialImages);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const remaining = MAX_QUOTE_IMAGES - images.length;

  async function onFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    setError(null);
    const files = Array.from(list).slice(0, Math.max(0, remaining));
    if (list.length > files.length) {
      setError(`Máximo ${MAX_QUOTE_IMAGES} imágenes por cotización`);
    }
    for (const file of files) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
        setError(`${file.name}: usa una imagen JPG o PNG`);
        continue;
      }
      setUploading((n) => n + 1);
      try {
        const compressed = await compressImage(file);
        const res = await fetch(`/api/quotes/${quoteId}/images`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...compressed, caption: "" }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          image?: SerializedQuoteImage;
          error?: string;
        };
        if (!res.ok || !data.image) {
          setError(`${file.name}: ${data.error ?? "no se pudo subir"}`);
          continue;
        }
        setImages((prev) => [...prev, data.image!]);
      } catch (e) {
        setError(
          `${file.name}: ${e instanceof Error && e.message === "too-big" ? "la imagen es demasiado pesada" : "no se pudo leer la imagen"}`,
        );
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  async function patchImage(id: string, body: { caption?: string; move?: "up" | "down" }) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/quotes/${quoteId}/images/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        images?: SerializedQuoteImage[];
        error?: string;
      };
      if (!res.ok || !data.images) {
        setError(data.error ?? "No se pudo guardar el cambio");
        return false;
      }
      setImages(data.images);
      return true;
    } catch {
      setError("Error de red al guardar");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function saveCaption(id: string) {
    const ok = await patchImage(id, { caption: captionDraft.trim() });
    if (ok) setEditingId(null);
  }

  async function removeImage(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/quotes/${quoteId}/images/${id}`, { method: "DELETE" });
      if (!res.ok) {
        setError("No se pudo quitar la imagen");
        return;
      }
      setImages((prev) => prev.filter((img) => img.id !== id));
      setConfirmDeleteId(null);
    } catch {
      setError("Error de red al quitar la imagen");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-foreground">Imágenes para el cliente</h3>
          <p className="mt-1 text-xs text-muted">
            Renders o fotos (p. ej. desde SketchUp). Van al final del PDF, en una página aparte con
            el mismo encabezado. Opcional, hasta {MAX_QUOTE_IMAGES}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={remaining <= 0 || uploading > 0}
          className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm text-foreground hover:bg-hover disabled:opacity-60"
        >
          <ImageIcon />
          {uploading > 0 ? "Subiendo…" : "Agregar imagen"}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(e) => void onFiles(e.target.files)}
        />
      </div>

      {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}

      {images.length > 0 ? (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {images.map((img, index) => (
            <li
              key={img.id}
              className="overflow-hidden rounded-lg border border-border bg-surface-muted"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={quoteImageUrl(img)}
                alt={img.caption || `Imagen ${index + 1}`}
                className="aspect-[4/3] w-full bg-white object-contain"
              />
              <div className="space-y-2 p-2.5">
                {editingId === img.id ? (
                  <div className="flex gap-1.5">
                    <input
                      autoFocus
                      value={captionDraft}
                      maxLength={MAX_QUOTE_IMAGE_CAPTION}
                      onChange={(e) => setCaptionDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void saveCaption(img.id);
                        } else if (e.key === "Escape") {
                          setEditingId(null);
                        }
                      }}
                      placeholder="Texto bajo la imagen"
                      aria-label="Texto bajo la imagen"
                      className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 py-1 text-sm outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={() => void saveCaption(img.id)}
                      disabled={busyId === img.id}
                      title="Guardar"
                      aria-label="Guardar texto"
                      className="rounded-lg bg-brand px-2 text-white hover:bg-brand-hover disabled:opacity-60"
                    >
                      <CheckIcon />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      title="Cancelar"
                      aria-label="Cancelar"
                      className="rounded-lg border border-border px-2 text-muted hover:bg-hover"
                    >
                      <CloseIcon />
                    </button>
                  </div>
                ) : (
                  <p
                    className={`min-h-5 text-sm ${img.caption ? "text-foreground" : "text-muted"}`}
                  >
                    {img.caption || "Sin texto"}
                  </p>
                )}
                {confirmDeleteId === img.id ? (
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-muted-strong">¿Quitar esta imagen?</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-full border border-border px-2.5 py-0.5 text-muted-strong hover:bg-hover"
                      >
                        No
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeImage(img.id)}
                        disabled={busyId === img.id}
                        className="rounded-full bg-danger-solid px-2.5 py-0.5 text-white disabled:opacity-60"
                      >
                        Quitar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <div className="flex gap-1">
                      <IconButton
                        label="Mover antes"
                        disabled={index === 0 || busyId !== null}
                        onClick={() => void patchImage(img.id, { move: "up" })}
                      >
                        <ArrowUpIcon />
                      </IconButton>
                      <IconButton
                        label="Mover después"
                        disabled={index === images.length - 1 || busyId !== null}
                        onClick={() => void patchImage(img.id, { move: "down" })}
                      >
                        <ArrowDownIcon />
                      </IconButton>
                    </div>
                    <div className="flex gap-1">
                      <IconButton
                        label="Editar texto"
                        onClick={() => {
                          setCaptionDraft(img.caption);
                          setEditingId(img.id);
                        }}
                      >
                        <PencilIcon />
                      </IconButton>
                      <IconButton
                        label="Quitar imagen"
                        danger
                        onClick={() => setConfirmDeleteId(img.id)}
                      >
                        <TrashIcon />
                      </IconButton>
                    </div>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`rounded-lg p-1.5 hover:bg-hover disabled:opacity-40 ${danger ? "text-danger" : "text-muted-strong"}`}
    >
      {children}
    </button>
  );
}
