import type { BillingMode } from "@/generated/prisma/client"
import { BILLED_HOURS_PER_DAY } from "@/lib/billing-math"

const ACTUAL_DAYS_DECIMALS = 5

/**
 * Billing terms as stored on a client.
 */
export interface ClientBillingTerms {
  billingMode: BillingMode
  rate: number
  fixedPrice?: number | null
}

/**
 * Optional project-level terms. A null field means "use the client's value".
 */
export interface ProjectBillingOverride {
  billingMode: BillingMode | null
  rate: number | null
  fixedPrice: number | null
  billable?: boolean
}

/**
 * Terms that actually apply to a project's work.
 */
export interface EffectiveBilling {
  billingMode: BillingMode
  rate: number
  fixedPrice: number | null
  billable: boolean
  overridden: boolean
  misconfigured: boolean
}

/**
 * Resolve the billing terms that apply to a project's work.
 *
 * Project fields override the client's when set. The rate and the fixed price
 * only fall back to the client's values while the effective mode is still the
 * client's mode. A DAILY or HOURLY mode override without its own rate never
 * bills 0 and never borrows a rate in other units: it is ignored, the client's
 * terms apply and `misconfigured` is true. The schema and a database check
 * make that state impossible for rows written by the app.
 *
 * @param client - The client's stored terms.
 * @param project - The project's optional overrides, or null for none.
 * @returns The effective mode, rate, fixed price and billable flag.
 */
export function resolveEffectiveBilling(
  client: ClientBillingTerms,
  project?: ProjectBillingOverride | null,
): EffectiveBilling {
  const requested = project?.billingMode ?? client.billingMode
  const misconfigured =
    requested !== client.billingMode &&
    requested !== "FIXED" &&
    project?.rate == null
  const billingMode = misconfigured ? client.billingMode : requested
  const sameMode = billingMode === client.billingMode
  const rate = project?.rate ?? (sameMode ? client.rate : 0)
  const fixedPrice =
    project?.fixedPrice ?? (sameMode ? (client.fixedPrice ?? null) : null)
  const overridden =
    project != null &&
    (project.billingMode != null ||
      project.rate != null ||
      project.fixedPrice != null)
  return {
    billingMode,
    rate,
    fixedPrice,
    billable: project?.billable ?? true,
    overridden,
    misconfigured,
  }
}

/**
 * Convert a task's total logged hours into the days stored in `actualDays`.
 *
 * Always computed from the SUM of a task's entries, never accumulated entry
 * by entry, so rounding can never drift (eight 1 h entries are exactly one
 * day). The result keeps five decimals, enough for hours with two decimals
 * divided by 8 to stay exact, so HOURLY lines (days * 8) bill exactly the
 * hours logged.
 *
 * The project's `hoursPerDay` only applies when the work is billed DAILY (a
 * 7 h day bills one day of TJM). Any other mode uses
 * {@link BILLED_HOURS_PER_DAY}, the factor HOURLY lines bill with, so 7 h
 * logged can never become 8 h billed.
 *
 * @param totalHours - Sum of the task's logged hours.
 * @param terms - The effective billing mode and the project's hours per day.
 * @returns The equivalent number of days, rounded to five decimals.
 */
export function loggedHoursToDays(
  totalHours: number,
  terms: { billingMode: BillingMode; hoursPerDay: number | null },
): number {
  const perDay =
    terms.billingMode === "DAILY" &&
    terms.hoursPerDay != null &&
    terms.hoursPerDay > 0
      ? terms.hoursPerDay
      : BILLED_HOURS_PER_DAY
  const factor = 10 ** ACTUAL_DAYS_DECIMALS
  return Math.round((totalHours / perDay) * factor) / factor
}

type NumericLike = number | { toString(): string } | null

function toNumberOrNull(value: NumericLike | undefined): number | null {
  if (value === null || value === undefined) return null
  const parsed = typeof value === "number" ? value : Number(value.toString())
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Effective mode and rate for one task row read with its client's and its
 * project's billing columns (Prisma Decimals or numbers).
 *
 * @param row - The task's client terms and optional project overrides.
 * @returns The billing mode and numeric rate that value this task.
 */
export function taskBillingTerms(row: {
  client: { billingMode: BillingMode; rate: NumericLike }
  project?: { billingMode: BillingMode | null; rate: NumericLike } | null
}): { billingMode: BillingMode; rate: number } {
  const terms = resolveEffectiveBilling(
    {
      billingMode: row.client.billingMode,
      rate: toNumberOrNull(row.client.rate) ?? 0,
    },
    row.project
      ? {
          billingMode: row.project.billingMode,
          rate: toNumberOrNull(row.project.rate),
          fixedPrice: null,
        }
      : null,
  )
  return { billingMode: terms.billingMode, rate: terms.rate }
}

/**
 * Effective mode and rate for a task, from its client's terms and its
 * project's wire-format overrides (as served by the projects API).
 *
 * @param client - The client's stored terms.
 * @param project - The task's project with its `billing` overrides, if known.
 * @returns The billing mode and rate that value the task.
 */
export function termsWithProject(
  client: ClientBillingTerms,
  project?: { billing: ProjectBillingOverride } | null,
): { billingMode: BillingMode; rate: number } {
  const terms = resolveEffectiveBilling(client, project?.billing ?? null)
  return { billingMode: terms.billingMode, rate: terms.rate }
}
