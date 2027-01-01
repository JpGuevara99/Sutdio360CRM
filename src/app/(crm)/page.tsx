import { startOfDay, endOfDay } from "date-fns";
import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { TopBar } from "@/components/crm/TopBar";
import { PageBody } from "@/components/crm/PageBody";
import { DashboardClient } from "@/components/crm/DashboardClient";
import {
  buildDashboardMetrics,
  countProjectsWithStatus,
  loadDashboardQuotes,
  buildRecentProjects,
} from "@/lib/crm/dashboard-metrics";
import { clientPickerOptions } from "@/lib/crm/client-picker-options";
import { parseHiddenBlocks } from "@/lib/crm/dashboard-blocks";
import { projectPickerOptions } from "@/lib/crm/project-picker-options";
import { resolveQuoteCosts } from "@/lib/crm/quote-costs";
import { loadTaskItems } from "@/lib/crm/task-items";
import { dayInChile } from "@/lib/crm/work-executions";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { db, usingFirestore } from "@/lib/db";

const TZ = "America/Santiago";

export default async function DashboardPage() {
  const session = await requirePageSession();

  const now = new Date();
  const zonedNow = toZonedTime(now, TZ);
  const dayStart = fromZonedTime(startOfDay(zonedNow), TZ);
  const dayEnd = fromZonedTime(endOfDay(zonedNow), TZ);

  // Default: últimos 90 días
  const fromZoned = new Date(zonedNow);
  fromZoned.setDate(fromZoned.getDate() - 90);
  const rangeFrom = fromZonedTime(startOfDay(fromZoned), TZ);
  const rangeTo = dayEnd;

  // "Reservados" sale de la lista de proyectos ya cargada, y solo se leen las
  // cotizaciones modificadas dentro del rango.
  const [visitsToday, projects, quotes, hidden, tasks, clients] =
    await Promise.all([
      db.countVisitsBetween(dayStart, dayEnd),
      db.listProjects(),
      loadDashboardQuotes(db, rangeFrom),
      db.getDashboardHidden(session.uid),
      loadTaskItems(),
      db.listClients(),
    ]);
  const reservados = countProjectsWithStatus(projects, "RESERVADO");

  // Las métricas solo miran cotizaciones con estado comercial, y los costos
  // vienen guardados en cada una: no hace falta leer sus líneas.
  const costsByQuoteId = await resolveQuoteCosts(
    quotes.filter((quote) => (quote.commercialStatus ?? "NONE") !== "NONE"),
  );

  const metrics = buildDashboardMetrics({
    visitsToday,
    reservados,
    quotes,
    costsByQuoteId,
    projects,
    from: rangeFrom,
    to: rangeTo,
    segment: "ALL",
    amountMin: null,
    amountMax: null,
  });

  const initial = {
    metrics,
    recentProjects: buildRecentProjects(projects),
  };

  return (
    <>
      <TopBar title="Dashboard CRM" />
      <PageBody>
        <DashboardClient
          usingFirestore={usingFirestore()}
          initial={initial}
          initialHidden={parseHiddenBlocks(hidden)}
          today={dayInChile(now)}
          initialTasks={tasks}
          projects={projectPickerOptions(projects)}
          clients={clientPickerOptions(clients)}
        />
      </PageBody>
    </>
  );
}
