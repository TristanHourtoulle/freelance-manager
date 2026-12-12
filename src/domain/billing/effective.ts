import type { BillingMode } from "@/generated/prisma/client"

/**
 * Hours in one billed day. Matches the HOURLY conversion of `lineFromTask`
 * (qty = days * 8), so hours logged on a task and hours billed from its
 * `actualDays` always agree.
 */
export const DEFAULT_HOURS_PER_DAY = 8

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
}

/**
 * Resolve the billing terms that apply to a project's work.
 *
 * Project fields override the client's when set. The rate and the fixed price
 * only fall back to the client's values while the effective mode is still the
 * client's mode: a project switched to HOURLY never inherits a daily rate, it
 * bills 0 until its own rate is set.
 *
 * @param client - The client's stored terms.
 * @param project - The project's optional overrides, or null for none.
 * @returns The effective mode, rate, fixed price and billable flag.
 */
export function resolveEffectiveBilling(
  client: ClientBillingTerms,
  project?: ProjectBillingOverride | null,
): EffectiveBilling {
  const billingMode = project?.billingMode ?? client.billingMode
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
  }
}

/**
 * Convert logged hours into billed days for a project.
 *
 * @param hours - Hours logged, strictly positive.
 * @param hoursPerDay - The project's working hours per day, or null for the
 *   default of {@link DEFAULT_HOURS_PER_DAY}.
 * @returns The equivalent number of days, rounded to the cent of a day.
 */
export function hoursToDays(hours: number, hoursPerDay: number | null): number {
  const perDay =
    hoursPerDay != null && hoursPerDay > 0 ? hoursPerDay : DEFAULT_HOURS_PER_DAY
  return Math.round((hours / perDay) * 100) / 100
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
