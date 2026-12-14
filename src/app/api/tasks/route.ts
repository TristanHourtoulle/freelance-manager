import { NextResponse } from "next/server"
import { prisma } from "@/lib/db"
import { serializeTask } from "@/lib/data/task-dto"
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

/**
 * Task list (default) and chip-count aggregate (`?summary=status`) endpoint.
 *
 * Multi-select narrowing uses one comma-separated query param per dimension —
 * `clientIds=c1,c2&projectIds=p1` — shared by both modes so the list and the
 * counts can never disagree. A single value is a one-element list. An absent
 * or empty param means "no narrowing" (all rows), never "match nothing".
 * Lists longer than 200 ids are rejected with a 400.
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
      })
      const counts = await getTaskCountsSummary(user.id, {
        clientIds: parsed.clientIds,
        projectIds: parsed.projectIds,
      })
      return NextResponse.json(counts)
    }
    const clientIds = parseIdListParam(url, "clientIds")
    const projectIds = parseIdListParam(url, "projectIds")
    const status = url.searchParams.get("status") ?? undefined
    const billableParam = url.searchParams.get("billable")
    const billable =
      billableParam === null
        ? undefined
        : taskBillableQuerySchema.parse(billableParam)
    const { cursor, limit } = parsePagination(req)
    const q = parseSearchQuery(req)

    const rows = await prisma.task.findMany({
      where: {
        userId: user.id,
        ...(clientIds && clientIds.length > 0
          ? { clientId: { in: clientIds } }
          : {}),
        ...(projectIds && projectIds.length > 0
          ? { projectId: { in: projectIds } }
          : {}),
        ...(billable === undefined ? {} : { billable }),
        ...(q
          ? {
              OR: [
                {
                  linearIdentifier: {
                    contains: q,
                    mode: "insensitive" as const,
                  },
                },
                { title: { contains: q, mode: "insensitive" as const } },
              ],
            }
          : {}),
        ...(status
          ? {
              status: status as
                | "PENDING_INVOICE"
                | "DONE"
                | "IN_PROGRESS"
                | "BACKLOG"
                | "CANCELED",
            }
          : {
              status: {
                in: ["PENDING_INVOICE", "DONE", "IN_PROGRESS", "BACKLOG"],
              },
            }),
      },
      orderBy: [
        { projectId: "asc" },
        { linearIdentifier: "asc" },
        { id: "asc" },
      ],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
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
      },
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
 * returns the existing task.
 *
 * @param req - The incoming request; must be same-origin.
 * @returns 201 with the task (200 on an idempotent replay), 400 on an invalid
 *   body, 401 when unauthenticated, 403 cross-origin, 404 for an unknown or
 *   foreign project.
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
