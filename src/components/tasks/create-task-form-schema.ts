import { z } from "zod/v4"
import { MAX_LABELS_PER_TASK } from "@/domain/labels/types"
import type { CreateTaskPayload } from "@/hooks/use-tasks"

export const MAX_TITLE_LENGTH = 300
export const MAX_ESTIMATE_DAYS = 9999.99

export const CREATE_TASK_STATUS_OPTIONS = [
  { value: "BACKLOG", label: "Backlog" },
  { value: "IN_PROGRESS", label: "En cours" },
  { value: "PENDING_INVOICE", label: "À facturer" },
] as const

const NUMBER_PATTERN = /^-?\d+([.,]\d+)?$/
// The 2-decimal check runs on the typed text, not the parsed number, to avoid
// float rounding artefacts (e.g. 1.255 must be rejected, not rounded).
// Trailing zeros ("1.250") are not significant and stay accepted.
const AT_MOST_TWO_DECIMALS_PATTERN = /^-?\d+([.,]\d{1,2}0*)?$/

/**
 * Parses the free-text estimate field into a number of days.
 *
 * @param raw - The raw input, possibly with a decimal comma or surrounding spaces.
 * @returns `null` for an empty field, `NaN` for anything that is not a plain
 *   decimal number (so `Infinity`, `1e3` and `0x10` are rejected), else the value.
 */
export function parseEstimateInput(raw: string): number | null {
  const trimmed = raw.trim()
  if (trimmed === "") return null
  if (!NUMBER_PATTERN.test(trimmed)) return Number.NaN
  return Number(trimmed.replace(",", "."))
}

export const createTaskFormSchema = z.object({
  projectId: z.string().min(1, "Choisis un projet."),
  title: z
    .string()
    .trim()
    .min(1, "Le titre est requis.")
    .max(
      MAX_TITLE_LENGTH,
      `Le titre ne peut pas dépasser ${MAX_TITLE_LENGTH} caractères.`,
    ),
  description: z.string(),
  status: z.enum(["BACKLOG", "IN_PROGRESS", "PENDING_INVOICE"]),
  estimate: z.string().superRefine((value, ctx) => {
    const days = parseEstimateInput(value)
    if (days === null) return
    if (Number.isNaN(days)) {
      ctx.addIssue({
        code: "custom",
        message: "L’estimation doit être un nombre.",
      })
    } else if (days < 0 || days > MAX_ESTIMATE_DAYS) {
      ctx.addIssue({
        code: "custom",
        message: "L’estimation doit être comprise entre 0 et 9999,99 jours.",
      })
    } else if (!AT_MOST_TWO_DECIMALS_PATTERN.test(value.trim())) {
      ctx.addIssue({
        code: "custom",
        message: "L’estimation ne peut pas avoir plus de 2 décimales.",
      })
    }
  }),
  labelIds: z
    .array(z.string())
    .max(
      MAX_LABELS_PER_TASK,
      `Une tâche ne peut pas avoir plus de ${MAX_LABELS_PER_TASK} étiquettes.`,
    ),
})

export type CreateTaskFormValues = z.infer<typeof createTaskFormSchema>

/**
 * Builds the `POST /api/tasks` body from validated form values.
 *
 * @param values - Form values that already passed {@link createTaskFormSchema}.
 * @param billable - The effective billable flag (project default or user choice).
 * @returns The payload, with empty description and estimate left out.
 */
export function buildCreateTaskPayload(
  values: CreateTaskFormValues,
  billable: boolean,
): CreateTaskPayload {
  const description = values.description.trim()
  const estimateDays = parseEstimateInput(values.estimate)
  return {
    projectId: values.projectId,
    title: values.title.trim(),
    ...(description === "" ? {} : { description }),
    status: values.status,
    ...(estimateDays === null ? {} : { estimateDays }),
    ...(values.labelIds.length === 0 ? {} : { labelIds: values.labelIds }),
    billable,
  }
}
