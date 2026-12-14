import { NextResponse } from "next/server"
import { prisma } from "@/lib/db"
import { serializeTask, TASK_DTO_SELECT } from "@/lib/data/task-dto"
import { LabelNotFoundError } from "@/lib/data/task-labels"
import {
  apiBadRequest,
  apiConflict,
  apiNotFound,
  apiServerError,
  apiServiceUnavailable,
  apiUnauthorized,
  requireSameOrigin,
  buildPagedResponse,
  getAuthUser,
  parsePagination,
  parseSearchQuery,
} from "@/lib/api"
import {
  taskBillableQuerySchema,
  taskCreateBodySchema,
} from "@/lib/schemas/task"
import {
  buildTaskListOrderBy,
  buildTaskListWhere,
  taskInvoicedQuerySchema,
  taskListSortQuerySchema,
  taskSourceListParamSchema,
  taskStatusListParamSchema,
} from "@/domain/tasks/list-query"
import {
  createLocalTask,
  TaskExternalRefConflictError,
  TaskIdentifierAllocationError,
  TaskProjectNotFoundError,
} from "@/lib/data/task-create"
import {
  taskCountsQuerySchema,
  taskIdListParamSchema,
} from "@/domain/tasks/counts"
import { getTaskCountsSummary } from "@/lib/data/tasks"

function parseIdListParam(url: URL, param: string): string[] | undefined {
  const raw = url.searchParams.get(param)
  if (raw === null) return undefined
  return taskIdListParamSchema.parse(raw)
}

function parseOptionalParam<T>(
  url: URL,
  param: string,
  schema: { parse: (value: unknown) => T },
): T | undefined {
  const raw = url.searchParams.get(param)
  return raw === null ? undefined : schema.parse(raw)
}

/**
 * Task list (default) and chip-count aggregate (`?summary=status`) endpoint.
 *
 * List-only params: `status` (comma-separated TaskStatus list, default
 * PENDING_INVOICE/DONE/IN_PROGRESS/BACKLOG), `source` (comma-separated
 * LINEAR|REGIE|MANUAL, also honoured by the counts mode), `invoiced`
 * (`true`|`false`), and `sort` (`createdAt`|`estimate`) with `order`
 * (`asc`|`desc`, default `desc`). `order` without `sort` is validated but
 * ignored. Null estimates always sort last. Invalid values answer 400.
 *
 * Multi-select narrowing uses one comma-separated query param per dimension —
 * `clientIds=c1,c2&projectIds=p1` — shared by both modes so the list and the
 * counts can never disagree. A single value is a one-element list. An absent
 * or empty param means "no narrowing" (all rows), never "match nothing".
 * Lists longer than 200 ids are rejected with a 400.
 *
 * `labelIds=a,b` keeps tasks carrying at least one of the labels (OR between
 * labels, AND with every other filter), in both modes. An unknown id simply
 * matches nothing. Each item carries its `labels`, sorted by name.
 *
 * @param req - The incoming request.
 * @returns The paginated task list, or the counts summary in aggregate mode.
 */
export async function GET(req: Request) {
  const user = await getAuthUser()
  if (!user) return apiUnauthorized()

  try {
    const url = new URL(req.url)
    const summaryParam = url.searchParams.get("summary")
    if (summaryParam !== null) {
      const parsed = taskCountsQuerySchema.parse({
        summary: summaryParam,
        clientIds: url.searchParams.get("clientIds") ?? undefined,
        projectIds: url.searchParams.get("projectIds") ?? undefined,
        source: url.searchParams.get("source") ?? undefined,
        labelIds: url.searchParams.get("labelIds") ?? undefined,
      })
      const counts = await getTaskCountsSummary(user.id, {
        clientIds: parsed.clientIds,
        projectIds: parsed.projectIds,
        sources: parsed.source,
        labelIds: parsed.labelIds,
      })
      return NextResponse.json(counts)
    }
    const clientIds = parseIdListParam(url, "clientIds")
    const projectIds = parseIdListParam(url, "projectIds")
    const labelIds = parseIdListParam(url, "labelIds")
    const sources = parseOptionalParam(url, "source", taskSourceListParamSchema)
    const statuses = parseOptionalParam(url, "status", taskStatusListParamSchema)
    const invoiced = parseOptionalParam(url, "invoiced", taskInvoicedQuerySchema)
    const billable = parseOptionalParam(url, "billable", taskBillableQuerySchema)
    const sort = taskListSortQuerySchema.parse({
      sort: url.searchParams.get("sort") ?? undefined,
      order: url.searchParams.get("order") ?? undefined,
    })
    const { cursor, limit } = parsePagination(req)
    const q = parseSearchQuery(req)

    const rows = await prisma.task.findMany({
      where: buildTaskListWhere({
        userId: user.id,
        clientIds,
        projectIds,
        labelIds,
        sources,
        statuses,
        billable,
        invoiced,
        q,
      }),
      orderBy: buildTaskListOrderBy(sort),
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: TASK_DTO_SELECT,
    })

    const paged = buildPagedResponse(rows, limit)
    return NextResponse.json({
      data: paged.data.map(serializeTask),
      nextCursor: paged.nextCursor,
      hasMore: paged.hasMore,
    })
  } catch (error) {
    return apiServerError(error)
  }
}

const MANUAL_EXTERNAL_REF_PREFIX = "manual:"

/**
 * Create a task by hand (source MANUAL) in one of the user's projects.
 *
 * The task inherits the project's billable flag unless `billable` is given.
 * When the body carries no `externalRef` one is generated, so each call
 * creates a new task; a repeated explicit `externalRef` creates nothing and
 * returns the existing task without touching its labels. `labelIds` (max 20)
 * are linked in the same transaction as the task.
 *
 * @param req - The incoming request; must be same-origin.
 * @returns 201 with the task (200 on an idempotent replay), 400 on an invalid
 *   body, 401 when unauthenticated, 403 cross-origin, 404 for an unknown or
 *   foreign project or label.
 */
export async function POST(req: Request) {
  const csrf = requireSameOrigin(req)
  if (csrf) return csrf
  const user = await getAuthUser()
  if (!user) return apiUnauthorized()

  try {
    const body = taskCreateBodySchema.parse(await req.json())
    const { row, created } = await createLocalTask(
      user.id,
      {
        ...body,
        source: "MANUAL",
        externalRef:
          body.externalRef ??
          `${MANUAL_EXTERNAL_REF_PREFIX}${crypto.randomUUID()}`,
      },
      { rejectCrossProjectReplay: true },
    )
    return NextResponse.json(
      {
        ...serializeTask(row),
        source: row.source,
        externalRef: row.externalRef,
      },
      { status: created ? 201 : 200 },
    )
  } catch (error) {
    if (error instanceof TaskProjectNotFoundError) return apiNotFound()
    if (error instanceof LabelNotFoundError) return apiNotFound()
    if (error instanceof SyntaxError) {
      return apiBadRequest("Invalid JSON body")
    }
    if (error instanceof TaskExternalRefConflictError) {
      return apiConflict(error.message)
    }
    if (error instanceof TaskIdentifierAllocationError) {
      return apiServiceUnavailable(error.message)
    }
    return apiServerError(error)
  }
}
