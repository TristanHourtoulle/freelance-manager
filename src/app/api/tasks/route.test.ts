import { beforeEach, describe, expect, it, vi } from "vitest"

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    task: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
    project: { findFirst: vi.fn() },
    label: { count: vi.fn() },
    $queryRaw: vi.fn(),
  },
}))
vi.mock("@/lib/db", () => ({ prisma: prismaMock }))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }))

const getAuthUser = vi.fn()
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: vi.fn() } } }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getAuthUser: () => getAuthUser(),
  }
})

function get(query = "") {
  return new Request(`http://localhost/api/tasks${query}`)
}

function findManyWhere() {
  return prismaMock.task.findMany.mock.calls[0]![0].where
}

function taskRow() {
  return {
    id: "t1",
    linearIssueId: "issue-1",
    linearIdentifier: "TRI-1",
    linearUrl: null,
    title: "Task one",
    status: "PENDING_INVOICE",
    priority: "NONE",
    estimate: null,
    actualDays: null,
    completedAt: null,
    invoiceId: null,
    clientId: "c1",
    projectId: "p1",
    billable: false,
    nonBillableReason: "COMMERCIAL_GESTURE",
    nonBillableNote: "offert",
    labels: [] as { label: { id: string; name: string; color: string } }[],
  }
}

describe("GET /api/tasks", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getAuthUser.mockResolvedValue({ id: "user-1" })
    prismaMock.task.findMany.mockResolvedValue([taskRow()])
  })

  it("exposes the billability fields in the DTO", async () => {
    const { GET } = await import("./route")
    const res = await GET(get())
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.data[0]).toMatchObject({
      id: "t1",
      billable: false,
      nonBillableReason: "COMMERCIAL_GESTURE",
      nonBillableNote: "offert",
    })
  })

  it("should return labels sorted by name, and [] when a task has none", async () => {
    prismaMock.task.findMany.mockResolvedValue([
      {
        ...taskRow(),
        labels: [
          { label: { id: "l2", name: "urgent", color: "#ef4444" } },
          { label: { id: "l1", name: "Bug", color: "#22c55e" } },
        ],
      },
      { ...taskRow(), id: "t2" },
    ])
    const { GET } = await import("./route")
    const body = await (await GET(get())).json()

    expect(body.data[0].labels).toEqual([
      { id: "l1", name: "Bug", color: "#22c55e" },
      { id: "l2", name: "urgent", color: "#ef4444" },
    ])
    expect(body.data[1].labels).toEqual([])
  })

  it("should select the labels in the same query, without a per-task lookup", async () => {
    const { GET } = await import("./route")
    await GET(get())

    expect(prismaMock.task.findMany).toHaveBeenCalledTimes(1)
    expect(prismaMock.task.findMany.mock.calls[0]![0].select.labels).toBeDefined()
  })

  it("should match at least one of the labels when labelIds is given", async () => {
    const { GET } = await import("./route")
    await GET(get("?labelIds=l1,l2,l1"))

    expect(findManyWhere().labels).toEqual({
      some: { labelId: { in: ["l1", "l2", "l1"] } },
    })
  })

  it("should not filter on labels when labelIds is empty", async () => {
    const { GET } = await import("./route")
    await GET(get("?labelIds="))

    expect(findManyWhere()).not.toHaveProperty("labels")
  })

  it("should combine labelIds with the status and client filters", async () => {
    const { GET } = await import("./route")
    await GET(get("?labelIds=l1&status=DONE&clientIds=c1"))

    expect(findManyWhere()).toMatchObject({
      status: { in: ["DONE"] },
      clientId: { in: ["c1"] },
      labels: { some: { labelId: { in: ["l1"] } } },
    })
  })

  it("should reject more than 200 labelIds with a 400", async () => {
    const tooMany = Array.from({ length: 201 }, (_, i) => `l${i}`).join(",")
    const { GET } = await import("./route")
    const res = await GET(get(`?labelIds=${tooMany}`))

    expect(res.status).toBe(400)
    expect(prismaMock.task.findMany).not.toHaveBeenCalled()
  })

  it("does not filter on billability by default", async () => {
    const { GET } = await import("./route")
    await GET(get())

    expect(findManyWhere()).not.toHaveProperty("billable")
  })

  it("filters on billable=false", async () => {
    const { GET } = await import("./route")
    await GET(get("?billable=false"))

    expect(findManyWhere().billable).toBe(false)
  })

  it("filters on billable=true", async () => {
    const { GET } = await import("./route")
    await GET(get("?billable=true"))

    expect(findManyWhere().billable).toBe(true)
  })

  it("rejects a malformed billable value", async () => {
    const { GET } = await import("./route")
    const res = await GET(get("?billable=oui"))

    expect(res.status).toBe(400)
    expect(prismaMock.task.findMany).not.toHaveBeenCalled()
  })

  it("narrows the list to every selected client, not just the first", async () => {
    const { GET } = await import("./route")
    await GET(get("?clientIds=c1,c2"))

    expect(findManyWhere().clientId).toEqual({ in: ["c1", "c2"] })
  })

  it("accepts a single id as a one-element list", async () => {
    const { GET } = await import("./route")
    await GET(get("?clientIds=c1"))

    expect(findManyWhere().clientId).toEqual({ in: ["c1"] })
  })

  it("combines client and project narrowing as AND", async () => {
    const { GET } = await import("./route")
    await GET(get("?clientIds=c1,c2&projectIds=p1"))

    const where = findManyWhere()
    expect(where.clientId).toEqual({ in: ["c1", "c2"] })
    expect(where.projectId).toEqual({ in: ["p1"] })
  })

  it("treats an empty clientIds param as no narrowing, not an empty IN ()", async () => {
    const { GET } = await import("./route")
    await GET(get("?clientIds="))

    expect(findManyWhere()).not.toHaveProperty("clientId")
  })

  it("does not narrow by client or project by default", async () => {
    const { GET } = await import("./route")
    await GET(get())

    const where = findManyWhere()
    expect(where).not.toHaveProperty("clientId")
    expect(where).not.toHaveProperty("projectId")
  })

  it("rejects an oversized clientIds list with a 400", async () => {
    const oversized = Array.from({ length: 201 }, (_, i) => `c${i}`).join(",")
    const { GET } = await import("./route")
    const res = await GET(get(`?clientIds=${oversized}`))

    expect(res.status).toBe(400)
    expect(prismaMock.task.findMany).not.toHaveBeenCalled()
  })

  it("should keep the default visible statuses when no status is given", async () => {
    const { GET } = await import("./route")
    await GET(get())

    expect(findManyWhere().status).toEqual({
      in: ["PENDING_INVOICE", "DONE", "IN_PROGRESS", "BACKLOG"],
    })
  })

  it("should filter on a single status", async () => {
    const { GET } = await import("./route")
    await GET(get("?status=DONE"))

    expect(findManyWhere().status).toEqual({ in: ["DONE"] })
  })

  it("should filter on a status list", async () => {
    const { GET } = await import("./route")
    await GET(get("?status=DONE,CANCELED"))

    expect(findManyWhere().status).toEqual({ in: ["DONE", "CANCELED"] })
  })

  it("should return 400 instead of 500 when a status is invalid", async () => {
    const { GET } = await import("./route")
    const res = await GET(get("?status=DONE,NOPE"))

    expect(res.status).toBe(400)
    expect(prismaMock.task.findMany).not.toHaveBeenCalled()
  })

  it("should filter on a source list", async () => {
    const { GET } = await import("./route")
    await GET(get("?source=REGIE,MANUAL,REGIE"))

    expect(findManyWhere().source).toEqual({ in: ["REGIE", "MANUAL"] })
  })

  it("should treat an empty source param as no narrowing", async () => {
    const { GET } = await import("./route")
    await GET(get("?source="))

    expect(findManyWhere()).not.toHaveProperty("source")
  })

  it("should return 400 when a source is unknown", async () => {
    const { GET } = await import("./route")
    const res = await GET(get("?source=GITHUB"))

    expect(res.status).toBe(400)
    expect(prismaMock.task.findMany).not.toHaveBeenCalled()
  })

  it("should filter on invoiced=true and invoiced=false", async () => {
    const { GET } = await import("./route")
    await GET(get("?invoiced=true"))
    await GET(get("?invoiced=false"))

    expect(prismaMock.task.findMany.mock.calls[0]![0].where.invoiceId).toEqual({
      not: null,
    })
    expect(prismaMock.task.findMany.mock.calls[1]![0].where.invoiceId).toBe(null)
  })

  it("should return 400 when invoiced is malformed", async () => {
    const { GET } = await import("./route")
    const res = await GET(get("?invoiced=maybe"))

    expect(res.status).toBe(400)
  })

  it("should keep the legacy order when no sort is given", async () => {
    const { GET } = await import("./route")
    await GET(get("?order=asc"))

    expect(prismaMock.task.findMany.mock.calls[0]![0].orderBy).toEqual([
      { projectId: "asc" },
      { linearIdentifier: "asc" },
      { id: "asc" },
    ])
  })

  it("should sort by estimate with nulls last and an id tiebreaker", async () => {
    const { GET } = await import("./route")
    await GET(get("?sort=estimate&order=asc"))

    expect(prismaMock.task.findMany.mock.calls[0]![0].orderBy).toEqual([
      { estimate: { sort: "asc", nulls: "last" } },
      { id: "asc" },
    ])
  })

  it.each(["?sort=title", "?sort=createdAt&order=up"])(
    "should return 400 for %s",
    async (query) => {
      const { GET } = await import("./route")
      const res = await GET(get(query))

      expect(res.status).toBe(400)
      expect(prismaMock.task.findMany).not.toHaveBeenCalled()
    },
  )

  it("returns 401 when unauthenticated", async () => {
    getAuthUser.mockResolvedValue(null)
    const { GET } = await import("./route")
    const res = await GET(get())

    expect(res.status).toBe(401)
  })
})

describe("GET /api/tasks?summary=status", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getAuthUser.mockResolvedValue({ id: "user-1" })
    prismaMock.$queryRaw.mockResolvedValue([
      {
        all: 137,
        pending: 80,
        done: 40,
        inProgress: 17,
        invoiced: 61,
        nonBillable: 9,
        unestimated: 52,
      },
    ])
  })

  it("returns uncapped counts from a database aggregate, never from fetched rows", async () => {
    const { GET } = await import("./route")
    const res = await GET(get("?summary=status"))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1)
    expect(prismaMock.task.findMany).not.toHaveBeenCalled()
    expect(body).toEqual({
      all: 137,
      pending: 80,
      done: 40,
      in_progress: 17,
      invoiced: 61,
      non_billable: 9,
      unestimatedCount: 52,
    })
  })

  it("should pass labelIds to the aggregate like the list does", async () => {
    const { GET } = await import("./route")
    const res = await GET(get("?summary=status&labelIds=l1,l2"))

    expect(res.status).toBe(200)
    const [, ...values] = prismaMock.$queryRaw.mock.calls[0]!
    expect(values).toContainEqual(["l1", "l2"])
  })

  it("should reject more than 200 labelIds on the summary with a 400", async () => {
    const tooMany = Array.from({ length: 201 }, (_, i) => `l${i}`).join(",")
    const { GET } = await import("./route")
    const res = await GET(get(`?summary=status&labelIds=${tooMany}`))

    expect(res.status).toBe(400)
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
  })

  it("scopes the aggregate to the authenticated user", async () => {
    const { GET } = await import("./route")
    await GET(get("?summary=status"))

    const values = prismaMock.$queryRaw.mock.calls[0]!.slice(1)
    expect(values[0]).toBe("user-1")
  })

  it("forwards multi-select clientIds and projectIds narrowing to the aggregate", async () => {
    const { GET } = await import("./route")
    await GET(get("?summary=status&clientIds=c1,c2&projectIds=p1"))

    const values = prismaMock.$queryRaw.mock.calls[0]!.slice(1)
    expect(values).toEqual([
      "user-1",
      ["c1", "c2"],
      ["c1", "c2"],
      ["p1"],
      ["p1"],
      ...Array(4).fill(null),
    ])
  })

  it("should bind the source filter as a parameter when source is given", async () => {
    const { GET } = await import("./route")
    await GET(get("?summary=status&source=REGIE,MANUAL"))

    const values = prismaMock.$queryRaw.mock.calls[0]!.slice(1)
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
  })

  it("should return 400 without touching the database when the counts source is unknown", async () => {
    const { GET } = await import("./route")
    const res = await GET(get("?summary=status&source=GITHUB"))

    expect(res.status).toBe(400)
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
  })

  it("treats an empty clientIds param as no narrowing", async () => {
    const { GET } = await import("./route")
    await GET(get("?summary=status&clientIds="))

    const values = prismaMock.$queryRaw.mock.calls[0]!.slice(1)
    expect(values).toEqual(["user-1", ...Array(8).fill(null)])
  })

  it("rejects an oversized clientIds list without touching the database", async () => {
    const oversized = Array.from({ length: 201 }, (_, i) => `c${i}`).join(",")
    const { GET } = await import("./route")
    const res = await GET(get(`?summary=status&clientIds=${oversized}`))

    expect(res.status).toBe(400)
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
  })

  it("rejects an unknown summary mode without touching the database", async () => {
    const { GET } = await import("./route")
    const res = await GET(get("?summary=everything"))

    expect(res.status).toBe(400)
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    expect(prismaMock.task.findMany).not.toHaveBeenCalled()
  })

  it("returns 401 when unauthenticated", async () => {
    getAuthUser.mockResolvedValue(null)
    const { GET } = await import("./route")
    const res = await GET(get("?summary=status"))

    expect(res.status).toBe(401)
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
  })
})

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/tasks", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  })
}

function createdRow(overrides: Record<string, unknown> = {}) {
  return {
    ...taskRow(),
    id: "t-new",
    linearIssueId: null,
    linearIdentifier: "JA-R1",
    billable: true,
    nonBillableReason: null,
    nonBillableNote: null,
    source: "MANUAL",
    externalRef: "manual:abc",
    ...overrides,
  }
}

describe("POST /api/tasks", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    // NEXT_PUBLIC_APP_URL is defined in CI, which makes requireSameOrigin
    // answer 403 to these origin-less test requests; clear it to stay env-independent.
    delete process.env.NEXT_PUBLIC_APP_URL
    getAuthUser.mockResolvedValue({ id: "user-1" })
    prismaMock.project.findFirst.mockResolvedValue({
      id: "p1",
      clientId: "c1",
      key: "JA",
      billable: true,
    })
    prismaMock.task.findUnique.mockResolvedValue(null)
    prismaMock.task.count.mockResolvedValue(0)
    prismaMock.task.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) =>
        createdRow({
          title: data.title,
          billable: data.billable,
          source: data.source,
          externalRef: data.externalRef,
          linearIdentifier: data.linearIdentifier,
        }),
    )
  })

  it("should link the labels in the task's own nested write when labelIds are owned", async () => {
    prismaMock.label.count.mockResolvedValue(2)
    const { POST } = await import("./route")
    const res = await POST(
      post({ projectId: "p1", title: "t", labelIds: ["l1", "l2", "l1"] }),
    )

    expect(res.status).toBe(201)
    expect(prismaMock.label.count).toHaveBeenCalledWith({
      where: { userId: "user-1", id: { in: ["l1", "l2"] } },
    })
    expect(prismaMock.task.create.mock.calls[0]![0].data.labels).toEqual({
      create: [{ labelId: "l1" }, { labelId: "l2" }],
    })
    expect(prismaMock.task.create.mock.calls[0]![0].data).not.toHaveProperty(
      "labelIds",
    )
  })

  it("should answer 404 and create nothing when a label is unknown or foreign", async () => {
    prismaMock.label.count.mockResolvedValue(1)
    const { POST } = await import("./route")
    const res = await POST(
      post({ projectId: "p1", title: "t", labelIds: ["l1", "foreign"] }),
    )

    expect(res.status).toBe(404)
    expect(prismaMock.task.create).not.toHaveBeenCalled()
  })

  it("should answer 400 when more than 20 distinct labelIds are sent", async () => {
    const labelIds = Array.from({ length: 21 }, (_, i) => `l${i}`)
    const { POST } = await import("./route")
    const res = await POST(post({ projectId: "p1", title: "t", labelIds }))

    expect(res.status).toBe(400)
    expect(prismaMock.task.create).not.toHaveBeenCalled()
  })

  it("should accept 20 labelIds once duplicates are collapsed", async () => {
    prismaMock.label.count.mockResolvedValue(20)
    const labelIds = [
      ...Array.from({ length: 20 }, (_, i) => `l${i}`),
      "l0",
      "l1",
    ]
    const { POST } = await import("./route")
    const res = await POST(post({ projectId: "p1", title: "t", labelIds }))

    expect(res.status).toBe(201)
  })

  it("should not write labels when replaying an existing externalRef", async () => {
    prismaMock.label.count.mockResolvedValue(1)
    prismaMock.task.findUnique.mockResolvedValue(
      createdRow({ id: "existing", externalRef: "ref-1" }),
    )
    const { POST } = await import("./route")
    const res = await POST(
      post({
        projectId: "p1",
        title: "t",
        externalRef: "ref-1",
        labelIds: ["l1"],
      }),
    )

    expect(res.status).toBe(200)
    expect(prismaMock.task.create).not.toHaveBeenCalled()
  })

  it("should create a MANUAL task with a generated reference when the body is valid", async () => {
    const { POST } = await import("./route")
    const res = await POST(post({ projectId: "p1", title: "  Fix login  " }))
    const body = await res.json()

    expect(res.status).toBe(201)
    expect(body).toMatchObject({
      title: "Fix login",
      linearIdentifier: "JA-R1",
      billable: true,
      source: "MANUAL",
      clientId: "c1",
      projectId: "p1",
    })
    const data = prismaMock.task.create.mock.calls[0]![0].data
    expect(data.source).toBe("MANUAL")
    expect(data.externalRef).toMatch(/^manual:/)
  })

  it("should record NON_BILLED_WORK when billable is false", async () => {
    const { POST } = await import("./route")
    await POST(post({ projectId: "p1", title: "Gesture", billable: false }))

    const data = prismaMock.task.create.mock.calls[0]![0].data
    expect(data.billable).toBe(false)
    expect(data.nonBillableReason).toBe("NON_BILLED_WORK")
  })

  it("should inherit the project's billable flag when billable is omitted", async () => {
    prismaMock.project.findFirst.mockResolvedValue({
      id: "p1",
      clientId: "c1",
      key: "JA",
      billable: false,
    })
    const { POST } = await import("./route")
    await POST(post({ projectId: "p1", title: "Inherit" }))

    expect(prismaMock.task.create.mock.calls[0]![0].data.billable).toBe(false)
  })

  it("should create nothing and return the existing task when the externalRef is replayed", async () => {
    prismaMock.task.findUnique.mockResolvedValue(createdRow())
    const { POST } = await import("./route")
    const res = await POST(
      post({ projectId: "p1", title: "Again", externalRef: "manual:abc" }),
    )

    expect(res.status).toBe(200)
    expect(prismaMock.task.create).not.toHaveBeenCalled()
  })

  it("should return 409 when the externalRef already belongs to another project", async () => {
    prismaMock.task.findUnique.mockResolvedValue(
      createdRow({ projectId: "p2" }),
    )
    const { POST } = await import("./route")
    const res = await POST(
      post({ projectId: "p1", title: "Again", externalRef: "manual:abc" }),
    )

    expect(res.status).toBe(409)
    expect(prismaMock.task.create).not.toHaveBeenCalled()
  })

  it("should return 503 when no task identifier can be allocated", async () => {
    prismaMock.task.create.mockRejectedValue({ code: "P2002" })
    const { POST } = await import("./route")
    const res = await POST(post({ projectId: "p1", title: "Busy" }))
    const body = await res.json()

    expect(res.status).toBe(503)
    expect(body.error).toBe("Service Unavailable")
    expect(prismaMock.task.create).toHaveBeenCalledTimes(10)
  })

  it.each([
    ["an empty title", { title: "" }],
    ["a whitespace title", { title: "   " }],
    ["a title over 300 characters", { title: "x".repeat(301) }],
    ["a negative estimate", { title: "t", estimateDays: -1 }],
    ["an estimate over 9999.99", { title: "t", estimateDays: 10_000 }],
    ["a string estimate", { title: "t", estimateDays: "NaN" }],
    ["a missing project", { title: "t", projectId: "" }],
    ["an invalid status", { title: "t", status: "DONE" }],
  ])("should return 400 when the body has %s", async (_label, patch) => {
    const { POST } = await import("./route")
    const res = await POST(post({ projectId: "p1", ...patch }))

    expect(res.status).toBe(400)
    expect(prismaMock.task.create).not.toHaveBeenCalled()
  })

  it("should accept the estimate bounds 0 and 9999.99", async () => {
    const { POST } = await import("./route")
    const low = await POST(post({ projectId: "p1", title: "a", estimateDays: 0 }))
    const high = await POST(
      post({ projectId: "p1", title: "b", estimateDays: 9999.99 }),
    )

    expect(low.status).toBe(201)
    expect(high.status).toBe(201)
  })

  it("should return 400 when the body is not JSON", async () => {
    const { POST } = await import("./route")
    const res = await POST(post("{nope"))

    expect(res.status).toBe(400)
  })

  it("should return 404 when the project is unknown or foreign", async () => {
    prismaMock.project.findFirst.mockResolvedValue(null)
    const { POST } = await import("./route")
    const res = await POST(post({ projectId: "other", title: "t" }))

    expect(res.status).toBe(404)
    expect(prismaMock.project.findFirst.mock.calls[0]![0].where).toEqual({
      id: "other",
      userId: "user-1",
    })
  })

  it("should return 401 when unauthenticated", async () => {
    getAuthUser.mockResolvedValue(null)
    const { POST } = await import("./route")
    const res = await POST(post({ projectId: "p1", title: "t" }))

    expect(res.status).toBe(401)
    expect(prismaMock.task.create).not.toHaveBeenCalled()
  })

  it("should refuse a cross-origin request", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.com")
    const { POST } = await import("./route")
    const res = await POST(
      post(
        { projectId: "p1", title: "t" },
        { origin: "https://evil.example.com" },
      ),
    )

    expect(res.status).toBe(403)
    expect(prismaMock.task.create).not.toHaveBeenCalled()
  })
})
