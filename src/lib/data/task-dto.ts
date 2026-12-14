import "server-only"
import type { Prisma } from "@/generated/prisma/client"
import type { TaskLabelDTO } from "@/domain/labels/types"
import { taskReference } from "@/domain/tasks/reference"
import { decimalToNumber } from "@/lib/api"

/**
 * Prisma `select` of the labels embedded in a task: one batched relation
 * load, never one query per task.
 */
export const TASK_LABELS_SELECT = {
  select: { label: { select: { id: true, name: true, color: true } } },
} as const

/** The task columns (and labels) exposed by the task list and write endpoints. */
export const TASK_DTO_SELECT = {
  id: true,
  linearIssueId: true,
  linearIdentifier: true,
  linearUrl: true,
  title: true,
  status: true,
  priority: true,
  estimate: true,
  actualDays: true,
  completedAt: true,
  invoiceId: true,
  taskGroupId: true,
  clientId: true,
  projectId: true,
  billable: true,
  nonBillableReason: true,
  nonBillableNote: true,
  labels: TASK_LABELS_SELECT,
} as const satisfies Prisma.TaskSelect

/** The task columns exposed by the task list and creation endpoints. */
export interface TaskDtoRow {
  id: string
  linearIssueId: string | null
  linearIdentifier: string | null
  linearUrl: string | null
  title: string
  status: string
  priority: string
  estimate: Prisma.Decimal | number | null
  actualDays: Prisma.Decimal | number | null
  completedAt: Date | null
  invoiceId: string | null
  taskGroupId: string | null
  clientId: string
  projectId: string
  billable: boolean
  nonBillableReason: string | null
  nonBillableNote: string | null
  labels: { label: TaskLabelDTO }[]
}

/**
 * Sort labels by name (case-insensitive, then id) into the embedded DTO shape.
 *
 * @param links - The task's `TaskLabel` rows with their label.
 * @returns The labels sorted by name ascending; `[]` when there are none.
 */
function serializeTaskLabels(links: TaskDtoRow["labels"]): TaskLabelDTO[] {
  return links
    .map(({ label }) => ({
      id: label.id,
      name: label.name,
      color: label.color,
    }))
    .toSorted((a, b) => {
      const byName = a.name.toLowerCase().localeCompare(b.name.toLowerCase())
      if (byName !== 0) return byName
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
    })
}

/**
 * Serialize a task row into the JSON shape shared by `GET /api/tasks` items,
 * the `POST /api/tasks` response and `PUT /api/tasks/[id]/labels`.
 *
 * @param task - A task row with the columns of {@link TaskDtoRow}.
 * @returns The plain JSON-safe task object (reference resolved, decimals as
 *   numbers, dates as ISO strings, labels sorted by name).
 */
export function serializeTask(task: TaskDtoRow) {
  return {
    id: task.id,
    linearIssueId: task.linearIssueId,
    linearIdentifier: taskReference(task),
    linearUrl: task.linearUrl,
    title: task.title,
    status: task.status,
    priority: task.priority,
    estimate: decimalToNumber(task.estimate),
    actualDays: decimalToNumber(task.actualDays),
    completedAt: task.completedAt?.toISOString() ?? null,
    invoiceId: task.invoiceId,
    taskGroupId: task.taskGroupId,
    clientId: task.clientId,
    projectId: task.projectId,
    billable: task.billable,
    nonBillableReason: task.nonBillableReason,
    nonBillableNote: task.nonBillableNote,
    labels: serializeTaskLabels(task.labels),
  }
}
