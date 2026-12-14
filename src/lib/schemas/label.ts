import { z } from "zod/v4"
import {
  LABEL_NAME_MAX_LENGTH,
  MAX_LABELS_PER_TASK,
} from "@/domain/labels/types"

export const labelNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(LABEL_NAME_MAX_LENGTH)

// Any valid hex is accepted by the API (the UI only offers the palette);
// normalised to lowercase so equal colors compare equal.
export const labelColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((value) => value.toLowerCase())

export const labelCreateBodySchema = z
  .object({
    name: labelNameSchema,
    color: labelColorSchema,
  })
  .strict()

export const labelUpdateBodySchema = z
  .object({
    name: labelNameSchema.optional(),
    color: labelColorSchema.optional(),
  })
  .strict()
  .refine((body) => body.name !== undefined || body.color !== undefined, {
    message: "At least one of name or color is required",
  })

// Duplicates are silently collapsed (order of first appearance kept); the
// limit applies to the deduplicated set.
export const taskLabelIdsSchema = z
  .array(z.string().min(1))
  .transform((ids) => [...new Set(ids)])
  .pipe(z.array(z.string()).max(MAX_LABELS_PER_TASK))

export type LabelCreateInput = z.input<typeof labelCreateBodySchema>
export type LabelUpdateInput = z.input<typeof labelUpdateBodySchema>
