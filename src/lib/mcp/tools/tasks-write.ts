import "server-only"
import { revalidateTag } from "next/cache"
import { z } from "zod/v4"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js"
import { prisma } from "@/lib/db"
import { decimalToNumber } from "@/lib/api"
import { clientsTag } from "@/lib/data/clients"
import { projectsTag } from "@/lib/data/projects"
import { navTag } from "@/lib/data/nav"
import {
  localTaskStatusSchema,
  taskCreateSchema,
  taskStatusSchema,
} from "@/lib/schemas/task"
import {
  McpToolError,
  mcpNotFound,
  runMcpTool,
  TITLE_MAX_CHARS,
  truncateText,
  writeAnnotations,
} from "@/lib/mcp/tools/common"
import {
  findOrCreateByExternalRef,
  isUniqueViolation,
} from "@/lib/mcp/tools/idempotency"

const NON_BILLABLE_PROJECT_NOTE = "Projet non facturable"

const createTaskOutput = z.object({
  id: z.string(),
  projectId: z.string(),
  clientId: z.string(),
  identifier: z.string().nullable(),
  title: z.string(),
  status: taskStatusSchema,
  estimate: z.number().nullable(),
  actualDays: z.number().nullable(),
  billable: z.boolean(),
  source: z.enum(["LINEAR", "REGIE", "MANUAL"]),
  externalRef: z.string().nullable(),
  created: z
    .boolean()
    .describe(
      "false when a task with this externalRef already existed: the call was a replay and nothing was written",
    ),
})

const setTaskStatusInput = z.object({
  taskId: z.string().min(1),
  status: localTaskStatusSchema,
})

const setTaskStatusOutput = z.object({
  id: z.string(),
  status: taskStatusSchema,
  completedAt: z.string().nullable(),
})

type CreateTaskArgs = z.output<typeof taskCreateSchema>
type SetTaskStatusArgs = z.output<typeof setTaskStatusInput>

const TASK_WRITE_SELECT = {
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
} as const

const COMPLETED_STATUSES = new Set(["PENDING_INVOICE", "DONE"])

const IDENTIFIER_ATTEMPTS = 10

/**
 * Create a non-Linear task under a freshly allocated `<KEY>-R<n>` identifier.
 *
 * The "R" keeps these identifiers out of Linear's `<TEAM>-<n>` space, so an
 * invoice label like `[JA-R3]` can never be mistaken for a Linear issue. A
 * partial unique index on (projectId, identifier) for non-Linear rows makes
 * concurrent creations collide instead of duplicating: on a collision the
 * next number is tried. A collision on the caller's externalRef is rethrown
 * so the idempotent wrapper returns the row that won.
 *
 * @param project - The project's id and key.
 * @param externalRefTaken - Whether the caller's externalRef now exists.
 * @param create - Inserts the task with the given identifier.
 * @returns The created row.
 * @throws McpToolError when no identifier could be allocated.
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
  throw new McpToolError(
    "Could not allocate a task identifier, please retry the call",
  )
}

function invalidateTaskViews(userId: string): void {
  revalidateTag(projectsTag(userId), "max")
  revalidateTag(clientsTag(userId), "max")
  revalidateTag(navTag(userId), "max")
}

/**
 * Handler for the create_task tool: creates a task that is not mirrored from
 * Linear, idempotent by `externalRef`.
 *
 * The task joins the project's client. It inherits the project's billable
 * flag unless `billable` is given; a non-billable task is recorded with the
 * NON_BILLED_WORK reason so it stays valid for the app's billability rules.
 * Its identifier is generated as `<project key>-R<n>` (see
 * {@link createWithLocalIdentifier}).
 *
 * @param userId - The resolved MCP principal.
 * @param args - Validated task payload.
 * @returns The task and whether this call created it.
 */
export async function createTask(
  userId: string,
  args: CreateTaskArgs,
): Promise<CallToolResult> {
  return runMcpTool({ userId, tool: "create_task", args }, async () => {
    const project = await prisma.project.findFirst({
      where: { id: args.projectId, userId },
      select: { id: true, clientId: true, key: true, billable: true },
    })
    if (!project) throw mcpNotFound("Project")

    const billable = args.billable ?? project.billable
    const billability = billable
      ? { billable: true }
      : {
          billable: false,
          nonBillableReason: "NON_BILLED_WORK" as const,
          nonBillableNote: NON_BILLABLE_PROJECT_NOTE,
          nonBillableAt: new Date(),
        }

    const { row, created } = await findOrCreateByExternalRef(
      () =>
        prisma.task.findUnique({
          where: {
            userId_externalRef: { userId, externalRef: args.externalRef },
          },
          select: TASK_WRITE_SELECT,
        }),
      () =>
        createWithLocalIdentifier(
          project,
          async () =>
            (await prisma.task.count({
              where: { userId, externalRef: args.externalRef },
            })) > 0,
          (identifier) =>
            prisma.task.create({
              data: {
                userId,
                clientId: project.clientId,
                projectId: project.id,
                linearIdentifier: identifier,
                title: args.title,
                description: args.description ?? null,
                status: args.status,
                estimate: args.estimateDays ?? null,
                completedAt: COMPLETED_STATUSES.has(args.status)
                  ? new Date()
                  : null,
                source: args.source,
                externalRef: args.externalRef,
                ...billability,
              },
              select: TASK_WRITE_SELECT,
            }),
        ),
    )

    if (created) invalidateTaskViews(userId)

    return {
      id: row.id,
      projectId: row.projectId,
      clientId: row.clientId,
      identifier: row.linearIdentifier,
      title: truncateText(row.title, TITLE_MAX_CHARS),
      status: row.status,
      estimate: decimalToNumber(row.estimate),
      actualDays: decimalToNumber(row.actualDays),
      billable: row.billable,
      source: row.source,
      externalRef: row.externalRef,
      created,
    }
  })
}

/**
 * Handler for the set_task_status tool, limited to tasks NOT mirrored from
 * Linear: a Linear task's status belongs to the sync and would be overwritten.
 * An invoiced task is refused because its status belongs to the invoice.
 *
 * @param userId - The resolved MCP principal.
 * @param args - Validated task id and status.
 * @returns The new status and completion date, or an error result.
 */
export async function setTaskStatus(
  userId: string,
  args: SetTaskStatusArgs,
): Promise<CallToolResult> {
  return runMcpTool({ userId, tool: "set_task_status", args }, async () => {
    const task = await prisma.task.findFirst({
      where: { id: args.taskId, userId },
      select: { id: true, source: true, invoiceId: true, completedAt: true },
    })
    if (!task) throw mcpNotFound("Task")
    if (task.source === "LINEAR") {
      throw new McpToolError(
        "This task mirrors a Linear issue: change its status in Linear, the sync owns it",
      )
    }
    if (task.invoiceId) {
      throw new McpToolError(
        "This task is already invoiced: its status belongs to the invoice",
      )
    }
    const completedAt = COMPLETED_STATUSES.has(args.status)
      ? (task.completedAt ?? new Date())
      : null
    const updated = await prisma.task.update({
      where: { id: task.id },
      data: { status: args.status, completedAt },
      select: { id: true, status: true, completedAt: true },
    })
    invalidateTaskViews(userId)
    return {
      id: updated.id,
      status: updated.status,
      completedAt: updated.completedAt?.toISOString() ?? null,
    }
  })
}

/**
 * Register the task write tools on the given MCP server for one principal.
 *
 * @param server - The per-request McpServer instance.
 * @param userId - The resolved MCP principal.
 */
export function registerTaskWriteTools(
  server: McpServer,
  userId: string,
): void {
  server.registerTool(
    "create_task",
    {
      description:
        "Create a task in a project, NOT mirrored from Linear (source REGIE or MANUAL). " +
        "Idempotent by externalRef: calling again with the same externalRef returns the existing task with created=false and writes nothing. " +
        "Inherits the project's billable flag unless billable is given. Gets the identifier <project key>-R<n> (e.g. JA-R3), used in tables and invoice lines. " +
        "status may be BACKLOG, IN_PROGRESS or PENDING_INVOICE (ready to bill).",
      inputSchema: taskCreateSchema,
      outputSchema: createTaskOutput,
      annotations: writeAnnotations(true),
    },
    (args) => createTask(userId, args),
  )
  server.registerTool(
    "set_task_status",
    {
      description:
        "Set the status of a task that is NOT mirrored from Linear (BACKLOG, IN_PROGRESS, or PENDING_INVOICE when the work is finished and ready to bill). " +
        "Refused for Linear tasks (the sync owns their status) and for invoiced tasks.",
      inputSchema: setTaskStatusInput,
      outputSchema: setTaskStatusOutput,
      annotations: writeAnnotations(true),
    },
    (args) => setTaskStatus(userId, args),
  )
}
