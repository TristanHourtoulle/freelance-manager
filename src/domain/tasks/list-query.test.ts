import { describe, expect, it } from "vitest"
import {
  DEFAULT_TASK_LIST_STATUSES,
  buildTaskListOrderBy,
  buildTaskListWhere,
  taskInvoicedQuerySchema,
  taskListSortQuerySchema,
  taskSourceListParamSchema,
  taskStatusListParamSchema,
} from "./list-query"

describe("taskSourceListParamSchema", () => {
  it("should decode a comma-separated list when values are valid", () => {
    expect(taskSourceListParamSchema.parse("LINEAR,REGIE")).toEqual([
      "LINEAR",
      "REGIE",
    ])
  })

  it("should decode a single value as a one-element list", () => {
    expect(taskSourceListParamSchema.parse("MANUAL")).toEqual(["MANUAL"])
  })

  it("should decode an empty string to an empty list when no narrowing is wanted", () => {
    expect(taskSourceListParamSchema.parse("")).toEqual([])
    expect(taskSourceListParamSchema.parse(" , ,")).toEqual([])
  })

  it("should dedupe repeated values while keeping first-seen order", () => {
    expect(
      taskSourceListParamSchema.parse("REGIE,LINEAR,REGIE,MANUAL,LINEAR"),
    ).toEqual(["REGIE", "LINEAR", "MANUAL"])
  })

  it("should reject an unknown value", () => {
    expect(() => taskSourceListParamSchema.parse("LINEAR,GITHUB")).toThrow()
  })

  it("should reject lowercase values", () => {
    expect(() => taskSourceListParamSchema.parse("linear")).toThrow()
  })

  it("should reject more than three entries when a fourth is not a valid source", () => {
    expect(() =>
      taskSourceListParamSchema.parse("LINEAR,REGIE,MANUAL,OTHER"),
    ).toThrow()
  })
})

describe("taskStatusListParamSchema", () => {
  it("should keep a single status working", () => {
    expect(taskStatusListParamSchema.parse("DONE")).toEqual(["DONE"])
  })

  it("should decode a list and dedupe it", () => {
    expect(
      taskStatusListParamSchema.parse("DONE,PENDING_INVOICE,DONE"),
    ).toEqual(["DONE", "PENDING_INVOICE"])
  })

  it("should decode an empty string to an empty list", () => {
    expect(taskStatusListParamSchema.parse("")).toEqual([])
  })

  it("should accept CANCELED explicitly", () => {
    expect(taskStatusListParamSchema.parse("CANCELED")).toEqual(["CANCELED"])
  })

  it("should reject an invalid status", () => {
    expect(() => taskStatusListParamSchema.parse("DONE,NOPE")).toThrow()
  })
})

describe("taskInvoicedQuerySchema", () => {
  it("should map 'true' and 'false' to booleans", () => {
    expect(taskInvoicedQuerySchema.parse("true")).toBe(true)
    expect(taskInvoicedQuerySchema.parse("false")).toBe(false)
  })

  it.each(["", "yes", "1", "TRUE"])("should reject %j", (value) => {
    expect(() => taskInvoicedQuerySchema.parse(value)).toThrow()
  })
})

describe("taskListSortQuerySchema", () => {
  it("should accept no sort at all", () => {
    expect(taskListSortQuerySchema.parse({})).toEqual({})
  })

  it("should default the order to desc when only sort is given", () => {
    expect(taskListSortQuerySchema.parse({ sort: "estimate" })).toEqual({
      sort: "estimate",
      order: "desc",
    })
  })

  it("should keep an explicit order", () => {
    expect(
      taskListSortQuerySchema.parse({ sort: "createdAt", order: "asc" }),
    ).toEqual({ sort: "createdAt", order: "asc" })
  })

  it("should ignore order when sort is absent", () => {
    expect(taskListSortQuerySchema.parse({ order: "asc" })).toEqual({})
  })

  it("should reject an unknown sort field", () => {
    expect(() => taskListSortQuerySchema.parse({ sort: "title" })).toThrow()
  })

  it("should reject an unknown order even without sort", () => {
    expect(() => taskListSortQuerySchema.parse({ order: "up" })).toThrow()
  })
})

describe("buildTaskListWhere", () => {
  it("should only scope to the user and the default statuses when no filter is given", () => {
    expect(buildTaskListWhere({ userId: "u1" })).toEqual({
      userId: "u1",
      status: { in: [...DEFAULT_TASK_LIST_STATUSES] },
    })
  })

  it("should treat empty lists as no narrowing", () => {
    const where = buildTaskListWhere({
      userId: "u1",
      clientIds: [],
      projectIds: [],
      sources: [],
      statuses: [],
    })

    expect(where).toEqual({
      userId: "u1",
      status: { in: [...DEFAULT_TASK_LIST_STATUSES] },
    })
  })

  it("should match tasks carrying at least one label when labelIds are given", () => {
    const where = buildTaskListWhere({ userId: "u1", labelIds: ["l1", "l2"] })

    expect(where.labels).toEqual({
      some: { labelId: { in: ["l1", "l2"] } },
    })
  })

  it("should not filter on labels when labelIds is empty or absent", () => {
    expect(buildTaskListWhere({ userId: "u1", labelIds: [] })).not.toHaveProperty(
      "labels",
    )
    expect(buildTaskListWhere({ userId: "u1" })).not.toHaveProperty("labels")
  })

  it("should AND the label filter with the other filters", () => {
    const where = buildTaskListWhere({
      userId: "u1",
      clientIds: ["c1"],
      statuses: ["DONE"],
      labelIds: ["l1"],
    })

    expect(where).toMatchObject({
      clientId: { in: ["c1"] },
      status: { in: ["DONE"] },
      labels: { some: { labelId: { in: ["l1"] } } },
    })
  })

  it("should AND every filter together", () => {
    const where = buildTaskListWhere({
      userId: "u1",
      clientIds: ["c1"],
      projectIds: ["p1", "p2"],
      sources: ["REGIE", "MANUAL"],
      statuses: ["DONE", "CANCELED"],
      billable: false,
      invoiced: true,
    })

    expect(where).toEqual({
      userId: "u1",
      clientId: { in: ["c1"] },
      projectId: { in: ["p1", "p2"] },
      source: { in: ["REGIE", "MANUAL"] },
      status: { in: ["DONE", "CANCELED"] },
      billable: false,
      invoiceId: { not: null },
    })
  })

  it("should filter non-invoiced tasks on a null invoiceId", () => {
    expect(buildTaskListWhere({ userId: "u1", invoiced: false }).invoiceId).toBe(
      null,
    )
  })

  it("should add a case-insensitive search on identifier and title", () => {
    const where = buildTaskListWhere({ userId: "u1", q: "fix" })

    expect(where.OR).toEqual([
      { linearIdentifier: { contains: "fix", mode: "insensitive" } },
      { title: { contains: "fix", mode: "insensitive" } },
    ])
  })
})

describe("buildTaskListOrderBy", () => {
  it("should keep the legacy ordering when no sort is given", () => {
    expect(buildTaskListOrderBy({})).toEqual([
      { projectId: "asc" },
      { linearIdentifier: "asc" },
      { id: "asc" },
    ])
  })

  it("should keep the legacy ordering when only an order is given", () => {
    expect(buildTaskListOrderBy({ order: "asc" })).toEqual([
      { projectId: "asc" },
      { linearIdentifier: "asc" },
      { id: "asc" },
    ])
  })

  it("should sort estimate ascending with nulls last and id as tiebreaker", () => {
    expect(buildTaskListOrderBy({ sort: "estimate", order: "asc" })).toEqual([
      { estimate: { sort: "asc", nulls: "last" } },
      { id: "asc" },
    ])
  })

  it("should sort estimate descending with nulls last too", () => {
    expect(buildTaskListOrderBy({ sort: "estimate", order: "desc" })).toEqual([
      { estimate: { sort: "desc", nulls: "last" } },
      { id: "asc" },
    ])
  })

  it("should default to descending when sort is given without order", () => {
    expect(buildTaskListOrderBy({ sort: "createdAt" })).toEqual([
      { createdAt: "desc" },
      { id: "asc" },
    ])
  })

  it("should sort createdAt ascending", () => {
    expect(buildTaskListOrderBy({ sort: "createdAt", order: "asc" })).toEqual([
      { createdAt: "asc" },
      { id: "asc" },
    ])
  })
})
