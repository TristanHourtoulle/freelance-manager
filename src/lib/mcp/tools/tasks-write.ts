import "server-only"
import { revalidateTag } from "next/cache"
import { z } from "zod/v4"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js"
import type { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db"
import { decimalToNumber } from "@/lib/api"
import { clientsTag } from "@/lib/data/clients"
import { projectsTag } from "@/lib/data/projects"
import { navTag } from "@/lib/data/nav"
import { hoursToDays } from "@/domain/billing/effective"
import {
  localTaskStatusSchema,
  taskCreateSchema,
  taskStatusSchema,
} from "@/lib/schemas/task"
import { timeEntryCreateSchema } from "@/lib/schemas/time-entry"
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

const logTimeOutput = z.object({
  id: z.string(),
  taskId: z.string(),
  hours: z.number(),
  date: z.string(),
  note: z.string().nullable(),
  externalRef: z.string().nullable(),
  taskActualDays: z
    .number()
    .nullable()
    .describe("The task's actualDays after this entry (hours / hours per day)"),
  created: z
    .boolean()
    .describe(
      "false when an entry with this externalRef already existed: the call was a replay, nothing was written and actualDays was not incremented again",
    ),
})

type CreateTaskArgs = z.output<typeof taskCreateSchema>
type SetTaskStatusArgs = z.output<typeof setTaskStatusInput>
type LogTimeArgs = z.output<typeof timeEntryCreateSchema>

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
 * Without an `identifier` it gets `<project key>-<n>` for labels and tables.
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
      async () => {
        const identifier =
          args.identifier ??
          `${project.key}-${
            (await prisma.task.count({
              where: { projectId: project.id, source: { not: "LINEAR" } },
            })) + 1
          }`
        return prisma.task.create({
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
        })
      },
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

const TIME_ENTRY_SELECT = {
  id: true,
  taskId: true,
  hours: true,
  date: true,
  note: true,
  externalRef: true,
  task: { select: { actualDays: true } },
} as const

type TimeEntryRow = Prisma.TimeEntryGetPayload<{
  select: typeof TIME_ENTRY_SELECT
}>

function toTimeEntryOutput(row: TimeEntryRow, created: boolean) {
  return {
    id: row.id,
    taskId: row.taskId,
    hours: decimalToNumber(row.hours) ?? 0,
    date: row.date.toISOString().slice(0, 10),
    note: row.note,
    externalRef: row.externalRef,
    taskActualDays: decimalToNumber(row.task.actualDays),
    created,
  }
}

/**
 * Handler for the log_time tool: records a time entry on a task and adds its
 * days to `Task.actualDays` in the same transaction, idempotent by
 * `externalRef`.
 *
 * Hours become days with the project's `hoursPerDay` (8 when unset), the
 * same factor HOURLY invoice lines use, so billed hours match logged hours.
 * A replay returns the stored entry and never increments `actualDays` twice:
 * if two identical calls race, the loser's transaction (entry and increment)
 * rolls back on the unique index and it returns the winner's entry.
 *
 * @param userId - The resolved MCP principal.
 * @param args - Validated entry payload naming the task by id or externalRef.
 * @returns The entry, the task's new actualDays and whether this call
 *   created it.
 */
export async function logTime(
  userId: string,
  args: LogTimeArgs,
): Promise<CallToolResult> {
  return runMcpTool({ userId, tool: "log_time", args }, async () => {
    const findEntry = () =>
      prisma.timeEntry.findUnique({
        where: {
          userId_externalRef: { userId, externalRef: args.externalRef },
        },
        select: TIME_ENTRY_SELECT,
      })

    const existing = await findEntry()
    if (existing) return toTimeEntryOutput(existing, false)

    const task = await prisma.task.findFirst({
      where: args.taskId
        ? { id: args.taskId, userId }
        : { userId, externalRef: args.taskExternalRef },
      select: { id: true, project: { select: { hoursPerDay: true } } },
    })
    if (!task) throw mcpNotFound("Task")

    const days = hoursToDays(
      args.hours,
      decimalToNumber(task.project.hoursPerDay),
    )

    try {
      const entry = await prisma.$transaction(async (tx) => {
        const created = await tx.timeEntry.create({
          data: {
            userId,
            taskId: task.id,
            hours: args.hours,
            note: args.note,
            date: new Date(`${args.date}T00:00:00.000Z`),
            externalRef: args.externalRef,
          },
          select: { id: true },
        })
        await tx.$executeRaw`
          UPDATE "tasks"
          SET "actualDays" = COALESCE("actualDays", 0) + CAST(${days.toFixed(2)} AS DECIMAL(6, 2)),
              "updatedAt" = NOW()
          WHERE "id" = ${task.id}`
        return tx.timeEntry.findUniqueOrThrow({
          where: { id: created.id },
          select: TIME_ENTRY_SELECT,
        })
      })
      invalidateTaskViews(userId)
      return toTimeEntryOutput(entry, true)
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      const winner = await findEntry()
      if (!winner) throw error
      return toTimeEntryOutput(winner, false)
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
        "Inherits the project's billable flag unless billable is given. identifier (e.g. RG-12) labels it in tables and invoice lines; defaults to <project key>-<n>. " +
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
  server.registerTool(
    "log_time",
    {
      description:
        "Log hours spent on a task (by taskId or by the task's externalRef) with a note and a date. " +
        "Keeps a readable history for invoices and adds hours / hoursPerDay (project setting, default 8) to the task's actualDays. " +
        "Idempotent by externalRef: a replay returns the existing entry with created=false and never adds the hours twice.",
      inputSchema: timeEntryCreateSchema,
      outputSchema: logTimeOutput,
      annotations: writeAnnotations(true),
    },
    (args) => logTime(userId, args),
  )
}
