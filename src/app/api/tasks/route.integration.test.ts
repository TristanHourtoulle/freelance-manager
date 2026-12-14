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
