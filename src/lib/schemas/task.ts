import { z } from "zod/v4"
import { validateBillability } from "@/domain/tasks/billability"
import { taskLabelIdsSchema } from "@/lib/schemas/label"
import { externalRefSchema } from "@/lib/schemas/project"

export const taskStatusSchema = z.enum([
  "BACKLOG",
  "IN_PROGRESS",
  "PENDING_INVOICE",
  "DONE",
  "CANCELED",
])

export const taskPrioritySchema = z.enum([
  "NONE",
  "LOW",
  "MEDIUM",
  "HIGH",
  "URGENT",
])

export const taskFilterSchema = z.object({
  search: z.string().optional(),
  status: taskStatusSchema.optional(),
  clientId: z.string().optional(),
  projectId: z.string().optional(),
})

export type TaskFilterInput = z.input<typeof taskFilterSchema>

export const nonBillableReasonSchema = z.enum([
  "BUG_FIX_ALREADY_INVOICED",
  "NON_BILLED_WORK",
  "COMMERCIAL_GESTURE",
  "OTHER",
])

export const taskBillabilitySchema = z
  .object({
    billable: z.boolean(),
    nonBillableReason: nonBillableReasonSchema.nullable().default(null),
    nonBillableNote: z.string().max(500).nullable().default(null),
  })
  .superRefine((value, ctx) => {
    const result = validateBillability(value)
    if (!result.ok) {
      ctx.addIssue({ code: "custom", message: result.error })
    }
  })

export type TaskBillabilityWireInput = z.input<typeof taskBillabilitySchema>

export const taskUpdateSchema = z.object({
  actualDays: z.coerce.number().min(0).max(9999.99).nullable().optional(),
  billability: taskBillabilitySchema.optional(),
})

export type TaskUpdateInput = z.input<typeof taskUpdateSchema>

export const taskBulkBillabilitySchema = z.intersection(
  z.object({
    taskIds: z.array(z.string().min(1)).min(1).max(500),
  }),
  taskBillabilitySchema,
)

export type TaskBulkBillabilityInput = z.input<typeof taskBulkBillabilitySchema>

export const taskBillableQuerySchema = z
  .enum(["true", "false"])
  .transform((v) => v === "true")

/**
 * Statuses a caller may set on a task that is not mirrored from Linear.
 * DONE stays out because it means "invoiced" and only the invoice lifecycle
 * sets it; CANCELED stays out because removing work is done in the app.
 */
export const localTaskStatusSchema = z.enum([
  "BACKLOG",
  "IN_PROGRESS",
  "PENDING_INVOICE",
])

/**
 * Creating a task that is NOT mirrored from Linear (Régie or manual). When
 * `billable` is omitted the task inherits its project's billable flag.
 */
export const taskCreateSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(20_000).nullish(),
  status: localTaskStatusSchema.default("BACKLOG"),
  estimateDays: z.number().min(0).max(9999.99).nullish(),
  billable: z.boolean().optional(),
  source: z.enum(["REGIE", "MANUAL"]).default("MANUAL"),
  externalRef: externalRefSchema,
})

export type TaskCreateInput = z.input<typeof taskCreateSchema>

/**
 * Body of `POST /api/tasks`: the UI sends neither `source` nor `externalRef`.
 * The server forces source MANUAL and generates the externalRef when absent;
 * an explicit externalRef is still honoured so a retried request is idempotent.
 */
export const taskCreateBodySchema = taskCreateSchema
  .omit({ source: true, externalRef: true })
  .extend({
    externalRef: externalRefSchema.optional(),
    labelIds: taskLabelIdsSchema.optional(),
  })

export type TaskCreateBodyInput = z.input<typeof taskCreateBodySchema>

/** Body of `PUT /api/tasks/[id]/labels`: the complete new label set. */
export const taskLabelsPutBodySchema = z.object({
  labelIds: taskLabelIdsSchema,
})
