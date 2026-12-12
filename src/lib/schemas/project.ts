import { z } from "zod/v4"

export const projectStatusSchema = z.enum(["ACTIVE", "PAUSED", "COMPLETED"])

/**
 * Linking a project = picking the Linear project we want to mirror locally.
 * The Linear project's name/key/description are then fetched server-side.
 */
export const projectLinkSchema = z.object({
  clientId: z.string().min(1),
  linearProjectId: z.string().min(1),
})

const optionalUrl = z
  .union([z.url({ protocol: /^https?$/ }).trim(), z.literal("")])
  .nullish()
  .transform((v) => (v ? v : null))

/**
 * App-owned edits on a mirrored project: the three access URLs, the markdown
 * runbook and the local status. Linear-mirrored columns are never accepted
 * here.
 */
export const projectUpdateSchema = z.object({
  status: projectStatusSchema.optional(),
  repoUrl: optionalUrl,
  stagingUrl: optionalUrl,
  prodUrl: optionalUrl,
  runbook: z
    .string()
    .max(20_000)
    .nullish()
    .transform((v) => (v && v.trim() ? v : null)),
})

export type ProjectLinkInput = z.input<typeof projectLinkSchema>
export type ProjectUpdateInput = z.input<typeof projectUpdateSchema>

/**
 * Stable caller-owned identifier that makes a create call idempotent: a
 * replay with the same value returns the existing row instead of a new one.
 */
export const externalRefSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[\w.:/#@-]+$/, "Use letters, digits and . : / # @ - _ only")

export const recordSourceInputSchema = z.enum(["REGIE", "MANUAL"])

/**
 * Creating a project that is NOT mirrored from Linear (Régie or manual). The
 * billing columns are optional overrides of the client's terms.
 */
export const projectCreateSchema = z
  .object({
    clientId: z.string().min(1),
    name: z.string().trim().min(1).max(120),
    key: z
      .string()
      .trim()
      .min(1)
      .max(12)
      .regex(/^[A-Za-z0-9-]+$/, "Letters, digits and dashes only")
      .transform((v) => v.toUpperCase())
      .optional(),
    description: z.string().max(5000).nullish(),
    repoUrl: optionalUrl,
    status: projectStatusSchema.default("ACTIVE"),
    billingMode: z.enum(["DAILY", "FIXED", "HOURLY"]).nullish(),
    rate: z.number().min(0).max(100_000).nullish(),
    fixedPrice: z.number().min(0).max(10_000_000).nullish(),
    billable: z.boolean().default(true),
    hoursPerDay: z
      .number()
      .gt(0)
      .max(24)
      .nullish()
      .describe("Hours in one billed day for DAILY billing only (default 8)"),
    source: recordSourceInputSchema.default("MANUAL"),
    externalRef: externalRefSchema,
  })
  .superRefine((value, ctx) => {
    if (
      (value.billingMode === "DAILY" || value.billingMode === "HOURLY") &&
      value.rate == null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["rate"],
        message: "A DAILY or HOURLY billing override requires its own rate",
      })
    }
    if (value.billingMode === "FIXED" && value.fixedPrice == null) {
      ctx.addIssue({
        code: "custom",
        path: ["fixedPrice"],
        message: "A FIXED billing override requires its own fixedPrice",
      })
    }
  })

export type ProjectCreateInput = z.input<typeof projectCreateSchema>

const KEY_MAX_CHARS = 4

/**
 * Derive a short upper-case project key from its name when none is given.
 *
 * @param name - The project name.
 * @returns Up to four letters or digits, or "PRJ" when the name has none.
 */
export function deriveProjectKey(name: string): string {
  const words = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)
  if (words.length === 0) return "PRJ"
  const initials = words.map((w) => w[0]).join("")
  const key = words.length > 1 ? initials : (words[0] ?? "")
  return key.slice(0, KEY_MAX_CHARS)
}
