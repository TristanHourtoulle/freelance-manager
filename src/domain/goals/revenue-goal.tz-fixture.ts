import { buildRevenueGoal } from "./revenue-goal"

// 23:30 UTC on 30 November is already 1 December in Pacific/Auckland: the
// result must still use the UTC month (30 days, day 30).
const goal = buildRevenueGoal({
  now: new Date(Date.UTC(2026, 10, 30, 23, 30, 0)),
  collectedCents: 150000,
  targetEuros: 5000,
})
process.stdout.write(JSON.stringify(goal))
