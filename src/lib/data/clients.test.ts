import { beforeEach, describe, expect, it, vi } from "vitest"

const queryRaw = vi.fn()

vi.mock("@/lib/db", () => ({
  prisma: {
    $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) =>
      queryRaw(strings, ...values),
  },
}))

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}))

const { getClientsBillableSummary, getClientsRecencySummary } =
  await import("./clients")

describe("getClientsBillableSummary", () => {
  beforeEach(() => {
    queryRaw.mockReset()
  })

  it("scopes the aggregate to the canonical pipeline gate", async () => {
    queryRaw.mockResolvedValue([])

    await getClientsBillableSummary("user-1")

    const [strings, ...values] = queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ]
    const sql = strings.join("?")
    expect(sql).toContain("PENDING_INVOICE")
    expect(sql).toContain('t."invoiceId" IS NULL')
    expect(sql).toContain('t."billable" = true')
    expect(sql).toContain('c."archivedAt" IS NULL')
    expect(sql).toContain("c.\"category\" = 'FREELANCE'")
    expect(sql).toContain('GROUP BY t."clientId"')
    expect(values).toEqual(["user-1"])
  })

  it("sums only non-null estimates and counts unestimated tasks apart", async () => {
    queryRaw.mockResolvedValue([])

    await getClientsBillableSummary("user-1")

    const [strings] = queryRaw.mock.calls[0] as [TemplateStringsArray]
    const sql = strings.join("?")
    expect(sql).toContain('COALESCE(SUM(t."estimate"), 0)')
    expect(sql).not.toContain('COALESCE(t."estimate", 1)')
    expect(sql).toContain('COUNT(*) FILTER (WHERE t."estimate" IS NULL)')
  })

  it("issues a single grouped query, never one per client", async () => {
    queryRaw.mockResolvedValue([
      {
        clientId: "a",
        billingMode: "DAILY",
        rate: 500,
        taskCount: 2,
        estimateDays: 4,
        unestimatedCount: 0,
      },
      {
        clientId: "b",
        billingMode: "HOURLY",
        rate: 80,
        taskCount: 1,
        estimateDays: 1,
        unestimatedCount: 0,
      },
    ])

    const summary = await getClientsBillableSummary("user-1")

    expect(queryRaw).toHaveBeenCalledTimes(1)
    expect(summary.byClient["a"]).toEqual({
      count: 2,
      value: 2000,
      unestimatedCount: 0,
    })
    expect(summary.byClient["b"]).toEqual({
      count: 1,
      value: 640,
      unestimatedCount: 0,
    })
    expect(summary.totalCount).toBe(3)
    expect(summary.totalValue).toBe(2640)
  })

  it("surfaces per-client and global unestimated counts", async () => {
    queryRaw.mockResolvedValue([
      {
        clientId: "a",
        billingMode: "DAILY",
        rate: 500,
        taskCount: 3,
        estimateDays: 2,
        unestimatedCount: 1,
      },
      {
        clientId: "b",
        billingMode: "DAILY",
        rate: 400,
        taskCount: 2,
        estimateDays: 0,
        unestimatedCount: 2,
      },
    ])

    const summary = await getClientsBillableSummary("user-1")

    expect(summary.byClient["a"]?.unestimatedCount).toBe(1)
    expect(summary.byClient["b"]).toEqual({
      count: 2,
      value: 0,
      unestimatedCount: 2,
    })
    expect(summary.unestimatedCount).toBe(3)
    expect(summary.totalValue).toBe(1000)
  })

  it("aggregates more than one page worth of tasks", async () => {
    queryRaw.mockResolvedValue(
      Array.from({ length: 60 }, (_, i) => ({
        clientId: `client-${i}`,
        billingMode: "DAILY" as const,
        rate: 500,
        taskCount: 2,
        estimateDays: 2,
        unestimatedCount: 0,
      })),
    )

    const summary = await getClientsBillableSummary("user-1")

    expect(summary.totalCount).toBe(120)
    expect(summary.totalValue).toBe(60_000)
    expect(summary.byClient["client-57"]).toEqual({
      count: 2,
      value: 1000,
      unestimatedCount: 0,
    })
  })

  it("normalizes decimal-like values coming back from the driver", async () => {
    queryRaw.mockResolvedValue([
      {
        clientId: "a",
        billingMode: "DAILY",
        rate: "500" as unknown as number,
        taskCount: "3" as unknown as number,
        estimateDays: "2" as unknown as number,
        unestimatedCount: "1" as unknown as number,
      },
    ])

    const summary = await getClientsBillableSummary("user-1")

    expect(summary.byClient["a"]).toEqual({
      count: 3,
      value: 1000,
      unestimatedCount: 1,
    })
  })
  it("values a project's tasks with the project's rate override", async () => {
    queryRaw.mockResolvedValue([
      {
        clientId: "a",
        billingMode: "DAILY",
        rate: 500,
        projectBillingMode: null,
        projectRate: null,
        taskCount: 1,
        estimateDays: 2,
        unestimatedCount: 0,
      },
      {
        clientId: "a",
        billingMode: "DAILY",
        rate: 500,
        projectBillingMode: null,
        projectRate: "650" as unknown as number,
        taskCount: 1,
        estimateDays: 1,
        unestimatedCount: 0,
      },
    ])

    const summary = await getClientsBillableSummary("user-1")

    expect(summary.byClient["a"]).toEqual({
      count: 2,
      value: 1650,
      unestimatedCount: 0,
    })
  })
})

describe("getClientsBillableSummary — client stage", () => {
  beforeEach(() => {
    queryRaw.mockReset()
  })

  it("does not filter on the client stage, so a LEAD's pending tasks still count", async () => {
    queryRaw.mockResolvedValue([
      {
        clientId: "lead-1",
        billingMode: "DAILY",
        rate: 500,
        taskCount: 2,
        estimateDays: 3,
        unestimatedCount: 0,
      },
    ])

    const summary = await getClientsBillableSummary("user-1")

    const [strings] = queryRaw.mock.calls[0] as [TemplateStringsArray]
    expect(strings.join("?")).not.toContain("stage")
    expect(summary.byClient["lead-1"]).toEqual({
      count: 2,
      value: 1500,
      unestimatedCount: 0,
    })
  })
})

describe("serializeClient", () => {
  it("emits the client stage on the wire row", async () => {
    const { serializeClient } = await import("@/domain/clients/serialize")

    const row = serializeClient({
      id: "c1",
      firstName: "Lea",
      lastName: "Prospect",
      company: null,
      email: null,
      phone: null,
      website: null,
      address: null,
      notes: null,
      billingMode: "DAILY",
      rate: 500 as unknown as never,
      fixedPrice: null,
      deposit: null,
      paymentTerms: null,
      category: "FREELANCE",
      stage: "LEAD",
      color: null,
      starred: false,
      archivedAt: null,
      createdAt: new Date("2026-07-01T00:00:00.000Z"),
    })

    expect(row.stage).toBe("LEAD")
  })
})

describe("getClientsRecencySummary", () => {
  beforeEach(() => {
    queryRaw.mockReset()
  })

  it("unions the three time sources in a single grouped query", async () => {
    queryRaw.mockResolvedValue([])

    await getClientsRecencySummary("user-1")

    const [strings, ...values] = queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ]
    const sql = strings.join("?")
    expect(queryRaw).toHaveBeenCalledTimes(1)
    expect(sql).toContain("activity_log")
    expect(sql).toContain("meetings")
    expect(sql).toContain("tasks")
    expect(sql).toContain('GROUP BY s."clientId"')
    expect(values).toEqual(["user-1", "user-1", "user-1"])
  })

  it("folds the grouped rows into the per-client silence summary", async () => {
    const now = Date.now()
    const day = 86_400_000
    queryRaw.mockResolvedValue([
      { clientId: "a", lastContactAt: new Date(now - 2 * day) },
      { clientId: "b", lastContactAt: new Date(now - 90 * day) },
    ])

    const summary = await getClientsRecencySummary("user-1")

    expect(queryRaw).toHaveBeenCalledTimes(1)
    expect(summary.byClient["a"]?.isSilent).toBe(false)
    expect(summary.byClient["a"]?.silentDays).toBe(2)
    expect(summary.byClient["b"]?.isSilent).toBe(true)
    expect(summary.byClient["b"]?.silentDays).toBe(90)
  })

  it("returns no entries when no client has ever been contacted", async () => {
    queryRaw.mockResolvedValue([])

    expect(await getClientsRecencySummary("user-1")).toEqual({ byClient: {} })
  })
})
