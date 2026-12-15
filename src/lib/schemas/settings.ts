import { z } from "zod/v4"

/**
 * Fallback late-fee policy applied whenever `UserSettings` carries no
 * explicit `lateFeeFixedAmount` / `lateFeeAnnualRate` (mirrors the Prisma
 * column defaults). Shared by the settings route, the claim/waive route,
 * and their MCP twins so the fallback numbers never drift apart.
 */
export const DEFAULT_LATE_FEE_FIXED_AMOUNT = 40
export const DEFAULT_LATE_FEE_ANNUAL_RATE = 0.1

const MAX_MONTHLY_REVENUE_GOAL = 10_000_000

// Tolerance absorbs binary float noise (e.g. 1500.55 * 100 = 150054.99999999997).
function hasAtMostTwoDecimals(value: number): boolean {
  const cents = value * 100
  return Math.abs(cents - Math.round(cents)) < 1e-6
}

export const settingsUpdateSchema =z.object({
  defaultCurrency: z.string().length(3).optional(),
  defaultPaymentDays: z.coerce.number().int().min(0).max(180).optional(),
  defaultRate: z.coerce.number().min(0).max(100_000).optional(),
  workingDaysPerWeek: z.coerce.number().int().min(1).max(7).optional(),
  lateFeeFixedAmount: z.coerce.number().min(0).max(10_000).optional(),
  lateFeeAnnualRate: z.coerce.number().min(0).max(1).optional(),
  // No coerce: it would turn null and "" into 0, and 0 is not a valid goal.
  monthlyRevenueGoal: z
    .number()
    .gt(0)
    .max(MAX_MONTHLY_REVENUE_GOAL)
    .refine(hasAtMostTwoDecimals, "At most 2 decimals allowed")
    .nullable()
    .optional(),
})

export const linearTokenSchema = z.object({
  token: z.string().min(10).max(200),
})

export type SettingsUpdateInput = z.input<typeof settingsUpdateSchema>
export type LinearTokenInput = z.input<typeof linearTokenSchema>
