import { describe, expect, it } from "vitest"
import { BILLED_HOURS_PER_DAY } from "@/lib/billing-math"
import {
  loggedHoursToDays,
  resolveEffectiveBilling,
  taskBillingTerms,
} from "@/domain/billing/effective"

const DAILY_CLIENT = {
  billingMode: "DAILY" as const,
  rate: 500,
  fixedPrice: null,
}

describe("resolveEffectiveBilling", () => {
  it("should return the client's terms when the project has no override", () => {
    expect(resolveEffectiveBilling(DAILY_CLIENT, null)).toEqual({
      billingMode: "DAILY",
      rate: 500,
      fixedPrice: null,
      billable: true,
      overridden: false,
      misconfigured: false,
    })
  })

  it("should return the client's terms when every project field is null", () => {
    const result = resolveEffectiveBilling(DAILY_CLIENT, {
      billingMode: null,
      rate: null,
      fixedPrice: null,
    })
    expect(result.billingMode).toBe("DAILY")
    expect(result.rate).toBe(500)
    expect(result.overridden).toBe(false)
  })

  it("should override only the rate when the project sets a rate", () => {
    const result = resolveEffectiveBilling(DAILY_CLIENT, {
      billingMode: null,
      rate: 650,
      fixedPrice: null,
    })
    expect(result).toMatchObject({
      billingMode: "DAILY",
      rate: 650,
      overridden: true,
    })
  })

  it("should ignore a mode override that comes without a rate instead of billing 0", () => {
    const result = resolveEffectiveBilling(DAILY_CLIENT, {
      billingMode: "HOURLY",
      rate: null,
      fixedPrice: null,
    })
    expect(result).toMatchObject({
      billingMode: "DAILY",
      rate: 500,
      misconfigured: true,
    })
  })

  it("should use the project's mode and rate together", () => {
    const result = resolveEffectiveBilling(DAILY_CLIENT, {
      billingMode: "HOURLY",
      rate: 80,
      fixedPrice: null,
    })
    expect(result).toMatchObject({ billingMode: "HOURLY", rate: 80 })
  })

  it("should take the project's fixed price for a FIXED project", () => {
    const result = resolveEffectiveBilling(
      { billingMode: "FIXED", rate: 0, fixedPrice: 3000 },
      { billingMode: null, rate: null, fixedPrice: 4500 },
    )
    expect(result).toMatchObject({ billingMode: "FIXED", fixedPrice: 4500 })
  })

  it("should inherit the client's fixed price while the mode is unchanged", () => {
    const result = resolveEffectiveBilling(
      { billingMode: "FIXED", rate: 0, fixedPrice: 3000 },
      { billingMode: "FIXED", rate: null, fixedPrice: null },
    )
    expect(result.fixedPrice).toBe(3000)
  })

  it("should drop the client's fixed price when the project changes the mode", () => {
    const result = resolveEffectiveBilling(
      { billingMode: "FIXED", rate: 0, fixedPrice: 3000 },
      { billingMode: "DAILY", rate: 400, fixedPrice: null },
    )
    expect(result).toMatchObject({
      billingMode: "DAILY",
      rate: 400,
      fixedPrice: null,
    })
  })

  it("should carry the project's billable flag", () => {
    const result = resolveEffectiveBilling(DAILY_CLIENT, {
      billingMode: null,
      rate: null,
      fixedPrice: null,
      billable: false,
    })
    expect(result.billable).toBe(false)
  })

  it("should treat a rate of 0 as an explicit override", () => {
    const result = resolveEffectiveBilling(DAILY_CLIENT, {
      billingMode: null,
      rate: 0,
      fixedPrice: null,
    })
    expect(result.rate).toBe(0)
    expect(result.overridden).toBe(true)
  })
})

describe("loggedHoursToDays", () => {
  it("should make eight one-hour entries exactly one day", () => {
    const total = Array.from({ length: 8 }, () => 1).reduce((a, b) => a + b, 0)
    expect(
      loggedHoursToDays(total, { billingMode: "HOURLY", hoursPerDay: null }),
    ).toBe(1)
  })

  it("should keep one hour exact so HOURLY bills exactly one hour", () => {
    const days = loggedHoursToDays(1, {
      billingMode: "HOURLY",
      hoursPerDay: null,
    })
    expect(days).toBe(0.125)
    expect(days * BILLED_HOURS_PER_DAY).toBe(1)
  })

  it("should ignore the project's hours per day for HOURLY billing", () => {
    const days = loggedHoursToDays(7, { billingMode: "HOURLY", hoursPerDay: 7 })
    expect(days * BILLED_HOURS_PER_DAY).toBe(7)
  })

  it("should use the project's hours per day for DAILY billing", () => {
    expect(loggedHoursToDays(7, { billingMode: "DAILY", hoursPerDay: 7 })).toBe(
      1,
    )
    expect(
      loggedHoursToDays(3.5, { billingMode: "DAILY", hoursPerDay: 7 }),
    ).toBe(0.5)
  })

  it("should default DAILY to the billed hours per day", () => {
    expect(
      loggedHoursToDays(4, { billingMode: "DAILY", hoursPerDay: null }),
    ).toBe(0.5)
  })

  it("should round to the column precision of five decimals", () => {
    expect(loggedHoursToDays(1, { billingMode: "DAILY", hoursPerDay: 7 })).toBe(
      0.14286,
    )
    expect(
      loggedHoursToDays(0.01, { billingMode: "HOURLY", hoursPerDay: null }),
    ).toBe(0.00125)
  })
})

describe("taskBillingTerms", () => {
  it("should read Decimal-like client and project columns", () => {
    const decimal = (v: string) => ({ toString: () => v })
    expect(
      taskBillingTerms({
        client: { billingMode: "DAILY", rate: decimal("500") },
        project: { billingMode: null, rate: decimal("620.50") },
      }),
    ).toEqual({ billingMode: "DAILY", rate: 620.5 })
  })

  it("should use the client's terms when the task has no project override", () => {
    expect(
      taskBillingTerms({
        client: { billingMode: "HOURLY", rate: 90 },
        project: { billingMode: null, rate: null },
      }),
    ).toEqual({ billingMode: "HOURLY", rate: 90 })
    expect(
      taskBillingTerms({ client: { billingMode: "HOURLY", rate: 90 } }),
    ).toEqual({ billingMode: "HOURLY", rate: 90 })
  })
})
