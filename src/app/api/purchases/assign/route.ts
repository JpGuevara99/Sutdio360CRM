import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import { PROJECT_EXPENSE_CATEGORIES } from "@/lib/crm/labels";
import {
  EXPENSE_NOT_ALLOWED_ERROR,
  canAddProjectExpenses,
} from "@/lib/crm/project-expense-eligibility";
import {
  assignPurchaseToCompany,
  assignPurchaseToProject,
  projectConflict,
  unassignPurchase,
} from "@/lib/crm/purchase-assign";
import {
  GENERAL_EXPENSE_CATEGORIES,
  serializePurchase,
} from "@/lib/crm/purchases";
import { db } from "@/lib/db";
import type { Purchase } from "@/lib/crm/types";

const ids = z.array(z.string().min(1)).min(1).max(50);

const bodySchema = z.discriminatedUnion("to", [
  z.object({
    to: z.literal("PROYECTO"),
    ids,
    projectId: z.string().min(1),
    category: z.enum(PROJECT_EXPENSE_CATEGORIES),
    /** Orden de compra que esta factura cierra (solo con una compra) */
    orderId: z.string().nullish(),
    /** Asignar aunque el proyecto ya tenga un gasto con ese número */
    force: z.boolean().default(false),
  }),
  z.object({
    to: z.literal("GENERAL"),
    ids,
    category: z.enum(GENERAL_EXPENSE_CATEGORIES),
  }),
  z.object({ to: z.literal("DESCARTADA"), ids }),
  z.object({ to: z.literal("PENDIENTE"), ids }),
]);

export async function POST(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  const body = parsed.data;
  const actorEmail = session.email;
  const found = await Promise.all(
    [...new Set(body.ids)].map((id) => db.getPurchaseById(id)),
  );
  const purchases = found.filter((p): p is Purchase => p != null);
  if (purchases.length !== found.length) {
    return NextResponse.json(
      { error: "Alguna compra ya no existe. Recarga la página." },
      { status: 404 },
    );
  }

  const updated: Purchase[] = [];
  const conflicts: Array<{ id: string; message: string }> = [];

  if (body.to === "PROYECTO") {
    const project = await db.getProjectById(body.projectId);
    if (!project) {
      return NextResponse.json(
        { error: "Proyecto no encontrado" },
        { status: 404 },
      );
    }
    if (!(await canAddProjectExpenses(project))) {
      return NextResponse.json(
        { error: EXPENSE_NOT_ALLOWED_ERROR },
        { status: 400 },
      );
    }
    const order =
      body.orderId && purchases.length === 1
        ? await db.getPurchaseOrderById(body.orderId)
        : null;
    if (
      body.orderId &&
      (order?.projectId !== project.id || order.status !== "PENDIENTE")
    ) {
      return NextResponse.json(
        { error: "La orden de compra ya no está pendiente" },
        { status: 409 },
      );
    }
    for (const purchase of purchases) {
      const conflict = body.force
        ? null
        : await projectConflict(purchase, project);
      if (conflict) {
        conflicts.push({ id: purchase.id, message: conflict });
        continue;
      }
      updated.push(
        await assignPurchaseToProject(purchase, {
          project,
          category: body.category,
          order,
          actorEmail,
        }),
      );
    }
  } else {
    for (const purchase of purchases) {
      updated.push(
        body.to === "PENDIENTE"
          ? await unassignPurchase(purchase, actorEmail)
          : await assignPurchaseToCompany(purchase, {
              category: body.to === "GENERAL" ? body.category : null,
              actorEmail,
            }),
      );
    }
  }
  return NextResponse.json({
    purchases: updated.map(serializePurchase),
    conflicts,
  });
}
