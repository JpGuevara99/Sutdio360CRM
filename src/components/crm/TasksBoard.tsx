"use client";

import {
  DndContext,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useState } from "react";
import { PriorityBadge, TaskLinkLabel } from "@/components/crm/task-ui";
import {
  compareCompleted,
  compareTasks,
  formatTaskDay,
  isTaskOverdue,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type TaskItem,
} from "@/lib/crm/tasks";
import type { TaskStatus } from "@/lib/crm/types";

const COLUMN_LIMIT = 20;

const COUNT_TONE: Record<TaskStatus, string> = {
  POR_REALIZAR: "bg-surface text-muted-strong",
  EN_CURSO: "bg-warning-soft text-warning",
  EN_REVISION: "bg-primary-soft text-primary-text",
  COMPLETADA: "bg-success-soft text-success",
};

/** Tablero por estado: se arrastra la tarjeta o se mueve con las flechas. */
export function TasksBoard({
  tasks,
  columns,
  today,
  onMove,
  onOpen,
}: {
  tasks: TaskItem[];
  columns: TaskStatus[];
  today: string;
  onMove: (task: TaskItem, status: TaskStatus) => void;
  onOpen: (task: TaskItem) => void;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    // En celular: mantener presionada la tarjeta para arrastrar.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
  );

  return (
    <DndContext
      id="tasks-board"
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragEnd={({ active, over }) => {
        const task = tasks.find((t) => t.id === active.id);
        const status = over?.id as TaskStatus | undefined;
        if (task && status && task.status !== status) onMove(task, status);
      }}
    >
      <div className="flex gap-3 overflow-x-auto pb-2">
        {columns.map((status) => (
          <Column
            key={status}
            status={status}
            tasks={tasks
              .filter((t) => t.status === status)
              .sort(status === "COMPLETADA" ? compareCompleted : compareTasks)}
            today={today}
            onMove={onMove}
            onOpen={onOpen}
          />
        ))}
      </div>
    </DndContext>
  );
}

function Column({
  status,
  tasks,
  today,
  onMove,
  onOpen,
}: {
  status: TaskStatus;
  tasks: TaskItem[];
  today: string;
  onMove: (task: TaskItem, status: TaskStatus) => void;
  onOpen: (task: TaskItem) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const [limit, setLimit] = useState(COLUMN_LIMIT);
  const label =
    status === "COMPLETADA" ? "Completadas" : TASK_STATUS_LABELS[status];
  return (
    <section
      ref={setNodeRef}
      aria-label={label}
      className={`flex min-h-64 w-[17rem] shrink-0 flex-col rounded-xl border p-3 md:w-auto md:min-w-56 md:flex-1 ${
        isOver ? "border-primary bg-primary-soft/40" : "border-border bg-surface-muted"
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-2 px-1">
        <h3 className="text-sm font-semibold text-foreground">{label}</h3>
        <span
          className={`min-w-6 rounded-md px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums ${COUNT_TONE[status]}`}
        >
          {tasks.length}
        </span>
      </div>
      <ul className="space-y-2">
        {tasks.slice(0, limit).map((task) => (
          <Card
            key={task.id}
            task={task}
            today={today}
            onMove={onMove}
            onOpen={onOpen}
          />
        ))}
      </ul>
      {tasks.length > limit ? (
        <button
          type="button"
          onClick={() => setLimit((n) => n + COLUMN_LIMIT)}
          className="mt-2 rounded-lg py-1.5 text-xs font-medium text-primary-text hover:bg-hover"
        >
          Ver {Math.min(COLUMN_LIMIT, tasks.length - limit)} más
        </button>
      ) : null}
    </section>
  );
}

function Card({
  task,
  today,
  onMove,
  onOpen,
}: {
  task: TaskItem;
  today: string;
  onMove: (task: TaskItem, status: TaskStatus) => void;
  onOpen: (task: TaskItem) => void;
}) {
  const movable = task.kind === "task";
  const { setNodeRef, listeners, transform, isDragging } = useDraggable({
    id: task.id,
    disabled: !movable,
  });
  const index = TASK_STATUSES.indexOf(task.status);
  const overdue = isTaskOverdue(task, today);
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      style={
        transform
          ? { transform: `translate(${transform.x}px, ${transform.y}px)` }
          : undefined
      }
      className={`rounded-lg border border-border bg-surface p-3 ${
        isDragging ? "relative z-20 opacity-90 shadow-lg" : ""
      } ${movable ? "cursor-grab select-none" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        {movable ? (
          <button
            type="button"
            onClick={() => onOpen(task)}
            title="Editar tarea"
            className="line-clamp-3 min-w-0 break-words text-left text-sm font-medium text-foreground hover:text-primary-text"
          >
            {task.title}
          </button>
        ) : (
          <p className="min-w-0 break-words text-sm font-medium text-foreground">
            {task.title}
          </p>
        )}
        <PriorityBadge priority={task.priority} />
      </div>
      <div className="mt-2 text-xs">
        <TaskLinkLabel task={task} />
      </div>
      {task.responsible ? (
        <p className="mt-1 truncate text-xs text-muted">{task.responsible}</p>
      ) : null}
      <div className="mt-2 flex min-h-7 items-center gap-1 text-xs">
        <span
          className={`mr-auto tabular-nums ${overdue ? "font-medium text-danger" : "text-muted"}`}
        >
          {task.dueDate
            ? `${overdue ? "Atrasada · " : ""}${formatTaskDay(task.dueDate)}`
            : "Sin fecha"}
        </span>
        {movable ? (
          <>
            <MoveButton task={task} to={TASK_STATUSES[index - 1]} path="M15 18l-6-6 6-6" onMove={onMove} />
            <MoveButton task={task} to={TASK_STATUSES[index + 1]} path="M9 18l6-6-6-6" onMove={onMove} />
          </>
        ) : null}
      </div>
    </li>
  );
}

function MoveButton({
  task,
  to,
  path,
  onMove,
}: {
  task: TaskItem;
  to: TaskStatus | undefined;
  path: string;
  onMove: (task: TaskItem, status: TaskStatus) => void;
}) {
  const label = to ? `Pasar a ${TASK_STATUS_LABELS[to].toLowerCase()}` : "";
  return (
    <button
      type="button"
      disabled={!to}
      aria-label={to ? `${label}: ${task.title}` : "No hay más columnas"}
      title={label}
      onClick={() => to && onMove(task, to)}
      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-strong hover:bg-primary-soft hover:text-primary-text disabled:opacity-30"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={path} />
      </svg>
    </button>
  );
}
