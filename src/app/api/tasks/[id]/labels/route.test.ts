import { beforeEach, describe, expect, it, vi } from "vitest"

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    task: { findFirst: vi.fn() },
    label: { count: vi.fn() },
    taskLabel: { deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}))
vi.mock("@/lib/db", () => ({ prisma: prismaMock }))

const getAuthUser = vi.fn()
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: vi.fn() } } }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getAuthUser: () => getAuthUser() }
})

const params = { params: Promise.resolve({ id: "t1" }) }

function put(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/tasks/t1/labels", {
    method: "PUT",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  })
}

function taskRow(labels: { id: string; name: string; color: string }[] = []) {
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
    taskGroupId: null,
    clientId: "c1",
    projectId: "p1",
    billable: true,
    nonBillableReason: null,
    nonBillableNote: null,
    labels: labels.map((label) => ({ label })),
  }
}

describe("PUT /api/tasks/[id]/labels", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.NEXT_PUBLIC_APP_URL
    getAuthUser.mockResolvedValue({ id: "user-1" })
    prismaMock.task.findFirst.mockResolvedValue(taskRow())
    prismaMock.label.count.mockResolvedValue(2)
    prismaMock.$transaction.mockResolvedValue([])
  })

  it("should replace the set and return the serialized task sorted by name when the labels are owned", async () => {
    prismaMock.task.findFirst
      .mockResolvedValueOnce({ id: "t1" })
      .mockResolvedValueOnce(
        taskRow([
          { id: "l2", name: "urgent", color: "#ef4444" },
          { id: "l1", name: "bug", color: "#22c55e" },
        ]),
      )
    const { PUT } = await import("./route")
    const res = await PUT(put({ labelIds: ["l1", "l2", "l1"] }), params)
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.labels.map((l: { name: string }) => l.name)).toEqual([
      "bug",
      "urgent",
    ])
    expect(prismaMock.taskLabel.deleteMany).toHaveBeenCalledWith({
      where: { taskId: "t1", labelId: { notIn: ["l1", "l2"] } },
    })
    expect(prismaMock.taskLabel.createMany).toHaveBeenCalledWith({
      data: [
        { taskId: "t1", labelId: "l1" },
        { taskId: "t1", labelId: "l2" },
      ],
      skipDuplicates: true,
    })
  })

  it("should remove every label when labelIds is empty", async () => {
    const { PUT } = await import("./route")
    const res = await PUT(put({ labelIds: [] }), params)

    expect(res.status).toBe(200)
    expect(prismaMock.label.count).not.toHaveBeenCalled()
    expect(prismaMock.taskLabel.deleteMany).toHaveBeenCalledWith({
      where: { taskId: "t1", labelId: { notIn: [] } },
    })
    expect(prismaMock.taskLabel.createMany).toHaveBeenCalledWith({
      data: [],
      skipDuplicates: true,
    })
  })

  it("should answer 404 without writing when the task is unknown or foreign", async () => {
    prismaMock.task.findFirst.mockResolvedValue(null)
    const { PUT } = await import("./route")
    const res = await PUT(put({ labelIds: ["l1"] }), params)

    expect(res.status).toBe(404)
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })

  it("should answer 404 without writing when a label is unknown or foreign", async () => {
    prismaMock.label.count.mockResolvedValue(1)
    const { PUT } = await import("./route")
    const res = await PUT(put({ labelIds: ["l1", "foreign"] }), params)

    expect(res.status).toBe(404)
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })

  it.each([
    ["a missing labelIds", {}],
    ["a non-array labelIds", { labelIds: "l1" }],
    ["an empty id", { labelIds: [""] }],
    ["21 distinct ids", { labelIds: Array.from({ length: 21 }, (_, i) => `l${i}`) }],
  ])("should answer 400 on %s", async (_name, body) => {
    const { PUT } = await import("./route")
    const res = await PUT(put(body), params)

    expect(res.status).toBe(400)
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })

  it("should answer 400 on a malformed JSON body", async () => {
    const { PUT } = await import("./route")
    const res = await PUT(put("{nope"), params)

    expect(res.status).toBe(400)
  })

  it("should answer 401 when unauthenticated", async () => {
    getAuthUser.mockResolvedValue(null)
    const { PUT } = await import("./route")
    const res = await PUT(put({ labelIds: [] }), params)

    expect(res.status).toBe(401)
    expect(prismaMock.task.findFirst).not.toHaveBeenCalled()
  })

  it("should answer 403 on a cross-origin request", async () => {
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost"
    const { PUT } = await import("./route")
    const res = await PUT(
      put({ labelIds: [] }, { origin: "http://evil.example" }),
      params,
    )

    expect(res.status).toBe(403)
    expect(prismaMock.task.findFirst).not.toHaveBeenCalled()
  })
})
