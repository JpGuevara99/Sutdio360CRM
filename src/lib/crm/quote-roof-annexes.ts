import { roofDraftTitle } from "@/lib/crm/roof-drafts";
import type { RoofDraftSnapshot } from "@/lib/crm/types";
import { db } from "@/lib/db";

export type QuoteRoofAnnex = {
  id: string;
  title: string;
  snapshot: RoofDraftSnapshot;
  showCosts: boolean;
  showScheme: boolean;
  showMaterials: boolean;
};

/** Borradores del Smart Optimizer que se muestran en la cotización. */
export async function loadQuoteRoofAnnexes(quoteId: string): Promise<QuoteRoofAnnex[]> {
  const drafts = await db.listRoofDrafts();
  return drafts
    .filter(
      (d) =>
        d.quoteId === quoteId &&
        d.showInQuote &&
        d.snapshot &&
        (d.showSchemeInQuote || d.showMaterialsInQuote),
    )
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((d) => ({
      id: d.id,
      title: roofDraftTitle(d),
      snapshot: d.snapshot!,
      showCosts: d.showCostsInQuote,
      showScheme: d.showSchemeInQuote,
      showMaterials: d.showMaterialsInQuote,
    }));
}
