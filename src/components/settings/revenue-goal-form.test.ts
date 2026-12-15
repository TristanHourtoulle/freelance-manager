import { describe, expect, it } from "vitest"
import { goalToInput, parseRevenueGoalInput } from "./revenue-goal-form"

describe("parseRevenueGoalInput", () => {
  it("should return an empty goal when the input is empty", () => {
    expect(parseRevenueGoalInput("")).toEqual({ ok: true, value: null })
  })

  it("should return an empty goal when the input is only whitespace", () => {
    expect(parseRevenueGoalInput("  ")).toEqual({ ok: true, value: null })
  })

  it("should parse an integer amount", () => {
    expect(parseRevenueGoalInput("1500")).toEqual({ ok: true, value: 1500 })
  })

  it("should accept spaces as thousands separators and a decimal comma", () => {
    expect(parseRevenueGoalInput("1 500,50")).toEqual({
      ok: true,
      value: 1500.5,
    })
  })

  it("should accept a decimal point", () => {
    expect(parseRevenueGoalInput("1500.5")).toEqual({ ok: true, value: 1500.5 })
  })

  it("should reject more than two decimals", () => {
    expect(parseRevenueGoalInput("1500.555").ok).toBe(false)
  })

  it("should reject zero", () => {
    expect(parseRevenueGoalInput("0").ok).toBe(false)
    expect(parseRevenueGoalInput("0,00").ok).toBe(false)
  })

  it("should reject negative amounts", () => {
    expect(parseRevenueGoalInput("-5").ok).toBe(false)
  })

  it("should reject non numeric text", () => {
    expect(parseRevenueGoalInput("abc").ok).toBe(false)
    expect(parseRevenueGoalInput("1,2,3").ok).toBe(false)
    expect(parseRevenueGoalInput("Infinity").ok).toBe(false)
    expect(parseRevenueGoalInput("NaN").ok).toBe(false)
  })

  it("should reject exponent notation", () => {
    expect(parseRevenueGoalInput("1e9").ok).toBe(false)
  })

  it("should accept the maximum and reject anything above", () => {
    expect(parseRevenueGoalInput("10000000")).toEqual({
      ok: true,
      value: 10_000_000,
    })
    expect(parseRevenueGoalInput("10000000,01").ok).toBe(false)
  })

  it("should stay exact at the cent", () => {
    expect(parseRevenueGoalInput("0,01")).toEqual({ ok: true, value: 0.01 })
    expect(parseRevenueGoalInput("1234567,89")).toEqual({
      ok: true,
      value: 1234567.89,
    })
  })

  it("should provide a French message on error", () => {
    const result = parseRevenueGoalInput("abc")
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message.length).toBeGreaterThan(0)
  })
})

describe("goalToInput", () => {
  it("should render null as an empty string", () => {
    expect(goalToInput(null)).toBe("")
  })

  it("should render a number without trailing noise", () => {
    expect(goalToInput(1500)).toBe("1500")
    expect(goalToInput(1500.5)).toBe("1500.5")
  })
})
