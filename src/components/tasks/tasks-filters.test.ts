import { describe, expect, it } from "vitest"
import {
  DEFAULT_TASK_STATUS_CHIP,
  hasActiveTaskFilters,
  parseTasksFilters,
  TASK_SOURCE_CHIP_OPTIONS,
  serializeTasksFilters,
  sourceToChipValue,
  statusChipToApi,
  type TasksUrlFilters,
} from "./tasks-filters"

describe("sourceToChipValue", () => {
  it("should return all when no source is selected", () => {
    expect(sourceToChipValue([])).toBe("all")
  })

  it.each(["LINEAR", "REGIE", "MANUAL"] as const)(
    "should return %s when it is the only selected source",
    (source) => {
      expect(sourceToChipValue([source])).toBe(source)
    },
  )

  it("should return multiple when several sources are selected", () => {
    expect(sourceToChipValue(["LINEAR", "REGIE"])).toBe("multiple")
  })

  it("should only ever return an existing segment id or multiple", () => {
    const ids: string[] = TASK_SOURCE_CHIP_OPTIONS.map((o) => o.id)
    for (const sources of [[], ["LINEAR"], ["REGIE"], ["MANUAL"]] as const) {
      expect(ids).toContain(sourceToChipValue(sources))
    }
  })
})

function parse(qs: string): TasksUrlFilters {
  return parseTasksFilters(new URLSearchParams(qs))
}

describe("parseTasksFilters", () => {
  it("should return defaults when the query string is empty", () => {
    expect(parse("")).toEqual({
      status: DEFAULT_TASK_STATUS_CHIP,
      sources: [],
      sort: null,
      order: "desc",
    })
  })

  it("should read every supported param", () => {
    expect(parse("status=done&source=REGIE,LINEAR&sort=estimate&order=asc")).toEqual(
      { status: "done", sources: ["LINEAR", "REGIE"], sort: "estimate", order: "asc" },
    )
  })

  it("should fall back to the default chip when status is empty or unknown", () => {
    expect(parse("status=").status).toBe("pending")
    expect(parse("status=nope").status).toBe("pending")
  })

  it("should drop unknown sources and dedupe the rest in a stable order", () => {
    expect(parse("source=MANUAL,foo,MANUAL,,LINEAR").sources).toEqual([
      "LINEAR",
      "MANUAL",
    ])
    expect(parse("source=").sources).toEqual([])
  })

  it("should ignore an unknown sort and the order that goes with it", () => {
    expect(parse("sort=foo&order=asc")).toMatchObject({
      sort: null,
      order: "desc",
    })
  })

  it("should ignore an invalid order and keep the sort", () => {
    expect(parse("sort=createdAt&order=sideways")).toMatchObject({
      sort: "createdAt",
      order: "desc",
    })
  })

  it("should not throw on an order given without a sort", () => {
    expect(parse("order=asc")).toMatchObject({ sort: null })
  })
})

describe("serializeTasksFilters", () => {
  it("should omit every default so the default URL stays clean", () => {
    expect(serializeTasksFilters(parse("")).toString()).toBe("")
  })

  it("should omit order when no sort is set", () => {
    const params = serializeTasksFilters({
      status: "pending",
      sources: [],
      sort: null,
      order: "asc",
    })
    expect(params.toString()).toBe("")
  })

  it("should omit the default order for a given sort", () => {
    const params = serializeTasksFilters({
      status: "pending",
      sources: [],
      sort: "estimate",
      order: "desc",
    })
    expect(params.toString()).toBe("sort=estimate")
  })

  it("should write non-default values", () => {
    const params = serializeTasksFilters({
      status: "all",
      sources: ["LINEAR", "MANUAL"],
      sort: "createdAt",
      order: "asc",
    })
    expect(params.get("status")).toBe("all")
    expect(params.get("source")).toBe("LINEAR,MANUAL")
    expect(params.get("sort")).toBe("createdAt")
    expect(params.get("order")).toBe("asc")
  })

  it("should round-trip through parse", () => {
    const filters: TasksUrlFilters = {
      status: "invoiced",
      sources: ["REGIE"],
      sort: "estimate",
      order: "asc",
    }
    expect(parse(serializeTasksFilters(filters).toString())).toEqual(filters)
  })

  it("should normalise duplicated sources when serializing", () => {
    const params = serializeTasksFilters({
      status: "pending",
      sources: ["MANUAL", "LINEAR", "MANUAL"],
      sort: null,
      order: "desc",
    })
    expect(params.get("source")).toBe("LINEAR,MANUAL")
  })
})

describe("statusChipToApi", () => {
  it("should map pending to PENDING_INVOICE", () => {
    expect(statusChipToApi("pending")).toEqual({ status: ["PENDING_INVOICE"] })
  })

  it("should map done to DONE", () => {
    expect(statusChipToApi("done")).toEqual({ status: ["DONE"] })
  })

  it("should map in_progress to IN_PROGRESS", () => {
    expect(statusChipToApi("in_progress")).toEqual({
      status: ["IN_PROGRESS"],
    })
  })

  it("should map non_billable to billable=false over the default statuses", () => {
    expect(statusChipToApi("non_billable")).toEqual({
      status: ["PENDING_INVOICE", "DONE", "IN_PROGRESS"],
      billable: false,
    })
  })

  it("should map all to the three working statuses", () => {
    expect(statusChipToApi("all")).toEqual({
      status: ["PENDING_INVOICE", "DONE", "IN_PROGRESS"],
    })
  })

  it("should map invoiced to invoiced=true", () => {
    expect(statusChipToApi("invoiced")).toEqual({ invoiced: true })
  })
})

describe("hasActiveTaskFilters", () => {
  const idle = {
    searchTerm: "",
    status: DEFAULT_TASK_STATUS_CHIP,
    sources: [],
    clientIds: [],
    projectIds: [],
    sort: null,
  } as const

  it("should return false when nothing is narrowed or sorted", () => {
    expect(hasActiveTaskFilters(idle)).toBe(false)
  })

  it("should return false when the search is only whitespace", () => {
    expect(hasActiveTaskFilters({ ...idle, searchTerm: "  \t " })).toBe(false)
  })

  it("should return true when the search has text", () => {
    expect(hasActiveTaskFilters({ ...idle, searchTerm: "abc" })).toBe(true)
  })

  it("should return true when the status differs from the default chip", () => {
    expect(hasActiveTaskFilters({ ...idle, status: "all" })).toBe(true)
    expect(hasActiveTaskFilters({ ...idle, status: "done" })).toBe(true)
  })

  it("should return true when a source is selected", () => {
    expect(hasActiveTaskFilters({ ...idle, sources: ["LINEAR"] })).toBe(true)
  })

  it("should return true when a client or a project is selected", () => {
    expect(hasActiveTaskFilters({ ...idle, clientIds: ["c1"] })).toBe(true)
    expect(hasActiveTaskFilters({ ...idle, projectIds: ["p1"] })).toBe(true)
  })

  it("should return true when a sort is set", () => {
    expect(hasActiveTaskFilters({ ...idle, sort: "estimate" })).toBe(true)
  })
})
