import { describe, expect, it } from "vitest"
import { toCents } from "./money"

describe("toCents", () => {
  it("should return exact integer cents when the amount has two decimals", () => {
    expect(toCents(1234.86)).toBe(123486)
  })

  it("should absorb floating point drift when summing euros", () => {
    expect(toCents(0.1 + 0.2)).toBe(30)
  })

  it("should keep the sign for negative amounts", () => {
    expect(toCents(-12.5)).toBe(-1250)
  })

  it("should return 0 when the amount is NaN or infinite", () => {
    expect(toCents(Number.NaN)).toBe(0)
    expect(toCents(Number.POSITIVE_INFINITY)).toBe(0)
    expect(toCents(Number.NEGATIVE_INFINITY)).toBe(0)
  })

  it("should return a positive zero when the amount is 0, -0 or rounds to -0", () => {
    expect(Object.is(toCents(0), 0)).toBe(true)
    expect(Object.is(toCents(-0), 0)).toBe(true)
    expect(Object.is(toCents(-0.001), 0)).toBe(true)
  })
})
