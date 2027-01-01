import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/api-session";
import { loadTaskItems } from "@/lib/crm/task-items";
import { syncTasksWithGoogle } from "@/lib/crm/task-sync";
import { isGoogleConfigured } from "@/lib/google/auth";
import { googleErrorMessage } from "@/lib/google/tasks";

/** Sincroniza con Google Tasks y devuelve todas las tareas. */
export async function POST(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;
  if (!isGoogleConfigured()) {
    return NextResponse.json({ configured: false });
  }
  try {
    await syncTasksWithGoogle();
    return NextResponse.json({
      configured: true,
      tasks: await loadTaskItems(),
    });
  } catch (error) {
    console.error("POST /api/tasks/sync failed", error);
    return NextResponse.json(
      { error: googleErrorMessage(error) },
      { status: 502 },
    );
  }
}
