import path from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

import { toCents } from "@/lib/money"
import { runTzFixture } from "@/test/run-tz-fixture"
import {
  buildRevenueGoal,
  centsToEuros,
  daysInUtcMonth,
  goalPercent,
  goalPercentFromEuros,
  projectMonthEndCents,
  utcDayOfMonth,
} from "./revenue-goal"

const __dirname = path.dirname(fileURLToPath(import.meta.url))

describe("centsToEuros", () => {
  it("should divide by 100 when given integer cents", () => {
    expect(centsToEuros(123456)).toBe(1234.56)
    expect(centsToEuros(30)).toBe(0.3)
    expect(centsToEuros(0)).toBe(0)
  })

  it("should throw when given NaN or Infinity", () => {
    expect(() => centsToEuros(Number.NaN)).toThrow(RangeError)
    expect(() => centsToEuros(Number.NEGATIVE_INFINITY)).toThrow(RangeError)
  })
})

describe("daysInUtcMonth", () => {
  it("should return 31 when the month has 31 days", () => {
    expect(daysInUtcMonth(new Date(Date.UTC(2026, 11, 15)))).toBe(31)
  })

  it("should return 30 when the month has 30 days", () => {
    expect(daysInUtcMonth(new Date(Date.UTC(2026, 3, 15)))).toBe(30)
  })

  it("should return 28 when February is in a common year", () => {
    expect(daysInUtcMonth(new Date(Date.UTC(2026, 1, 10)))).toBe(28)
  })

  it("should return 29 when February is in a leap year (2028)", () => {
    expect(daysInUtcMonth(new Date(Date.UTC(2028, 1, 10)))).toBe(29)
  })

  it("should use the UTC month when local time would be in the next month", () => {
    expect(daysInUtcMonth(new Date("2026-01-31T23:59:59.999Z"))).toBe(31)
    expect(daysInUtcMonth(new Date("2026-02-01T00:00:00.000Z"))).toBe(28)
  })

  it("should throw when the date is invalid", () => {
    expect(() => daysInUtcMonth(new Date(Number.NaN))).toThrow(RangeError)
  })
})

describe("utcDayOfMonth", () => {
  it("should return 1 when it is the first day of the month", () => {
    expect(utcDayOfMonth(new Date("2026-12-01T00:00:00.000Z"))).toBe(1)
  })

  it("should return 31 when it is the last day of a 31-day month", () => {
    expect(utcDayOfMonth(new Date("2026-12-31T23:59:59.999Z"))).toBe(31)
  })

  it("should return 29 on 29 February 2028", () => {
    expect(utcDayOfMonth(new Date(Date.UTC(2028, 1, 29)))).toBe(29)
  })

  it("should switch day at UTC midnight on a month boundary", () => {
    expect(utcDayOfMonth(new Date("2026-11-30T23:59:59.999Z"))).toBe(30)
    expect(utcDayOfMonth(new Date("2026-12-01T00:00:00.000Z"))).toBe(1)
  })

  it("should throw when the date is invalid", () => {
    expect(() => utcDayOfMonth(new Date(Number.NaN))).toThrow(RangeError)
  })
})

describe("goalPercent", () => {
  it("should return null when the target is null", () => {
    expect(goalPercent(1000, null)).toBeNull()
  })

  it("should return null when the target is 0 or negative", () => {
    expect(goalPercent(1000, 0)).toBeNull()
    expect(goalPercent(1000, -500)).toBeNull()
  })

  it("should return null when the target is not finite", () => {
    expect(goalPercent(1000, Number.NaN)).toBeNull()
    expect(goalPercent(1000, Number.POSITIVE_INFINITY)).toBeNull()
  })

  it("should round to one decimal when the ratio is not exact", () => {
    expect(goalPercent(1, 3)).toBe(33.3)
    expect(goalPercent(2, 3)).toBe(66.7)
  })

  it("should return 0 when nothing is collected", () => {
    expect(goalPercent(0, 500000)).toBe(0)
  })

  it("should not cap the percent when collected exceeds the target", () => {
    expect(goalPercent(750000, 500000)).toBe(150)
  })

  it("should return 100 when collected equals the target", () => {
    expect(goalPercent(500000, 500000)).toBe(100)
  })

  it("should treat invalid collected amounts as 0", () => {
    expect(goalPercent(Number.NaN, 500000)).toBe(0)
    expect(goalPercent(Number.POSITIVE_INFINITY, 500000)).toBe(0)
    expect(goalPercent(-100, 500000)).toBe(0)
    expect(goalPercent(-0, 500000)).toBe(0)
  })

})

describe("goalPercentFromEuros", () => {
  it("should equal goalPercent on the converted cents when amounts are valid", () => {
    expect(goalPercentFromEuros(1234.86, 5000)).toBe(
      goalPercent(123486, 500000),
    )
    expect(goalPercentFromEuros(0.1 + 0.2, 1)).toBe(goalPercent(30, 100))
    expect(goalPercentFromEuros(7500, 5000)).toBe(goalPercent(750000, 500000))
  })

  it("should return the same value as goalPercent when inputs are edge cases", () => {
    const paids = [0, -0, -10, Number.NaN, Number.POSITIVE_INFINITY]
    const goals = [null, 0, -5, Number.NaN, Number.POSITIVE_INFINITY, 5000]
    for (const paid of paids) {
      for (const goal of goals) {
        expect(goalPercentFromEuros(paid, goal)).toBe(
          goalPercent(toCents(paid), goal === null ? null : toCents(goal)),
        )
      }
    }
  })

  it("should return 0 for invalid paid and null for an invalid goal", () => {
    expect(goalPercentFromEuros(Number.NaN, 5000)).toBe(0)
    expect(goalPercentFromEuros(-10, 5000)).toBe(0)
    expect(Object.is(goalPercentFromEuros(-0, 5000), 0)).toBe(true)
    expect(goalPercentFromEuros(1000, Number.NaN)).toBeNull()
    expect(goalPercentFromEuros(1000, null)).toBeNull()
    expect(goalPercentFromEuros(1000, 0)).toBeNull()
  })
})

describe("projectMonthEndCents", () => {
  it("should extrapolate linearly when part of the month has elapsed", () => {
    expect(projectMonthEndCents(100000, 10, 30)).toBe(300000)
  })

  it("should round to the nearest cent when the result is fractional", () => {
    expect(projectMonthEndCents(100, 3, 31)).toBe(1033)
  })

  it("should return the collected amount when it is the last day", () => {
    expect(projectMonthEndCents(123456, 31, 31)).toBe(123456)
  })

  it("should project the whole month when it is the first day", () => {
    expect(projectMonthEndCents(5000, 1, 31)).toBe(155000)
  })

  it("should return 0 when nothing is collected", () => {
    expect(projectMonthEndCents(0, 12, 31)).toBe(0)
  })

  it("should return 0 when daysElapsed is 0 or negative", () => {
    expect(projectMonthEndCents(1000, 0, 31)).toBe(0)
    expect(projectMonthEndCents(1000, -3, 31)).toBe(0)
  })

  it("should cap daysElapsed to daysInMonth when it exceeds it", () => {
    expect(projectMonthEndCents(1000, 40, 30)).toBe(1000)
  })

  it("should return 0 when any input is NaN, Infinity or negative", () => {
    expect(projectMonthEndCents(Number.NaN, 5, 30)).toBe(0)
    expect(projectMonthEndCents(1000, Number.NaN, 30)).toBe(0)
    expect(projectMonthEndCents(1000, Number.POSITIVE_INFINITY, 30)).toBe(0)
    expect(projectMonthEndCents(Number.POSITIVE_INFINITY, 5, 30)).toBe(0)
    expect(projectMonthEndCents(-1000, 5, 30)).toBe(0)
    expect(projectMonthEndCents(1000, 5, Number.NaN)).toBe(0)
    expect(projectMonthEndCents(1000, 5, -30)).toBe(0)
  })
})

describe("buildRevenueGoal", () => {
  it("should return the full block in euros when a target is set", () => {
    const goal = buildRevenueGoal({
      now: new Date("2026-12-10T08:00:00.000Z"),
      collectedCents: 150000,
      targetEuros: 5000,
    })

    expect(goal).toEqual({
      target: 5000,
      collected: 1500,
      percent: 30,
      projected: 4650,
      daysElapsed: 10,
      daysInMonth: 31,
    })
  })

  it("should null percent and projected when the target is null", () => {
    const goal = buildRevenueGoal({
      now: new Date("2026-12-10T08:00:00.000Z"),
      collectedCents: 150000,
      targetEuros: null,
    })

    expect(goal).toEqual({
      target: null,
      collected: 1500,
      percent: null,
      projected: null,
      daysElapsed: 10,
      daysInMonth: 31,
    })
  })

  it("should treat a target of 0 as no goal", () => {
    const goal = buildRevenueGoal({
      now: new Date("2026-12-10T08:00:00.000Z"),
      collectedCents: 150000,
      targetEuros: 0,
    })

    expect(goal.target).toBeNull()
    expect(goal.percent).toBeNull()
    expect(goal.projected).toBeNull()
  })

  it("should exceed 100 percent when collected is above the target", () => {
    const goal = buildRevenueGoal({
      now: new Date("2028-02-29T12:00:00.000Z"),
      collectedCents: 123456,
      targetEuros: 1000,
    })

    expect(goal.percent).toBe(123.5)
    expect(goal.collected).toBe(1234.56)
    expect(goal.daysElapsed).toBe(29)
    expect(goal.daysInMonth).toBe(29)
    expect(goal.projected).toBe(1234.56)
  })

  it("should count the first day of the month as day 1 at UTC midnight", () => {
    const goal = buildRevenueGoal({
      now: new Date("2026-12-01T00:00:00.000Z"),
      collectedCents: 1000,
      targetEuros: 100,
    })

    expect(goal.daysElapsed).toBe(1)
    expect(goal.projected).toBe(310)
  })

  it("should round the projection to the cent", () => {
    const goal = buildRevenueGoal({
      now: new Date("2026-12-03T10:00:00.000Z"),
      collectedCents: 100,
      targetEuros: 100,
    })

    expect(goal.projected).toBe(10.33)
  })

  it("should give the same result under a non-UTC process timezone", () => {
    const scriptPath = path.join(__dirname, "revenue-goal.tz-fixture.ts")

    expect(runTzFixture(scriptPath, "Pacific/Auckland")).toEqual({
      target: 5000,
      collected: 1500,
      percent: 30,
      projected: 1500,
      daysElapsed: 30,
      daysInMonth: 30,
    })
  })
})
