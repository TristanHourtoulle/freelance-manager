import { describe, expect, it } from "vitest"
import { reachedGoal } from "./goal-progress"

describe("reachedGoal", () => {
  it("should be true when float drift makes paid equal the goal in cents", () => {
    expect(reachedGoal(0.1 + 0.2, 0.3)).toBe(true)
  })

  it("should be false when paid is one cent below the goal", () => {
    expect(reachedGoal(4999.99, 5000)).toBe(false)
  })

  it("should be false when there is no goal", () => {
    expect(reachedGoal(9999, null)).toBe(false)
  })

  it("should be false when the goal is 0, negative or not finite", () => {
    expect(reachedGoal(0, 0)).toBe(false)
    expect(reachedGoal(100, -5)).toBe(false)
    expect(reachedGoal(100, Number.NaN)).toBe(false)
  })

  it("should be false when paid is 0, -0, negative or not finite", () => {
    expect(reachedGoal(0, 5000)).toBe(false)
    expect(reachedGoal(-0, 5000)).toBe(false)
    expect(reachedGoal(-10, 5000)).toBe(false)
    expect(reachedGoal(Number.NaN, 5000)).toBe(false)
    expect(reachedGoal(Number.POSITIVE_INFINITY, 5000)).toBe(false)
  })
})
