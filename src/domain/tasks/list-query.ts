import { z } from "zod/v4"
import type { Prisma } from "@/generated/prisma/client"
import { taskStatusSchema } from "@/lib/schemas/task"

/**
 * Statuses the Tasks page shows when no `status` param narrows the list
 * (CANCELED rows stay hidden unless asked for explicitly).
 */
export const DEFAULT_TASK_LIST_STATUSES = [
  "PENDING_INVOICE",
  "DONE",
  "IN_PROGRESS",
  "BACKLOG",
] as const

export const taskSourceSchema = z.enum(["LINEAR", "REGIE", "MANUAL"])

export type TaskSourceFilter = z.infer<typeof taskSourceSchema>
export type TaskStatusFilter = z.infer<typeof taskStatusSchema>

/**
 * Builds a codec for a comma-separated enum list (`source=LINEAR,REGIE`).
 *
 * Blank segments are dropped and duplicates removed (first-seen order kept),
 * so an empty param decodes to `[]`, meaning "no narrowing". The cap applies
 * after deduplication: it can only trip on a list that already has an unknown
 * value, which the enum rejects first — it is a guard, not the main check.
 */
function enumListParamSchema<T extends z.ZodType<string, string>>(item: T, max: number) {
  return z
    .string()
    .transform((value) =>
      Array.from(
        new Set(
          value
            .split(",")
            .map((part) => part.trim())
            .filter((part) => part.length > 0),
        ),
      ),
    )
    .pipe(z.array(item).max(max))
}

/** Wire codec of the `source` list filter (max 3 distinct values). */
export const taskSourceListParamSchema = enumListParamSchema(
  taskSourceSchema,
  3,
)

/** Wire codec of the `status` list filter; a single value is a one-element list. */
export const taskStatusListParamSchema = enumListParamSchema(
  taskStatusSchema,
  taskStatusSchema.options.length,
)

/** Wire codec of the `invoiced` filter: `'true'` / `'false'` to boolean. */
export const taskInvoicedQuerySchema = z
  .enum(["true", "false"])
  .transform((value) => value === "true")

/**
 * Sort contract of the list endpoint. `order` defaults to `desc` once `sort`
 * is given; an `order` sent without `sort` is validated but ignored (the
 * legacy ordering stays), so a stray param never changes pagination.
 */
export const taskListSortQuerySchema = z
  .object({
    sort: z.enum(["createdAt", "estimate"]).optional(),
    order: z.enum(["asc", "desc"]).optional(),
  })
  .transform(({ sort, order }) =>
    sort ? { sort, order: order ?? ("desc" as const) } : {},
  )

export type TaskListSort = z.output<typeof taskListSortQuerySchema>

export interface TaskListFilters {
  userId: string
  clientIds?: string[]
  projectIds?: string[]
  sources?: TaskSourceFilter[]
  statuses?: TaskStatusFilter[]
  billable?: boolean
  invoiced?: boolean
  /** Match tasks carrying at least one of these labels (OR between labels). */
  labelIds?: string[]
  q?: string
}

/**
 * Build the Prisma `where` of the task list from validated filters.
 *
 * Every filter is ANDed; an absent or empty list means "no narrowing", never
 * "match nothing". Without statuses the default visible set applies.
 *
 * @param filters - The owner id plus the already-validated optional filters.
 * @returns The `where` clause for `prisma.task.findMany`.
 */
export function buildTaskListWhere(
  filters: TaskListFilters,
): Prisma.TaskWhereInput {
  const { userId, clientIds, projectIds, sources, statuses, q } = filters
  return {
    userId,
    ...(clientIds && clientIds.length > 0
      ? { clientId: { in: clientIds } }
      : {}),
    ...(projectIds && projectIds.length > 0
      ? { projectId: { in: projectIds } }
      : {}),
    ...(sources && sources.length > 0 ? { source: { in: sources } } : {}),
    ...(filters.labelIds && filters.labelIds.length > 0
      ? { labels: { some: { labelId: { in: filters.labelIds } } } }
      : {}),
    ...(filters.billable === undefined ? {} : { billable: filters.billable }),
    ...(filters.invoiced === undefined
      ? {}
      : { invoiceId: filters.invoiced ? { not: null } : null }),
    ...(q
      ? {
          OR: [
            { linearIdentifier: { contains: q, mode: "insensitive" as const } },
            { title: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    status: {
      in:
        statuses && statuses.length > 0
          ? statuses
          : [...DEFAULT_TASK_LIST_STATUSES],
    },
  }
}

/**
 * Build the Prisma `orderBy` of the task list.
 *
 * Without `sort` the legacy order (project, identifier, id) is returned
 * unchanged. With `sort`, `id` is always the final tiebreaker so id-cursor
 * pagination neither loses nor duplicates rows, and null estimates sort last
 * in both directions.
 *
 * @param sort - The validated sort contract; `order` is ignored without `sort`.
 * @returns The `orderBy` array for `prisma.task.findMany`.
 */
export function buildTaskListOrderBy(
  sort: { sort?: "createdAt" | "estimate"; order?: "asc" | "desc" },
): Prisma.TaskOrderByWithRelationInput[] {
  if (!sort.sort) {
    return [{ projectId: "asc" }, { linearIdentifier: "asc" }, { id: "asc" }]
  }
  const order = sort.order ?? "desc"
  return [
    sort.sort === "estimate"
      ? { estimate: { sort: order, nulls: "last" } }
      : { createdAt: order },
    { id: "asc" },
  ]
}
