import { z } from "zod/v4"
import { externalRefSchema } from "@/lib/schemas/project"

const MAX_HOURS_PER_ENTRY = 24

/**
 * Logging time on a task. The task is named by its id or by the externalRef
 * it was created with; exactly one of the two is required.
 */
export const timeEntryCreateSchema = z
  .object({
    taskId: z.string().min(1).optional(),
    taskExternalRef: externalRefSchema.optional(),
    hours: z.number().gt(0).max(MAX_HOURS_PER_ENTRY),
    note: z.string().trim().min(1).max(500),
    date: z.iso.date(),
    externalRef: externalRefSchema,
  })
  .refine(
    (v) => (v.taskId === undefined) !== (v.taskExternalRef === undefined),
    {
      message: "Pass exactly one of taskId or taskExternalRef",
      path: ["taskId"],
    },
  )

export type TimeEntryCreateInput = z.input<typeof timeEntryCreateSchema>
