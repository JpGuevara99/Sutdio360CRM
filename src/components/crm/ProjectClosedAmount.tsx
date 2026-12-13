"use client";

import { useRouter } from "next/navigation";
import { ClosedAmountEditor } from "@/components/crm/ClosedAmountEditor";

/** Monto de cierre editable en la ficha del proyecto (refresca notas e historial). */
export function ProjectClosedAmount({
  projectId,
  closedAmount,
  closedQuoteId,
}: {
  projectId: string;
  closedAmount: number | null;
  closedQuoteId: string | null;
}) {
  const router = useRouter();
  return (
    <ClosedAmountEditor
      projectId={projectId}
      closedAmount={closedAmount}
      closedQuoteId={closedQuoteId}
      label="Monto"
      gridClassName="grid-cols-[120px_1fr]"
      onSaved={() => router.refresh()}
    />
  );
}
