import { quoteImageUrl, type SerializedQuoteImage } from "@/lib/crm/quote-images";

/** Imágenes adjuntas, al final de la vista previa (página aparte al imprimir). */
export function QuoteImagesPrintSection({ images }: { images: SerializedQuoteImage[] }) {
  if (images.length === 0) return null;
  return (
    <section className="mt-10 border-t border-neutral-300 pt-6 text-neutral-900 print:break-before-page print:border-0 print:pt-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
        Imágenes de referencia
      </p>
      <div className="mt-4 space-y-6">
        {images.map((img, index) => (
          <figure key={img.id} className="break-inside-avoid">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={quoteImageUrl(img)}
              alt={img.caption || `Imagen ${index + 1}`}
              className="mx-auto max-h-[60vh] w-auto max-w-full border border-neutral-300 object-contain print:max-h-[11cm]"
            />
            {img.caption ? (
              <figcaption className="mt-2 text-center text-xs text-neutral-500">
                {img.caption}
              </figcaption>
            ) : null}
          </figure>
        ))}
      </div>
    </section>
  );
}
