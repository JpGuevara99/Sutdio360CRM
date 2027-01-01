import Link from "next/link";
import { notFound } from "next/navigation";
import { es } from "date-fns/locale";
import { formatInTimeZone } from "date-fns-tz";
import { differenceInCalendarDays } from "date-fns";
import { TopBar } from "@/components/crm/TopBar";
import { PageBody } from "@/components/crm/PageBody";
import { StatusBadge } from "@/components/crm/StatusBadge";
import { ProjectStatusForm } from "@/components/crm/ProjectStatusForm";
import { ProjectNotesPanel } from "@/components/crm/ProjectNotesPanel";
import { ProjectNameEditor } from "@/components/crm/ProjectNameEditor";
import { ProjectClosedAmount } from "@/components/crm/ProjectClosedAmount";
import { ProjectHistoryPanel } from "@/components/crm/ProjectHistoryPanel";
import { ProjectExpensesPanel } from "@/components/crm/ProjectExpensesPanel";
import { ProjectExecutionsSection } from "@/components/crm/ProjectExecutionsSection";
import { TasksSection } from "@/components/crm/TasksSection";
import { ProjectFilesPanel } from "@/components/crm/ProjectFilesPanel";
import { ProjectQuotesSection } from "@/components/crm/ProjectQuotesSection";
import { ProjectRoofDraftsSection } from "@/components/crm/ProjectRoofDraftsSection";
import { ProjectFollowUpPanel } from "@/components/crm/ProjectFollowUpPanel";
import { ClientEditForm } from "@/components/crm/ClientEditForm";
import { DeleteEntityAction } from "@/components/crm/DeleteEntityAction";
import {
  VISIT_SOURCE_LABELS,
  clientFullName,
  formatClp,
} from "@/lib/crm/labels";
import {
  latestAcceptedQuote,
  loadProjectExpenseSummary,
  quoteTotalsById,
} from "@/lib/crm/project-expense-summary";
import {
  formatEntityCode,
  projectDisplayName,
  shortEntityCode,
} from "@/lib/crm/project-codes";
import { EntityCode } from "@/components/crm/EntityCode";
import { projectCrumbs } from "@/lib/crm/breadcrumbs";
import { UserIcon } from "@/components/crm/UserIcon";
import { formatQuoteCodeLabel } from "@/lib/crm/quote-codes";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { db } from "@/lib/db";

const TZ = "America/Santiago";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requirePageSession();
  const [project, quotes, followUpSettings, stages] = await Promise.all([
    db.getProjectById(id),
    db.listQuotesByProject(id),
    db.getFollowUpSettings(),
    db.listPipelineStages(),
  ]);
  if (!project) notFound();

  const closingQuote = project.closedQuoteId
    ? (quotes.find((q) => q.id === project.closedQuoteId) ?? null)
    : null;

  // Resumen: la cotización que manda es la del cierre, si no la aceptada,
  // si no la más reciente.
  const quoteTotals = await quoteTotalsById(quotes);
  const expenseSummary = await loadProjectExpenseSummary(project, {
    quotes,
    quoteTotals,
  });
  const latestQuote = [...quotes].sort(
    (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
  )[0];
  const mainQuote =
    closingQuote ?? latestAcceptedQuote(quotes) ?? latestQuote ?? null;
  const mainQuoteTotal = mainQuote ? quoteTotals.get(mainQuote.id) : undefined;
  const stageName =
    stages.find((stage) => stage.id === project.stageId)?.name ?? "Sin etapa";
  const { ageDays, nextVisit, lastVisit } = timeline(
    project.createdAt,
    project.visits,
  );
  const visitsSorted = [...project.visits].sort(
    (a, b) => b.scheduledAt.getTime() - a.scheduledAt.getTime(),
  );
  const showExpenses =
    expenseSummary.canAdd ||
    expenseSummary.expenses.length > 0 ||
    expenseSummary.payments.length > 0;

  const sections: Array<{ id: string; label: string }> = [
    { id: "ejecuciones", label: "Visitas y acciones" },
    { id: "tareas", label: "Tareas" },
    { id: "cotizaciones", label: `Cotizaciones (${quotes.length})` },
    { id: "mediciones", label: "Mediciones de techo" },
    ...(showExpenses
      ? [
          {
            id: "gastos",
            label: `Pagos y gastos (${expenseSummary.payments.length + expenseSummary.expenses.length})`,
          },
        ]
      : []),
    {
      id: "notas",
      label: `Notas (${(project.projectNotes ?? []).length})`,
    },
    { id: "archivos", label: `Archivos (${(project.files ?? []).length})` },
    { id: "visitas", label: `Visitas (${project.visits.length})` },
    { id: "cliente", label: "Cliente" },
    { id: "historial", label: "Historial" },
  ];

  const projectName = projectDisplayName({
    title: project.title,
    address: project.client.address,
  });

  return (
    <>
      <TopBar
        title={projectName}
        code={project.publicCode}
        backHref="/proyectos"
        crumbs={projectCrumbs(project.client)}
      />
      <PageBody className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <ProjectNameEditor
                key={project.id}
                projectId={project.id}
                title={project.title}
                address={project.client.address}
                publicCode={project.publicCode}
                readOnly={Boolean(project.deletedAt)}
              />
              <StatusBadge status={project.status} />
              <Link
                href={`/clientes/${project.client.id}`}
                title={`Ir a la ficha del cliente · ${formatEntityCode(project.client.leadCode)}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-medium text-primary-text transition hover:ring-1 hover:ring-primary"
              >
                <UserIcon />
                {clientFullName(project.client)}
                <span className="font-semibold opacity-70">
                  {shortEntityCode(project.client.leadCode)}
                </span>
                <span aria-hidden>→</span>
              </Link>
            </div>
            {project.title?.trim() && project.client.address ? (
              <p className="text-muted">{project.client.address}</p>
            ) : null}
          </div>
          <ProjectStatusForm
            projectId={project.id}
            stageId={project.stageId}
            status={project.status}
            publicCode={project.publicCode}
            clientName={clientFullName(project.client)}
          />
        </div>

        <section
          aria-label="Resumen del proyecto"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7"
        >
          <Stat
            label="Etapa"
            value={stageName}
            hint={`Creado el ${formatInTimeZone(project.createdAt, TZ, "dd/MM/yyyy")} · ${ageDays <= 0 ? "hoy" : ageDays === 1 ? "hace 1 día" : `hace ${ageDays} días`}`}
          />
          <Stat
            label={
              closingQuote
                ? "Cotización de cierre"
                : mainQuote?.commercialStatus === "ACCEPTED"
                  ? "Cotización aceptada"
                  : "Última cotización"
            }
            value={
              mainQuoteTotal != null ? formatClp(mainQuoteTotal) : "Sin cotizar"
            }
            hint={
              mainQuote
                ? `${mainQuote.quoteCode ? formatQuoteCodeLabel(mainQuote.quoteCode) : mainQuote.title} · ${quotes.length} ${quotes.length === 1 ? "cotización" : "cotizaciones"}`
                : "Aún no hay cotizaciones"
            }
            href="#cotizaciones"
          />
          <Stat
            label="Monto de cierre"
            value={
              project.closedAmount != null
                ? formatClp(project.closedAmount)
                : "—"
            }
            hint={
              project.closedAt
                ? `${project.closingOutcome === "RECHAZADO" ? "Rechazado" : "Aprobado"} el ${formatInTimeZone(project.closedAt, TZ, "dd/MM/yyyy")}`
                : "Proyecto aún abierto"
            }
          />
          <Stat
            label="Pagado por el cliente"
            value={formatClp(expenseSummary.totalPaid)}
            tone={expenseSummary.totalPaid > 0 ? "good" : undefined}
            hint={
              expenseSummary.pendingCollection == null
                ? `${expenseSummary.payments.length} ${expenseSummary.payments.length === 1 ? "pago" : "pagos"}`
                : expenseSummary.pendingCollection > 0
                  ? `Por cobrar ${formatClp(expenseSummary.pendingCollection)}`
                  : expenseSummary.pendingCollection < 0
                    ? `Pagado de más ${formatClp(-expenseSummary.pendingCollection)}`
                    : "Pagado completo"
            }
            href={showExpenses ? "#gastos" : undefined}
          />
          <Stat
            label="Gastos de obra"
            value={formatClp(expenseSummary.totalExpenses)}
            hint={`${expenseSummary.expenses.length} ${expenseSummary.expenses.length === 1 ? "registro" : "registros"}`}
            href={showExpenses ? "#gastos" : undefined}
          />
          <Stat
            label="Disponible"
            value={
              expenseSummary.kind || expenseSummary.payments.length > 0
                ? formatClp(expenseSummary.cashAvailable)
                : "—"
            }
            tone={
              expenseSummary.kind || expenseSummary.payments.length > 0
                ? expenseSummary.cashAvailable >= 0
                  ? "good"
                  : "bad"
                : undefined
            }
            hint={
              expenseSummary.kind
                ? "Pagado por el cliente − gastos"
                : "Se calcula al aprobar el proyecto"
            }
            href={showExpenses ? "#gastos" : undefined}
          />
          <Stat
            label="Visitas"
            value={
              nextVisit
                ? formatInTimeZone(nextVisit.scheduledAt, TZ, "dd/MM HH:mm")
                : lastVisit
                  ? formatInTimeZone(lastVisit.scheduledAt, TZ, "dd/MM/yyyy")
                  : "—"
            }
            hint={
              nextVisit
                ? "Próxima visita"
                : lastVisit
                  ? "Última visita"
                  : "Sin visitas"
            }
            href="#visitas"
          />
        </section>

        <nav
          aria-label="Secciones de la ficha"
          className="flex flex-wrap gap-2"
        >
          {sections.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted-strong hover:bg-hover"
            >
              {section.label}
            </a>
          ))}
        </nav>

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
          <div className="min-w-0 space-y-6">
            <div id="ejecuciones" className="scroll-mt-4">
              <ProjectExecutionsSection
                key={project.id}
                projectId={project.id}
                projectAddress={project.client.address}
              />
            </div>
            <div id="tareas" className="scroll-mt-4">
              <TasksSection key={project.id} projectId={project.id} />
            </div>
            <div id="cotizaciones" className="scroll-mt-4">
              <ProjectQuotesSection projectId={project.id} quotes={quotes} />
            </div>
            <div id="mediciones" className="scroll-mt-4">
              <ProjectRoofDraftsSection projectId={project.id} />
            </div>
            {showExpenses ? (
              <section
                id="gastos"
                className="scroll-mt-4 rounded-xl border border-border bg-surface p-5"
              >
                <ProjectExpensesPanel
                  key={project.id}
                  projectId={project.id}
                  initialSummary={expenseSummary}
                />
              </section>
            ) : null}
            <section
              id="notas"
              className="scroll-mt-4 rounded-xl border border-border bg-surface p-5"
            >
              <ProjectNotesPanel
                key={project.id}
                projectId={project.id}
                initialNotes={(project.projectNotes ?? []).map((n) => ({
                  id: n.id,
                  body: n.body,
                  createdAt: n.createdAt.toISOString(),
                }))}
              />
            </section>
            <div id="archivos" className="scroll-mt-4">
              <ProjectFilesPanel
                projectId={project.id}
                files={project.files ?? []}
                driveFolderUrl={project.driveFolderUrl}
              />
            </div>
            <section
              id="visitas"
              className="scroll-mt-4 rounded-xl border border-border bg-surface p-5"
            >
              <h3 className="mb-3 text-sm font-medium text-foreground">
                Visitas
              </h3>
              <ul className="divide-y divide-border">
                {visitsSorted.length === 0 ? (
                  <li className="py-3 text-sm text-muted">
                    Sin visitas registradas
                  </li>
                ) : null}
                {visitsSorted.map((visit) => (
                  <li
                    key={visit.id}
                    className="flex flex-wrap justify-between gap-2 py-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        Visita:{" "}
                        {formatInTimeZone(
                          visit.scheduledAt,
                          TZ,
                          "EEEE d MMMM yyyy · HH:mm",
                          { locale: es },
                        )}
                      </p>
                      <p className="text-muted-strong">
                        Agendado:{" "}
                        {formatInTimeZone(
                          visit.bookedAt,
                          TZ,
                          "dd/MM/yyyy HH:mm",
                        )}
                      </p>
                      <p className="text-muted">
                        {VISIT_SOURCE_LABELS[visit.source]} ·{" "}
                        {visit.durationMin} min · {visit.timezone}
                      </p>
                      {visit.notes ? (
                        <p className="mt-1 whitespace-pre-wrap text-muted-strong">
                          Notas de la cita: {visit.notes}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <aside className="min-w-0 space-y-6">
            {project.closedAt ? (
              <section className="rounded-xl border border-border bg-surface p-5">
                <h3 className="mb-3 text-sm font-medium text-foreground">
                  Cierre
                </h3>
                <dl className="space-y-2 text-sm">
                  <Row
                    label="Conclusión"
                    value={
                      project.closingOutcome === "APROBADO"
                        ? "Aprobado"
                        : project.closingOutcome === "RECHAZADO"
                          ? "Rechazado"
                          : "—"
                    }
                  />
                  <Row
                    label="Finalización"
                    value={formatInTimeZone(project.closedAt, TZ, "dd/MM/yyyy")}
                  />
                  <ProjectClosedAmount
                    projectId={project.id}
                    closedAmount={project.closedAmount}
                    closedQuoteId={project.closedQuoteId}
                  />
                  <Row
                    label="Cotización"
                    value={
                      closingQuote
                        ? closingQuote.quoteCode
                          ? formatQuoteCodeLabel(closingQuote.quoteCode)
                          : closingQuote.title
                        : "Sin cotización asociada"
                    }
                  />
                </dl>
              </section>
            ) : null}
            <ProjectFollowUpPanel
              projectId={project.id}
              publicCode={project.publicCode}
              status={project.status}
              settings={followUpSettings}
              followUpCount={project.followUpCount ?? 0}
              followUpLastAt={project.followUpLastAt}
              followUpNextNumber={project.followUpNextNumber ?? null}
              followUpNextAt={project.followUpNextAt}
            />
            <section
              id="cliente"
              className="scroll-mt-4 rounded-xl border border-border bg-surface p-5"
            >
              <h3 className="mb-3 text-sm font-medium text-foreground">
                Cliente
              </h3>
              <ClientEditForm client={project.client} />
              <p className="mt-3 text-xs text-muted">
                Ficha completa:{" "}
                <Link
                  href={`/clientes/${project.client.id}`}
                  className="text-primary hover:underline"
                >
                  {clientFullName(project.client)}
                </Link>{" "}
                <EntityCode code={project.client.leadCode} />
              </p>
            </section>

            <section className="rounded-xl border border-border bg-surface p-5">
              <h3 className="mb-3 text-sm font-medium text-foreground">
                Integraciones
              </h3>
              <dl className="space-y-2 text-sm">
                <Row
                  label="Google Calendar"
                  value={
                    project.calendarEventId ? (
                      <span className="break-all">
                        Evento ID: {project.calendarEventId}
                      </span>
                    ) : (
                      "Sin evento (lead manual)"
                    )
                  }
                />
                <Row
                  label="Google Drive"
                  value={
                    project.driveFolderUrl ? (
                      <a
                        href={project.driveFolderUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline"
                      >
                        Abrir carpeta del proyecto
                      </a>
                    ) : project.driveSyncPending ? (
                      <span className="text-warning">
                        Sync pendiente — usa Reintentar Drive
                      </span>
                    ) : (
                      "Sin carpeta"
                    )
                  }
                />
              </dl>
            </section>
            <section
              id="historial"
              className="scroll-mt-4 rounded-xl border border-border bg-surface p-5"
            >
              <ProjectHistoryPanel
                key={project.id}
                projectId={project.id}
                publicCode={project.publicCode}
              />
            </section>
          </aside>
        </div>

        {project.deletedAt ? (
          <section className="rounded-xl border border-danger/40 bg-danger-solid/5 p-4">
            <p className="text-sm text-danger">
              Este proyecto está en la Papelera de Reciclaje. Restáuralo desde{" "}
              <Link href="/papelera" className="underline">
                Papelera de Reciclaje
              </Link>
              .
            </p>
          </section>
        ) : (
          <div className="flex justify-end pb-2">
            <DeleteEntityAction
              kind="project"
              id={project.id}
              label={`${projectName} (${shortEntityCode(project.publicCode)})`}
            />
          </div>
        )}
      </PageBody>
    </>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2">
      <dt className="text-muted">{label}</dt>
      <dd className="text-foreground">{value}</dd>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
  href,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "good" | "bad";
  href?: string;
}) {
  const content = (
    <>
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
        {label}
      </p>
      <p
        className={`mt-1 truncate text-lg font-semibold tabular-nums ${
          tone === "good"
            ? "text-success"
            : tone === "bad"
              ? "text-danger"
              : "text-foreground"
        }`}
      >
        {value}
      </p>
      {hint ? (
        <p className="mt-0.5 truncate text-xs text-muted">{hint}</p>
      ) : null}
    </>
  );
  const className =
    "block min-w-0 rounded-xl border border-border bg-surface px-4 py-3";
  return href ? (
    <a href={href} className={`${className} hover:bg-hover`}>
      {content}
    </a>
  ) : (
    <article className={className}>{content}</article>
  );
}

/** Antigüedad y visitas próxima/última respecto de ahora. */
function timeline<T extends { scheduledAt: Date }>(
  createdAt: Date,
  visits: T[],
) {
  const now = new Date();
  const ageDays = differenceInCalendarDays(now, createdAt);
  const nextVisit = visits
    .filter((visit) => visit.scheduledAt.getTime() >= now.getTime())
    .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime())[0];
  const lastVisit = visits
    .filter((visit) => visit.scheduledAt.getTime() < now.getTime())
    .sort((a, b) => b.scheduledAt.getTime() - a.scheduledAt.getTime())[0];
  return { ageDays, nextVisit, lastVisit };
}
