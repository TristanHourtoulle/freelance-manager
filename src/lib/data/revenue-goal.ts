import { prisma } from "@/lib/db"
import { centsToEuros } from "@/domain/goals/revenue-goal"
import type { MonthTotalRow } from "@/domain/analytics/month-buckets"

/** Cents collected during one UTC calendar month. */
export interface CollectedCentsRow {
  month: Date
  cents: number
}

/**
 * Sums a user's payments per month of `paidAt`, in integer cents (exact, no float drift).
 *
 * @param userId - Owner of the payments.
 * @param since - Only payments with `paidAt >= since` are counted.
 * @returns One row per month that has payments, ordered by month ascending.
 */
export async function getCollectedCentsByMonth(
  userId: string,
  since: Date,
): Promise<CollectedCentsRow[]> {
  const rows = await prisma.$queryRaw<
    { month: Date; cents: bigint | number }[]
  >`
    SELECT date_trunc('month', "paidAt") AS month,
           (SUM(amount) * 100)::bigint AS cents
    FROM payments
    WHERE "userId" = ${userId} AND "paidAt" >= ${since}
    GROUP BY 1
    ORDER BY 1
  `
  return rows.map((row) => ({ month: row.month, cents: Number(row.cents) }))
}

/**
 * Converts monthly cents rows into euro totals usable by `buildMonthlyBuckets`.
 *
 * @param rows - Monthly collected cents.
 * @returns Rows of `{ month, total }` with `total` in euros.
 */
export function centsByMonthToTotals(
  rows: readonly CollectedCentsRow[],
): MonthTotalRow[] {
  return rows.map((row) => ({
    month: row.month,
    total: centsToEuros(row.cents),
  }))
}
