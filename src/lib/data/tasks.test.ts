import { beforeEach, describe, expect, it, vi } from "vitest"

const queryRaw = vi.fn()
const findMany = vi.fn()

vi.mock("@/lib/db", () => ({
  prisma: {
    $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) =>
      queryRaw(strings, ...values),
    task: { findMany: (...args: unknown[]) => findMany(...args) },
  },
}))

const { getTaskCountsSummary } = await import("./tasks")

function aggregateRow(overrides: Record<string, number | bigint> = {}) {
  return {
    all: 137,
    pending: 80,
    done: 40,
    inProgress: 17,
    invoiced: 61,
    nonBillable: 9,
    unestimated: 52,
    ...overrides,
  }
}

function firstCall() {
  return queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]]
}

describe("getTaskCountsSummary", () => {
  beforeEach(() => {
    queryRaw.mockReset()
    findMany.mockReset()
    queryRaw.mockResolvedValue([aggregateRow()])
  })

  it("counts in the database instead of fetching rows, in a single round trip", async () => {
    await getTaskCountsSummary("user-1")

    const [strings] = firstCall()
    const sql = strings.join("?")
    expect(queryRaw).toHaveBeenCalledTimes(1)
    expect(findMany).not.toHaveBeenCalled()
    expect(sql).toContain("COUNT(*) FILTER")
    expect(sql).not.toContain("LIMIT")
    expect(sql).not.toContain("SELECT t.*")
  })

  it("reports true totals far beyond the 50-row page size", async () => {
    queryRaw.mockResolvedValue([
      aggregateRow({ all: 4_812, pending: 1_204, unestimated: 951 }),
    ])

    const summary = await getTaskCountsSummary("user-1")

    expect(summary.all).toBe(4_812)
    expect(summary.pending).toBe(1_204)
    expect(summary.unestimatedCount).toBe(951)
  })

  it("scopes every count to the owning user", async () => {
    await getTaskCountsSummary("user-1")

    const [strings, ...values] = firstCall()
    expect(strings.join("?")).toContain('t."userId" = ')
    expect(values[0]).toBe("user-1")
  })

  it("restricts the universe to the statuses visible on the Tasks page", async () => {
    await getTaskCountsSummary("user-1")

    const [strings] = firstCall()
    const sql = strings.join("?")
    expect(sql).toContain(
      "IN ('PENDING_INVOICE', 'DONE', 'IN_PROGRESS', 'BACKLOG')",
    )
    expect(sql).not.toContain("CANCELED")
  })

  it("passes null narrowing parameters when no filter is active", async () => {
    await getTaskCountsSummary("user-1")

    const [, ...values] = firstCall()
    expect(values).toEqual(["user-1", ...Array(8).fill(null)])
  })

  it("treats empty id arrays as no narrowing, never as an empty IN ()", async () => {
    await getTaskCountsSummary("user-1", {
      clientIds: [],
      projectIds: [],
      sources: [],
      labelIds: [],
    })

    const [strings, ...values] = firstCall()
    expect(values).toEqual(["user-1", ...Array(8).fill(null)])
    expect(strings.join("?")).not.toContain("IN ()")
  })

  it("should bind the source filter as one parameterized array when sources are given", async () => {
    await getTaskCountsSummary("user-1", { sources: ["REGIE", "MANUAL"] })

    const [strings, ...values] = firstCall()
    expect(values).toEqual([
      "user-1",
      null,
      null,
      null,
      null,
      ["REGIE", "MANUAL"],
      ["REGIE", "MANUAL"],
      null,
      null,
    ])
    expect(strings.join("?").replace(/\s+/g, " ")).toContain(
      `AND (?::text[] IS NULL OR t."source"::text = ANY(?::text[]))`,
    )
  })

  it("narrows to every selected client via one parameterized array", async () => {
    await getTaskCountsSummary("user-1", { clientIds: ["c1", "c2"] })

    const [strings, ...values] = firstCall()
    const sql = strings.join("?")
    expect(values).toEqual([
      "user-1",
      ["c1", "c2"],
      ["c1", "c2"],
      ...Array(6).fill(null),
    ])
    expect(sql).toContain('t."clientId" = ANY(')
    expect(sql).toContain("::text[]")
  })

  it("should bind the label filter as one parameterized array matched through task_labels when labelIds are given", async () => {
    await getTaskCountsSummary("user-1", { labelIds: ["l1", "l2"] })

    const [strings, ...values] = firstCall()
    expect(values).toEqual([
      "user-1",
      ...Array(6).fill(null),
      ["l1", "l2"],
      ["l1", "l2"],
    ])
    const sql = strings.join("?").replace(/\s+/g, " ")
    expect(sql).toContain("FROM task_labels tl")
    expect(sql).toContain(`tl."labelId" = ANY(?::text[])`)
  })

  it("combines client and project narrowing as AND", async () => {
    await getTaskCountsSummary("user-1", {
      clientIds: ["c1", "c2"],
      projectIds: ["p1"],
    })

    const [strings, ...values] = firstCall()
    const sql = strings.join("?").replace(/\s+/g, " ")
    expect(values).toEqual([
      "user-1",
      ["c1", "c2"],
      ["c1", "c2"],
      ["p1"],
      ["p1"],
      ...Array(4).fill(null),
    ])
    expect(sql).toContain(
      `AND (?::text[] IS NULL OR t."clientId" = ANY(?::text[])) AND (?::text[] IS NULL OR t."projectId" = ANY(?::text[]))`,
    )
  })

  it("keeps a single round trip under multi-select narrowing", async () => {
    await getTaskCountsSummary("user-1", {
      clientIds: ["c1", "c2"],
      projectIds: ["p1", "p2"],
    })

    const [strings] = firstCall()
    const sql = strings.join("?")
    expect(queryRaw).toHaveBeenCalledTimes(1)
    expect(findMany).not.toHaveBeenCalled()
    expect(sql).not.toContain("LIMIT")
  })

  it("computes the unestimated figure with the billable pending-uninvoiced gate", async () => {
    await getTaskCountsSummary("user-1")

    const [strings] = firstCall()
    const sql = strings.join("?").replace(/\s+/g, " ")
    expect(sql).toContain(
      `t."status" = 'PENDING_INVOICE' AND t."billable" = true AND t."invoiceId" IS NULL AND t."estimate" IS NULL`,
    )
  })

  it("counts every PENDING_INVOICE row for pending, not the pipeline gate", async () => {
    await getTaskCountsSummary("user-1")

    const [strings] = firstCall()
    const sql = strings.join("?")
    expect(sql).not.toContain("FREELANCE")
    expect(sql).not.toContain("archivedAt")
  })

  it("returns all-zero counts when the driver yields no row", async () => {
    queryRaw.mockResolvedValue([])

    const summary = await getTaskCountsSummary("user-1")

    expect(summary).toEqual({
      all: 0,
      pending: 0,
      done: 0,
      in_progress: 0,
      invoiced: 0,
      non_billable: 0,
      unestimatedCount: 0,
    })
  })
})
