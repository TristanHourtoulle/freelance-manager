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
import {
  loggedHoursToDays,
  resolveEffectiveBilling,
} from "@/domain/billing/effective"
import { timeEntryCreateSchema } from "@/lib/schemas/time-entry"
import {
  McpToolError,
  mcpNotFound,
  runMcpTool,
  writeAnnotations,
} from "@/lib/mcp/tools/common"
import { isUniqueViolation } from "@/lib/mcp/tools/idempotency"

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
    .describe(
      "The task's actualDays after this entry: the sum of its logged hours in days. Invoice lines bill this instead of the estimate.",
    ),
  taskEstimate: z.number().nullable(),
  created: z
    .boolean()
    .describe(
      "false when an entry with this externalRef already existed: the call was a replay and nothing was written",
    ),
})

type LogTimeArgs = z.output<typeof timeEntryCreateSchema>

const TIME_ENTRY_SELECT = {
  id: true,
  taskId: true,
  hours: true,
  date: true,
  note: true,
  externalRef: true,
  task: { select: { actualDays: true, estimate: true } },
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
    taskEstimate: decimalToNumber(row.task.estimate),
    created,
  }
}

const LOCKED_TASK_SELECT = {
  invoiceId: true,
  actualDays: true,
  client: { select: { billingMode: true, rate: true } },
  project: {
    select: {
      billingMode: true,
      rate: true,
      fixedPrice: true,
      hoursPerDay: true,
    },
  },
  _count: { select: { timeEntries: true } },
} as const

/**
 * Handler for the log_time tool: records a time entry on a task created
 * outside Linear and sets `Task.actualDays` from the SUM of the task's
 * entries, idempotent by `externalRef`.
 *
 * - Days come from {@link loggedHoursToDays}: recomputed from the total, so
 *   rounding never drifts, and with the 8 h factor HOURLY lines bill with
 *   (the project's `hoursPerDay` only applies to DAILY billing), so 7 h
 *   logged can never be billed as 8 h.
 * - Once time is logged, invoice lines are seeded from `actualDays` (the
 *   logged time) instead of the estimate, even when it is smaller; the
 *   estimate is returned alongside so the caller sees both.
 * - Refused for Linear tasks (their effort is recorded with
 *   set_task_actual_days), for invoiced tasks, and for a task whose
 *   `actualDays` was set by hand before any entry, which an entry would
 *   otherwise silently overwrite.
 * - The task row is locked for the transaction so concurrent entries are all
 *   counted; a replay returns the stored entry and writes nothing, and when
 *   two identical calls race the loser rolls back on the unique index.
 *
 * @param userId - The resolved MCP principal.
 * @param args - Validated entry payload naming the task by id or externalRef.
 * @returns The entry, the task's actualDays and estimate, and whether this
 *   call created it.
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
      select: { id: true, source: true },
    })
    if (!task) throw mcpNotFound("Task")
    if (task.source === "LINEAR") {
      throw new McpToolError(
        "This task mirrors a Linear issue: log time only on tasks created with create_task; record a Linear task's effort with set_task_actual_days",
      )
    }

    try {
      const entry = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "tasks" WHERE "id" = ${task.id} FOR UPDATE`
        const locked = await tx.task.findUniqueOrThrow({
          where: { id: task.id },
          select: LOCKED_TASK_SELECT,
        })
        if (locked.invoiceId) {
          throw new McpToolError(
            "This task is already invoiced: time can no longer be logged on it",
          )
        }
        if (locked.actualDays !== null && locked._count.timeEntries === 0) {
          throw new McpToolError(
            "This task's actualDays was set by hand: clear it with set_task_actual_days (null) before logging time, so the logged entries become the only source of actualDays",
          )
        }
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
        const total = await tx.timeEntry.aggregate({
          where: { taskId: task.id },
          _sum: { hours: true },
        })
        const terms = resolveEffectiveBilling(
          {
            billingMode: locked.client.billingMode,
            rate: decimalToNumber(locked.client.rate) ?? 0,
          },
          {
            billingMode: locked.project.billingMode,
            rate: decimalToNumber(locked.project.rate),
            fixedPrice: decimalToNumber(locked.project.fixedPrice),
          },
        )
        await tx.task.update({
          where: { id: task.id },
          data: {
            actualDays: loggedHoursToDays(
              decimalToNumber(total._sum.hours) ?? 0,
              {
                billingMode: terms.billingMode,
                hoursPerDay: decimalToNumber(locked.project.hoursPerDay),
              },
            ),
          },
        })
        return tx.timeEntry.findUniqueOrThrow({
          where: { id: created.id },
          select: TIME_ENTRY_SELECT,
        })
      })
      revalidateTag(projectsTag(userId), "max")
      revalidateTag(clientsTag(userId), "max")
      revalidateTag(navTag(userId), "max")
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
 * Register the time entry tools on the given MCP server for one principal.
 *
 * @param server - The per-request McpServer instance.
 * @param userId - The resolved MCP principal.
 */
export function registerTimeEntryTools(
  server: McpServer,
  userId: string,
): void {
  server.registerTool(
    "log_time",
    {
      description:
        "Log hours spent on a task created with create_task (by taskId or by the task's externalRef) with a note and a date. " +
        "Keeps a readable history for invoices and sets the task's actualDays to the total logged hours in days (8 h per day; a DAILY project's hoursPerDay when set). " +
        "Once time is logged, invoices bill the logged time instead of the estimate. " +
        "Refused for Linear tasks, invoiced tasks, and tasks whose actualDays was set by hand. " +
        "Idempotent by externalRef: a replay returns the existing entry with created=false and never adds the hours twice.",
      inputSchema: timeEntryCreateSchema,
      outputSchema: logTimeOutput,
      annotations: writeAnnotations(true),
    },
    (args) => logTime(userId, args),
  )
}
