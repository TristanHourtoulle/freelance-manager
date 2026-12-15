import { toCents } from "@/lib/money"

export const MAX_REVENUE_GOAL = 10_000_000

const MAX_REVENUE_GOAL_CENTS = MAX_REVENUE_GOAL * 100

export type RevenueGoalParseResult =
  | { ok: true; value: number | null; valueCents: number | null }
  | { ok: false; message: string }

const AMOUNT_PATTERN = /^(\d+)(?:[.,](\d{1,2}))?$/

/**
 * Parses the text typed in the monthly revenue goal field.
 *
 * Works in integer cents so no floating point comparison is involved. Spaces
 * (including non-breaking ones) are ignored, and a comma or a point is accepted
 * as the decimal separator.
 *
 * @param raw - The raw field text.
 * @returns `{ ok: true, value: null }` for an empty field (no goal), `{ ok: true, value }`
 *   with the amount in euros when valid, or `{ ok: false, message }` with a French message.
 */
export function parseRevenueGoalInput(raw: string): RevenueGoalParseResult {
  const text = raw.replace(/[\s  ]/g, "")
  if (text === "") return { ok: true, value: null, valueCents: null }

  const match = AMOUNT_PATTERN.exec(text)
  if (!match) {
    return {
      ok: false,
      message: "Saisis un montant valide, avec 2 décimales maximum.",
    }
  }

  const euros = Number(match[1])
  const decimals = (match[2] ?? "").padEnd(2, "0")
  const cents = euros * 100 + Number(decimals)

  if (!Number.isSafeInteger(cents) || cents <= 0) {
    return { ok: false, message: "L'objectif doit être supérieur à 0 €." }
  }
  if (cents > MAX_REVENUE_GOAL_CENTS) {
    return {
      ok: false,
      message: "L'objectif ne peut pas dépasser 10 000 000 €.",
    }
  }

  return { ok: true, value: cents / 100, valueCents: cents }
}

/**
 * Converts a persisted goal in euros to integer cents.
 *
 * @param goal - The goal in euros (at most 2 decimals), or `null` when none is set.
 * @returns The goal in integer cents, or `null` when there is no goal.
 */
export function goalToCents(goal: number | null): number | null {
  return goal === null ? null : toCents(goal)
}

/**
 * Formats a persisted goal for the text field.
 *
 * @param goal - The goal in euros, or `null` when none is set.
 * @returns An empty string for `null`, otherwise the plain decimal representation.
 */
export function goalToInput(goal: number | null): string {
  return goal === null ? "" : String(goal)
}
