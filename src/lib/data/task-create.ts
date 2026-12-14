import "server-only"
import { revalidateTag } from "next/cache"
import type { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db"
import { clientsTag } from "@/lib/data/clients"
import { projectsTag } from "@/lib/data/projects"
import { navTag } from "@/lib/data/nav"
import {
  findOrCreateByExternalRef,
  isUniqueViolation,
} from "@/lib/data/idempotency"
import { TASK_LABELS_SELECT } from "@/lib/data/task-dto"
import { assertLabelsOwned } from "@/lib/data/task-labels"

const NON_BILLABLE_PROJECT_NOTE = "Projet non facturable"

/** Statuses that mean the work is finished, so `completedAt` is stamped. */
export const COMPLETED_STATUSES: ReadonlySet<string> = new Set([
  "PENDING_INVOICE",
  "DONE",
])
const IDENTIFIER_ATTEMPTS = 10

/** Thrown when the project does not exist or belongs to another user. */
export class TaskProjectNotFoundError extends Error {
  constructor() {
    super("Project not found")
    this.name = "TaskProjectNotFoundError"
  }
}

/** Thrown when no free `<KEY>-R<n>` identifier could be allocated. */
export class TaskIdentifierAllocationError extends Error {
  constructor() {
    super("Could not allocate a task identifier, please retry the call")
    this.name = "TaskIdentifierAllocationError"
  }
}

export const TASK_CREATE_SELECT = {
  id: true,
  projectId: true,
  clientId: true,
  linearIdentifier: true,
  title: true,
  status: true,
  estimate: true,
  actualDays: true,
  billable: true,
  source: true,
  externalRef: true,
  priority: true,
  completedAt: true,
  invoiceId: true,
  taskGroupId: true,
  linearIssueId: true,
  linearUrl: true,
  nonBillableReason: true,
  nonBillableNote: true,
  labels: TASK_LABELS_SELECT,
} as const

/** Thrown when an `externalRef` already identifies a task of another project. */
export class TaskExternalRefConflictError extends Error {
  constructor() {
    super("externalRef already used by a task in another project")
    this.name = "TaskExternalRefConflictError"
  }
}

export type LocalTaskRow = Prisma.TaskGetPayload<{
  select: typeof TASK_CREATE_SELECT
}>

export interface CreateLocalTaskResult {
  row: LocalTaskRow
  created: boolean
}

export interface CreateLocalTaskInput {
  projectId: string
  title: string
  description?: string | null
  status: "BACKLOG" | "IN_PROGRESS" | "PENDING_INVOICE"
  estimateDays?: number | null
  billable?: boolean
  source: "REGIE" | "MANUAL"
  externalRef: string
  /** Labels linked atomically with the task; ignored on an idempotent replay. */
  labelIds?: string[]
}

/**
 * Create a non-Linear task under a freshly allocated `<KEY>-R<n>` identifier.
 *
 * The "R" keeps these identifiers out of Linear's `<TEAM>-<n>` space. A partial
 * unique index on (projectId, identifier) for non-Linear rows makes concurrent
 * creations collide instead of duplicating: on a collision the next number is
 * tried. A collision on the caller's externalRef is rethrown so the idempotent
 * wrapper returns the row that won.
 *
 * @param project - The project's id and key.
 * @param externalRefTaken - Whether the caller's externalRef now exists.
 * @param create - Inserts the task with the given identifier.
 * @returns The created row.
 * @throws TaskIdentifierAllocationError when no identifier could be allocated.
 */
async function createWithLocalIdentifier<T>(
  project: { id: string; key: string },
  externalRefTaken: () => Promise<boolean>,
  create: (identifier: string) => Promise<T>,
): Promise<T> {
  const existing = await prisma.task.count({
    where: { projectId: project.id, source: { not: "LINEAR" } },
  })
  for (let attempt = 0; attempt < IDENTIFIER_ATTEMPTS; attempt++) {
    const identifier = `${project.key}-R${existing + 1 + attempt}`
    try {
      return await create(identifier)
    } catch (error) {
      if (!isUniqueViolation(error) || (await externalRefTaken())) {
        throw error
      }
    }
  }
  throw new TaskIdentifierAllocationError()
}

/**
 * Invalidate the cached views that count or list a user's tasks.
 *
 * @param userId - The owner of the changed tasks.
 */
export function invalidateTaskViews(userId: string): void {
  revalidateTag(projectsTag(userId), "max")
  revalidateTag(clientsTag(userId), "max")
  revalidateTag(navTag(userId), "max")
}

/**
 * Create a task that is not mirrored from Linear, idempotent by `externalRef`.
 *
 * The task joins the project's client and inherits the project's billable flag
 * unless `billable` is given; a non-billable task is recorded with the
 * NON_BILLED_WORK reason. Never touches a LINEAR-sourced row.
 *
 * @param userId - The owner; the project must belong to them.
 * @param input - Validated task payload.
 * @param options - `rejectCrossProjectReplay` makes a replay of an existing
 *   `externalRef` that belongs to another project fail instead of returning
 *   that task (the MCP tool keeps its historical behaviour and leaves it off).
 * @returns The task row and whether this call created it.
 * @throws TaskProjectNotFoundError when the project is unknown or foreign.
 * @throws LabelNotFoundError when a label id is unknown or foreign.
 * @throws TaskIdentifierAllocationError when no identifier could be allocated.
 * @throws TaskExternalRefConflictError when `rejectCrossProjectReplay` is set
 *   and the existing task lives in another project.
 */
export async function createLocalTask(
  userId: string,
  input: CreateLocalTaskInput,
  options: { rejectCrossProjectReplay?: boolean } = {},
): Promise<CreateLocalTaskResult> {
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId },
    select: { id: true, clientId: true, key: true, billable: true },
  })
  if (!project) throw new TaskProjectNotFoundError()
  const labelIds = input.labelIds ?? []
  await assertLabelsOwned(userId, labelIds)

  const billable = input.billable ?? project.billable
  const billability = billable
    ? { billable: true }
    : {
        billable: false,
        nonBillableReason: "NON_BILLED_WORK" as const,
        nonBillableNote: NON_BILLABLE_PROJECT_NOTE,
        nonBillableAt: new Date(),
      }

  const result = await findOrCreateByExternalRef(
    () =>
      prisma.task.findUnique({
        where: {
          userId_externalRef: { userId, externalRef: input.externalRef },
        },
        select: TASK_CREATE_SELECT,
      }),
    () =>
      createWithLocalIdentifier(
        project,
        async () =>
          (await prisma.task.count({
            where: { userId, externalRef: input.externalRef },
          })) > 0,
        (identifier) =>
          prisma.task.create({
            data: {
              userId,
              clientId: project.clientId,
              projectId: project.id,
              linearIdentifier: identifier,
              title: input.title,
              description: input.description ?? null,
              status: input.status,
              estimate: input.estimateDays ?? null,
              completedAt: COMPLETED_STATUSES.has(input.status)
                ? new Date()
                : null,
              source: input.source,
              externalRef: input.externalRef,
              ...billability,
              // Nested write: the task and its links commit atomically.
              ...(labelIds.length > 0
                ? { labels: { create: labelIds.map((labelId) => ({ labelId })) } }
                : {}),
            },
            select: TASK_CREATE_SELECT,
          }),
      ),
  )

  if (
    !result.created &&
    options.rejectCrossProjectReplay &&
    result.row.projectId !== project.id
  ) {
    throw new TaskExternalRefConflictError()
  }
  if (result.created) invalidateTaskViews(userId)
  return result
}
