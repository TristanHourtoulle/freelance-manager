import { beforeEach, describe, expect, it, vi } from "vitest"

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: { $queryRaw: vi.fn() },
}))

vi.mock("@/lib/db", () => ({ prisma: prismaMock }))

import { centsByMonthToTotals, getCollectedCentsByMonth } from "./revenue-goal"

const since = new Date(Date.UTC(2026, 0, 1))

describe("getCollectedCentsByMonth", () => {
  beforeEach(() => {
    prismaMock.$queryRaw.mockReset()
  })

  it("should convert bigint cents to numbers when the database returns bigint", async () => {
    const month = new Date(Date.UTC(2026, 11, 1))
    prismaMock.$queryRaw.mockResolvedValue([{ month, cents: BigInt(123456) }])

    const rows = await getCollectedCentsByMonth("user-1", since)

    expect(rows).toEqual([{ month, cents: 123456 }])
    expect(typeof rows[0]?.cents).toBe("number")
  })

  it("should return an empty array when there are no payments", async () => {
    prismaMock.$queryRaw.mockResolvedValue([])

    await expect(getCollectedCentsByMonth("user-1", since)).resolves.toEqual([])
  })
})

describe("centsByMonthToTotals", () => {
  it("should convert cents to euros per month when rows are given", () => {
    const m1 = new Date(Date.UTC(2026, 10, 1))
    const m2 = new Date(Date.UTC(2026, 11, 1))

    expect(
      centsByMonthToTotals([
        { month: m1, cents: 30 },
        { month: m2, cents: 123456 },
      ]),
    ).toEqual([
      { month: m1, total: 0.3 },
      { month: m2, total: 1234.56 },
    ])
  })

  it("should return an empty array when given no rows", () => {
    expect(centsByMonthToTotals([])).toEqual([])
  })
})
