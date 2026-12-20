import { RoofDrawingSvg } from "@/components/crm/RoofDrawingSvg";
import type { QuoteRoofAnnex } from "@/lib/crm/quote-roof-annexes";
import { fmt } from "@/lib/crm/roof-optimizer";

/** Anexo de la cotización: esquema de planchas y resumen de compra. */
export function QuoteRoofAnnexView({ annex }: { annex: QuoteRoofAnnex }) {
  const { snapshot, showCosts, showScheme, showMaterials } = annex;
  return (
    <section className="mt-10 border-t border-neutral-300 pt-6 text-neutral-900 print:break-before-page print:border-0 print:pt-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
        Medición del techo
      </p>
      <h2 className="mt-1 text-lg font-semibold">{annex.title}</h2>
      <p className="text-sm">{snapshot.headline}</p>
      <p className="mt-1 text-xs text-neutral-500">
        {snapshot.facts.map((f) => `${f.label}: ${f.value}`).join(" · ")}
      </p>
      {showScheme ? (
        <div className="mx-auto mt-4 max-w-xl">
          <RoofDrawingSvg drawing={snapshot.drawing} tone="document" />
        </div>
      ) : null}
      {showMaterials ? (
        <>
          <table className="mt-5 w-full text-sm">
            <thead>
              <tr className="bg-neutral-800 text-left text-xs font-semibold text-white">
                <th className="px-3 py-2">Material</th>
                <th className="px-3 py-2 text-right">Cantidad</th>
                {showCosts ? <th className="px-3 py-2">Proveedor</th> : null}
                {showCosts ? (
                  <th className="px-3 py-2 text-right">Costo</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {snapshot.rows.map((r) => (
                <tr key={r.slot} className="border-b border-neutral-200">
                  <td className="px-3 py-2">{r.description}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {fmt(r.quantity, 0)} un.
                  </td>
                  {showCosts ? (
                    <td className="px-3 py-2">{r.supplierName}</td>
                  ) : null}
                  {showCosts ? (
                    <td className="px-3 py-2 text-right tabular-nums">
                      ${fmt(r.total, 0)}
                    </td>
                  ) : null}
                </tr>
              ))}
              {showCosts ? (
                <tr className="font-semibold">
                  <td className="px-3 py-2">Total materiales</td>
                  <td />
                  <td />
                  <td className="px-3 py-2 text-right tabular-nums">
                    ${fmt(snapshot.total, 0)}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-neutral-500">
            Cálculo referencial: las cantidades se confirman en terreno antes de
            comprar.
          </p>
        </>
      ) : null}
    </section>
  );
}
