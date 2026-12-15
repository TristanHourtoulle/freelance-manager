import { describe, expect, it } from "vitest"
import { goalPercent, reachedGoal } from "./goal-progress"

describe("goalPercent", () => {
  it("should return null when there is no goal", () => {
    expect(goalPercent(1000, null)).toBeNull()
  })

  it("should return null when the goal is zero, negative or not finite", () => {
    expect(goalPercent(1000, 0)).toBeNull()
    expect(goalPercent(1000, -5)).toBeNull()
    expect(goalPercent(1000, Number.NaN)).toBeNull()
    expect(goalPercent(1000, Number.POSITIVE_INFINITY)).toBeNull()
  })

  it("should return 0 when the paid amount is zero, negative or not finite", () => {
    expect(goalPercent(0, 5000)).toBe(0)
    expect(goalPercent(-0, 5000)).toBe(0)
    expect(goalPercent(-10, 5000)).toBe(0)
    expect(goalPercent(Number.NaN, 5000)).toBe(0)
    expect(goalPercent(Number.POSITIVE_INFINITY, 5000)).toBe(0)
  })

  it("should not cap the percentage above 100", () => {
    expect(goalPercent(7500, 5000)).toBe(150)
  })

  it("should round to one decimal using integer cents", () => {
    // 1234.86 / 5000 = 24.6972 %
    expect(goalPercent(1234.86, 5000)).toBe(24.7)
    // floating drift: 0.1 + 0.2 must behave as 0.30 euros
    expect(goalPercent(0.1 + 0.2, 1)).toBe(30)
  })
})

describe("reachedGoal", () => {
  it("should be true when paid equals the goal to the cent", () => {
    expect(reachedGoal(0.1 + 0.2, 0.3)).toBe(true)
  })

  it("should be false when one cent below the goal", () => {
    expect(reachedGoal(4999.99, 5000)).toBe(false)
  })

  it("should be false when there is no goal", () => {
    expect(reachedGoal(9999, null)).toBe(false)
  })

  it("should be false when the paid amount is zero", () => {
    expect(reachedGoal(0, 5000)).toBe(false)
  })
})
