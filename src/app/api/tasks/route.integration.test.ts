import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
  vi,
} from "vitest"
import {
  createIsolatedSchema,
  dropIsolatedSchema,
  truncateAll,
  type IsolatedSchema,
} from "@/test/integration/db"
import {
  makeClient,
  makeInvoice,
  makeProject,
  makeTask,
  makeUser,
} from "@/test/integration/factories"
import type { ApiUser } from "@/lib/api"

let ctx: IsolatedSchema
let currentUser: ApiUser

vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: vi.fn() } } }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getAuthUser: async () => currentUser }
})
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }))
vi.mock("@/lib/db", () => ({
  get prisma() {
    return ctx.prisma
  },
}))

beforeAll(() => {
  ctx = createIsolatedSchema(inject("integrationPostgresUrl"), "tasks_list")
})

afterAll(async () => {
  await dropIsolatedSchema(ctx.prisma, ctx.schema)
})

beforeEach(async () => {
  delete process.env.NEXT_PUBLIC_APP_URL
  await truncateAll(ctx.prisma, ctx.schema)
  currentUser = await makeUser(ctx.prisma)
})

function getRequest(qs = ""): Request {
  return new Request(`http://localhost/api/tasks${qs}`)
}

interface TaskListResponse {
  data: { id: string; billable: boolean; clientId: string }[]
  nextCursor: string | null
  hasMore: boolean
}

describe("GET /api/tasks (integration)", () => {
  it("never returns another user's tasks", async () => {
    const owner = await makeUser(ctx.prisma)
    const ownerClient = await makeClient(ctx.prisma, { userId: owner.id })
    const ownerProject = await makeProject(ctx.prisma, {
      userId: owner.id,
      clientId: ownerClient.id,
    })
    await makeTask(ctx.prisma, {
      userId: owner.id,
      clientId: ownerClient.id,
      projectId: ownerProject.id,
    })

    const { GET } = await import("./route")
    const res = await GET(getRequest())
    const body = (await res.json()) as TaskListResponse

    expect(res.status).toBe(200)
    expect(body.data).toHaveLength(0)
  })

  it("filters by billable and by clientIds/projectIds multi-select", async () => {
    const client = await makeClient(ctx.prisma, { userId: currentUser.id })
    const otherClient = await makeClient(ctx.prisma, {
      userId: currentUser.id,
    })
    const project = await makeProject(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
    })
    const otherProject = await makeProject(ctx.prisma, {
      userId: currentUser.id,
      clientId: otherClient.id,
    })
    await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      projectId: project.id,
      billable: true,
    })
    await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      projectId: project.id,
      billable: false,
      nonBillableReason: "OTHER",
      nonBillableNote: "n/a",
    })
    await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: otherClient.id,
      projectId: otherProject.id,
      billable: true,
    })

    const { GET } = await import("./route")
    const res = await GET(
      getRequest(`?billable=true&clientIds=${client.id}`),
    )
    const body = (await res.json()) as TaskListResponse

    expect(res.status).toBe(200)
    expect(body.data).toHaveLength(1)
    expect(body.data[0]?.clientId).toBe(client.id)
  })

  it("rejects more than 200 ids in clientIds with 400 instead of a 500", async () => {
    const tooMany = Array.from({ length: 201 }, (_, i) => `id-${i}`).join(",")

    const { GET } = await import("./route")
    const res = await GET(getRequest(`?clientIds=${tooMany}`))

    expect(res.status).toBe(400)
  })

  it("computes the chip-count aggregate from real task rows via the raw SQL (summary=status)", async () => {
    const client = await makeClient(ctx.prisma, { userId: currentUser.id })
    const project = await makeProject(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
    })
    await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      projectId: project.id,
      status: "PENDING_INVOICE",
      estimate: null,
    })
    await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      projectId: project.id,
      status: "DONE",
      invoiceId: null,
    })
    await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      projectId: project.id,
      status: "IN_PROGRESS",
    })
    await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      projectId: project.id,
      status: "CANCELED",
    })
    await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      projectId: project.id,
      billable: false,
      nonBillableReason: "OTHER",
      nonBillableNote: "x",
    })

    const { GET } = await import("./route")
    const res = await GET(getRequest("?summary=status"))
    const body = (await res.json()) as {
      all: number
      pending: number
      done: number
      in_progress: number
      non_billable: number
      unestimatedCount: number
    }

    expect(res.status).toBe(200)
    expect(body.all).toBe(4)
    expect(body.pending).toBe(2)
    expect(body.done).toBe(1)
    expect(body.in_progress).toBe(1)
    expect(body.non_billable).toBe(1)
    expect(body.unestimatedCount).toBe(1)
  })
})

describe("GET /api/tasks filters and sort (integration)", () => {
  async function setup() {
    const client = await makeClient(ctx.prisma, { userId: currentUser.id })
    const project = await makeProject(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
    })
    const base = {
      userId: currentUser.id,
      clientId: client.id,
      projectId: project.id,
    }
    return { client, project, base }
  }

  async function list(qs: string) {
    const { GET } = await import("./route")
    const res = await GET(getRequest(qs))
    const body = (await res.json()) as TaskListResponse
    return { res, body }
  }

  function makeLabel(userId: string, name: string) {
    return ctx.prisma.label.create({ data: { userId, name, color: "#22c55e" } })
  }

  function link(taskId: string, labelId: string) {
    return ctx.prisma.taskLabel.create({ data: { taskId, labelId } })
  }

  it("should match tasks with at least one of the labels, ANDed with the other filters", async () => {
    const { base } = await setup()
    const bug = await makeLabel(currentUser.id, "bug")
    const urgent = await makeLabel(currentUser.id, "urgent")
    const both = await makeTask(ctx.prisma, { ...base, status: "DONE" })
    const onlyUrgent = await makeTask(ctx.prisma, { ...base, status: "DONE" })
    const pendingBug = await makeTask(ctx.prisma, {
      ...base,
      status: "PENDING_INVOICE",
    })
    await makeTask(ctx.prisma, { ...base, status: "DONE" })
    await link(both.id, bug.id)
    await link(both.id, urgent.id)
    await link(onlyUrgent.id, urgent.id)
    await link(pendingBug.id, bug.id)

    const either = await list(`?labelIds=${bug.id},${urgent.id}`)
    const withStatus = await list(
      `?labelIds=${bug.id},${urgent.id}&status=DONE&clientIds=${base.clientId}`,
    )

    expect(either.body.data.map((t) => t.id).toSorted()).toEqual(
      [both.id, onlyUrgent.id, pendingBug.id].toSorted(),
    )
    expect(withStatus.body.data.map((t) => t.id).toSorted()).toEqual(
      [both.id, onlyUrgent.id].toSorted(),
    )
    expect(
      either.body.data.filter((t) => t.id === both.id),
    ).toHaveLength(1)
  })

  it("should not narrow when labelIds is empty and match nothing for an unknown id", async () => {
    const { base } = await setup()
    await makeTask(ctx.prisma, base)

    const empty = await list("?labelIds=")
    const unknown = await list("?labelIds=does-not-exist")

    expect(empty.body.data).toHaveLength(1)
    expect(unknown.res.status).toBe(200)
    expect(unknown.body.data).toHaveLength(0)
  })

  it("should reject more than 200 labelIds with 400", async () => {
    const tooMany = Array.from({ length: 201 }, (_, i) => `l${i}`).join(",")

    const { res } = await list(`?labelIds=${tooMany}`)

    expect(res.status).toBe(400)
  })

  it("should keep the summary counts consistent with the labelIds list", async () => {
    const { base } = await setup()
    const bug = await makeLabel(currentUser.id, "bug")
    const done = await makeTask(ctx.prisma, { ...base, status: "DONE" })
    const pending = await makeTask(ctx.prisma, {
      ...base,
      status: "PENDING_INVOICE",
    })
    await makeTask(ctx.prisma, { ...base, status: "DONE" })
    await link(done.id, bug.id)
    await link(pending.id, bug.id)

    const { GET } = await import("./route")
    const res = await GET(getRequest(`?summary=status&labelIds=${bug.id}`))
    const summary = (await res.json()) as { all: number; done: number }
    const listed = await list(`?labelIds=${bug.id}`)
    const unknown = await GET(getRequest("?summary=status&labelIds=nope"))

    expect(summary.all).toBe(2)
    expect(summary.done).toBe(1)
    expect(listed.body.data).toHaveLength(summary.all)
    expect(((await unknown.json()) as { all: number }).all).toBe(0)
  })

  it("should embed each task's labels sorted by name, [] when none", async () => {
    const { base } = await setup()
    const zeta = await makeLabel(currentUser.id, "zeta")
    const alpha = await makeLabel(currentUser.id, "alpha")
    const task = await makeTask(ctx.prisma, base)
    const bare = await makeTask(ctx.prisma, base)
    await link(task.id, zeta.id)
    await link(task.id, alpha.id)

    const { body } = await list("")
    const byId = new Map(
      (
        body.data as unknown as {
          id: string
          labels: { name: string }[]
        }[]
      ).map((t) => [t.id, t.labels]),
    )

    expect(byId.get(task.id)?.map((l) => l.name)).toEqual(["alpha", "zeta"])
    expect(byId.get(bare.id)).toEqual([])
  })

  it("should filter by source", async () => {
    const { base } = await setup()
    const linear = await makeTask(ctx.prisma, { ...base, source: "LINEAR" })
    const regie = await makeTask(ctx.prisma, { ...base, source: "REGIE" })
    const manual = await makeTask(ctx.prisma, { ...base, source: "MANUAL" })

    const one = await list("?source=REGIE")
    const two = await list("?source=LINEAR,MANUAL")

    expect(one.body.data.map((t) => t.id)).toEqual([regie.id])
    expect(two.body.data.map((t) => t.id).sort()).toEqual(
      [linear.id, manual.id].sort(),
    )
  })

  it("should not narrow when source is empty", async () => {
    const { base } = await setup()
    await makeTask(ctx.prisma, { ...base, source: "REGIE" })
    await makeTask(ctx.prisma, { ...base, source: "LINEAR" })

    const { body } = await list("?source=")

    expect(body.data).toHaveLength(2)
  })

  it("should filter by a status list and hide CANCELED by default", async () => {
    const { base } = await setup()
    const done = await makeTask(ctx.prisma, { ...base, status: "DONE" })
    const backlog = await makeTask(ctx.prisma, { ...base, status: "BACKLOG" })
    const canceled = await makeTask(ctx.prisma, {
      ...base,
      status: "CANCELED",
    })

    const list1 = await list("?status=DONE,BACKLOG")
    const list2 = await list("?status=CANCELED")
    const list3 = await list("")

    expect(list1.body.data.map((t) => t.id).sort()).toEqual(
      [done.id, backlog.id].sort(),
    )
    expect(list2.body.data.map((t) => t.id)).toEqual([canceled.id])
    expect(list3.body.data.map((t) => t.id)).not.toContain(canceled.id)
  })

  it("should filter by invoiced", async () => {
    const { base, client } = await setup()
    const invoice = await makeInvoice(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
    })
    const invoiced = await makeTask(ctx.prisma, {
      ...base,
      invoiceId: invoice.id,
      status: "DONE",
    })
    const open = await makeTask(ctx.prisma, { ...base, status: "DONE" })

    const yes = await list("?invoiced=true")
    const no = await list("?invoiced=false")

    expect(yes.body.data.map((t) => t.id)).toEqual([invoiced.id])
    expect(no.body.data.map((t) => t.id)).toEqual([open.id])
  })

  it("should combine client, source and status as AND", async () => {
    const { base, client } = await setup()
    const otherClient = await makeClient(ctx.prisma, {
      userId: currentUser.id,
    })
    const otherProject = await makeProject(ctx.prisma, {
      userId: currentUser.id,
      clientId: otherClient.id,
    })
    const match = await makeTask(ctx.prisma, {
      ...base,
      source: "MANUAL",
      status: "IN_PROGRESS",
    })
    await makeTask(ctx.prisma, { ...base, source: "REGIE", status: "IN_PROGRESS" })
    await makeTask(ctx.prisma, { ...base, source: "MANUAL", status: "DONE" })
    await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: otherClient.id,
      projectId: otherProject.id,
      source: "MANUAL",
      status: "IN_PROGRESS",
    })

    const { body } = await list(
      `?clientIds=${client.id}&source=MANUAL&status=IN_PROGRESS`,
    )

    expect(body.data.map((t) => t.id)).toEqual([match.id])
  })

  it("should sort by estimate with null estimates last in both directions", async () => {
    const { base } = await setup()
    const small = await makeTask(ctx.prisma, { ...base, estimate: 0.5 })
    const none = await makeTask(ctx.prisma, { ...base, estimate: null })
    const big = await makeTask(ctx.prisma, { ...base, estimate: 3 })

    const asc = await list("?sort=estimate&order=asc")
    const desc = await list("?sort=estimate")

    expect(asc.body.data.map((t) => t.id)).toEqual([small.id, big.id, none.id])
    expect(desc.body.data.map((t) => t.id)).toEqual([big.id, small.id, none.id])
  })

  it("should sort by createdAt in both directions", async () => {
    const { base } = await setup()
    const oldest = await makeTask(ctx.prisma, {
      ...base,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    })
    const middle = await makeTask(ctx.prisma, {
      ...base,
      createdAt: new Date("2026-02-01T00:00:00Z"),
    })
    const newest = await makeTask(ctx.prisma, {
      ...base,
      createdAt: new Date("2026-03-01T00:00:00Z"),
    })

    const asc = await list("?sort=createdAt&order=asc")
    const desc = await list("?sort=createdAt&order=desc")

    expect(asc.body.data.map((t) => t.id)).toEqual([
      oldest.id,
      middle.id,
      newest.id,
    ])
    expect(desc.body.data.map((t) => t.id)).toEqual([
      newest.id,
      middle.id,
      oldest.id,
    ])
  })

  it.each([
    ["?sort=estimate&order=asc"],
    ["?sort=estimate&order=desc"],
    ["?sort=createdAt&order=asc"],
    ["?sort=createdAt&order=desc"],
  ])(
    "should paginate %s without duplicating or losing any row",
    async (qs) => {
      const { base } = await setup()
      const sameDate = new Date("2026-05-01T00:00:00Z")
      const created = []
      for (let i = 0; i < 7; i++) {
        created.push(
          await makeTask(ctx.prisma, {
            ...base,
            // ties on both sort keys, plus null estimates, stress the tiebreaker
            estimate: i % 3 === 0 ? null : (i % 2) + 1,
            createdAt: i < 4 ? sameDate : new Date(2026, 5, i + 1),
          }),
        )
      }

      const seen: string[] = []
      let cursor: string | null = null
      for (let page = 0; page < 10; page++) {
        const { body }: { body: TaskListResponse } = await list(
          `${qs}&limit=2${cursor ? `&cursor=${cursor}` : ""}`,
        )
        seen.push(...body.data.map((t) => t.id))
        if (!body.hasMore) break
        cursor = body.nextCursor
      }

      expect(seen).toHaveLength(7)
      expect(new Set(seen).size).toBe(7)
      expect([...seen].sort()).toEqual(created.map((t) => t.id).sort())
    },
  )

  it.each([
    "?source=GITHUB",
    "?status=NOPE",
    "?status=DONE,NOPE",
    "?invoiced=maybe",
    "?sort=title",
    "?sort=estimate&order=up",
  ])("should answer 400 for %s", async (qs) => {
    const { res } = await list(qs)

    expect(res.status).toBe(400)
  })

  it("should never return another user's tasks under any filter", async () => {
    const owner = await makeUser(ctx.prisma)
    const ownerClient = await makeClient(ctx.prisma, { userId: owner.id })
    const ownerProject = await makeProject(ctx.prisma, {
      userId: owner.id,
      clientId: ownerClient.id,
    })
    await makeTask(ctx.prisma, {
      userId: owner.id,
      clientId: ownerClient.id,
      projectId: ownerProject.id,
      source: "MANUAL",
    })

    const { body } = await list("?source=MANUAL&sort=estimate")

    expect(body.data).toHaveLength(0)
  })

  it("should narrow the counts by source and leave LINEAR rows untouched", async () => {
    const { base } = await setup()
    await makeTask(ctx.prisma, { ...base, source: "LINEAR", status: "DONE" })
    await makeTask(ctx.prisma, { ...base, source: "REGIE", status: "DONE" })
    await makeTask(ctx.prisma, {
      ...base,
      source: "MANUAL",
      status: "PENDING_INVOICE",
    })

    const { GET } = await import("./route")
    const res = await GET(getRequest("?summary=status&source=REGIE,MANUAL"))
    const counts = (await res.json()) as {
      all: number
      done: number
      pending: number
    }

    expect(res.status).toBe(200)
    expect(counts).toMatchObject({ all: 2, done: 1, pending: 1 })
    expect(await ctx.prisma.task.count({ where: { source: "LINEAR" } })).toBe(1)
  })
})

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/tasks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
}

describe("POST /api/tasks (integration)", () => {
  async function setup(billable = true) {
    const client = await makeClient(ctx.prisma, { userId: currentUser.id })
    const project = await makeProject(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      key: "JA",
    })
    await ctx.prisma.project.update({
      where: { id: project.id },
      data: { billable },
    })
    return { client, project }
  }

  it("should create a MANUAL task numbered JA-R1 then JA-R2", async () => {
    const { project, client } = await setup()
    const { POST } = await import("./route")

    const first = await POST(postRequest({ projectId: project.id, title: "A" }))
    const second = await POST(
      postRequest({ projectId: project.id, title: "B" }),
    )
    const a = (await first.json()) as Record<string, unknown>
    const b = (await second.json()) as Record<string, unknown>

    expect(first.status).toBe(201)
    expect(a).toMatchObject({
      linearIdentifier: "JA-R1",
      billable: true,
      source: "MANUAL",
      clientId: client.id,
    })
    expect(b.linearIdentifier).toBe("JA-R2")
    const row = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: a.id as string },
    })
    expect(row.source).toBe("MANUAL")
    expect(row.externalRef).toMatch(/^manual:/)
  })

  it("should store NON_BILLED_WORK when billable is false", async () => {
    const { project } = await setup()
    const { POST } = await import("./route")
    const res = await POST(
      postRequest({ projectId: project.id, title: "Gift", billable: false }),
    )
    const body = (await res.json()) as { id: string }

    const row = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: body.id },
    })
    expect(row.billable).toBe(false)
    expect(row.nonBillableReason).toBe("NON_BILLED_WORK")
  })

  it("should inherit a non-billable project's flag", async () => {
    const { project } = await setup(false)
    const { POST } = await import("./route")
    const res = await POST(postRequest({ projectId: project.id, title: "X" }))
    const body = (await res.json()) as { billable: boolean }

    expect(body.billable).toBe(false)
  })

  it("should create nothing when the same externalRef is replayed", async () => {
    const { project } = await setup()
    const { POST } = await import("./route")
    const payload = { projectId: project.id, title: "Once", externalRef: "r:1" }

    const first = await POST(postRequest(payload))
    const replay = await POST(postRequest(payload))

    expect(first.status).toBe(201)
    expect(replay.status).toBe(200)
    expect(await ctx.prisma.task.count({ where: { projectId: project.id } })).toBe(
      1,
    )
  })

  it("should return 409 when the externalRef belongs to another project", async () => {
    const { project, client } = await setup()
    const other = await makeProject(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      key: "OT",
    })
    const { POST } = await import("./route")
    await POST(
      postRequest({ projectId: project.id, title: "A", externalRef: "r:2" }),
    )

    const res = await POST(
      postRequest({ projectId: other.id, title: "B", externalRef: "r:2" }),
    )

    expect(res.status).toBe(409)
    expect(await ctx.prisma.task.count()).toBe(1)
  })

  it("should return 404 and write nothing for another user's project", async () => {
    const owner = await makeUser(ctx.prisma)
    const ownerClient = await makeClient(ctx.prisma, { userId: owner.id })
    const foreign = await makeProject(ctx.prisma, {
      userId: owner.id,
      clientId: ownerClient.id,
    })
    const { POST } = await import("./route")

    const res = await POST(postRequest({ projectId: foreign.id, title: "No" }))

    expect(res.status).toBe(404)
    expect(await ctx.prisma.task.count()).toBe(0)
  })

  it("should return 400 for an invalid body and write nothing", async () => {
    const { project } = await setup()
    const { POST } = await import("./route")

    const res = await POST(
      postRequest({ projectId: project.id, title: "  ", estimateDays: -1 }),
    )

    expect(res.status).toBe(400)
    expect(await ctx.prisma.task.count()).toBe(0)
  })

  it("should create the task and its label links together, deduplicating ids", async () => {
    const { project } = await setup()
    const bug = await ctx.prisma.label.create({
      data: { userId: currentUser.id, name: "bug", color: "#22c55e" },
    })
    const { POST } = await import("./route")

    const res = await POST(
      postRequest({
        projectId: project.id,
        title: "Labelled",
        labelIds: [bug.id, bug.id],
      }),
    )
    const body = (await res.json()) as { id: string; labels: { id: string }[] }

    expect(res.status).toBe(201)
    expect(body.labels.map((l) => l.id)).toEqual([bug.id])
    expect(
      await ctx.prisma.taskLabel.count({ where: { taskId: body.id } }),
    ).toBe(1)
  })

  it("should answer 404 and create no task when a label is foreign", async () => {
    const { project } = await setup()
    const stranger = await makeUser(ctx.prisma)
    const foreign = await ctx.prisma.label.create({
      data: { userId: stranger.id, name: "foreign", color: "#22c55e" },
    })
    const { POST } = await import("./route")

    const res = await POST(
      postRequest({
        projectId: project.id,
        title: "Nope",
        labelIds: [foreign.id],
      }),
    )

    expect(res.status).toBe(404)
    expect(await ctx.prisma.task.count()).toBe(0)
    expect(await ctx.prisma.taskLabel.count()).toBe(0)
  })

  it("should answer 400 for 21 label ids", async () => {
    const { project } = await setup()
    const { POST } = await import("./route")

    const res = await POST(
      postRequest({
        projectId: project.id,
        title: "Too many",
        labelIds: Array.from({ length: 21 }, (_, i) => `l${i}`),
      }),
    )

    expect(res.status).toBe(400)
    expect(await ctx.prisma.task.count()).toBe(0)
  })

  it("should not change the labels on an idempotent replay", async () => {
    const { project } = await setup()
    const bug = await ctx.prisma.label.create({
      data: { userId: currentUser.id, name: "bug", color: "#22c55e" },
    })
    const other = await ctx.prisma.label.create({
      data: { userId: currentUser.id, name: "other", color: "#22c55e" },
    })
    const { POST } = await import("./route")
    const payload = { projectId: project.id, title: "Once", externalRef: "ref-1" }

    const first = await POST(postRequest({ ...payload, labelIds: [bug.id] }))
    const replay = await POST(postRequest({ ...payload, labelIds: [other.id] }))
    const body = (await replay.json()) as { labels: { id: string }[] }

    expect(first.status).toBe(201)
    expect(replay.status).toBe(200)
    expect(body.labels.map((l) => l.id)).toEqual([bug.id])
  })

  it("should leave LINEAR tasks untouched", async () => {
    const { project, client } = await setup()
    const linear = await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      projectId: project.id,
      linearIdentifier: "JA-1",
    })
    const { POST } = await import("./route")

    const res = await POST(postRequest({ projectId: project.id, title: "Mine" }))
    const body = (await res.json()) as { linearIdentifier: string }

    expect(body.linearIdentifier).toBe("JA-R1")
    const after = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: linear.id },
    })
    expect(after.linearIdentifier).toBe("JA-1")
    expect(after.source).toBe("LINEAR")
  })
})
