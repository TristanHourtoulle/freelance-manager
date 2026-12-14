import "server-only"
import type { Prisma } from "@/generated/prisma/client"
import { taskReference } from "@/domain/tasks/reference"
import { decimalToNumber } from "@/lib/api"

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
}

/**
 * Serialize a task row into the JSON shape shared by `GET /api/tasks` items
 * and the `POST /api/tasks` response.
 *
 * @param task - A task row with the columns of {@link TaskDtoRow}.
 * @returns The plain JSON-safe task object (reference resolved, decimals as
 *   numbers, dates as ISO strings).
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
  }
}
