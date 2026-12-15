import { describe, expect, it } from "vitest"
import {
  formatGoalPercent,
  goalBarWidth,
  goalGapCents,
  isGoalReached,
  toCents,
} from "./revenue-goal-view"

describe("toCents", () => {
  it("should round to integer cents when the amount has float noise", () => {
    expect(toCents(1234.86)).toBe(123486)
    expect(toCents(0.1 + 0.2)).toBe(30)
  })

  it("should return 0 when the amount is not finite", () => {
    expect(toCents(Number.NaN)).toBe(0)
    expect(toCents(Number.POSITIVE_INFINITY)).toBe(0)
  })

  it("should return 0 when the amount is -0", () => {
    expect(Object.is(toCents(-0), 0)).toBe(true)
  })
})

describe("goalGapCents", () => {
  it("should be positive when the projection is under the target", () => {
    expect(goalGapCents(5000, 4000.5)).toBe(99950)
  })

  it("should be exact on float-prone amounts", () => {
    expect(goalGapCents(1000.3, 1000.1)).toBe(20)
  })

  it("should be zero when the projection equals the target", () => {
    expect(goalGapCents(3000, 3000)).toBe(0)
  })

  it("should be negative when the projection is above the target", () => {
    expect(goalGapCents(3000, 3500)).toBe(-50000)
  })
})

describe("goalBarWidth", () => {
  it("should return the percent when under 100", () => {
    expect(goalBarWidth(62.5)).toBe(62.5)
  })

  it("should cap at 100 when over the goal", () => {
    expect(goalBarWidth(120)).toBe(100)
  })

  it("should return 0 when null, negative or not finite", () => {
    expect(goalBarWidth(null)).toBe(0)
    expect(goalBarWidth(-5)).toBe(0)
    expect(goalBarWidth(Number.NaN)).toBe(0)
  })
})

describe("formatGoalPercent", () => {
  it("should use a decimal comma and a space before the sign", () => {
    expect(formatGoalPercent(62.5)).toBe("62,5 %")
  })

  it("should drop the decimals when the value is whole", () => {
    expect(formatGoalPercent(120)).toBe("120 %")
    expect(formatGoalPercent(0)).toBe("0 %")
  })

  it("should return a dash when null or not finite", () => {
    expect(formatGoalPercent(null)).toBe("—")
    expect(formatGoalPercent(Number.NaN)).toBe("—")
  })
})

describe("isGoalReached", () => {
  it("should be true when the percent is above 100", () => {
    expect(isGoalReached(100.1)).toBe(true)
  })

  it("should be false at or below 100 and when null", () => {
    expect(isGoalReached(100)).toBe(false)
    expect(isGoalReached(null)).toBe(false)
  })
})
