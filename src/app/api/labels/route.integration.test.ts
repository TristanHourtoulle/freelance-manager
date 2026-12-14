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
vi.mock("@/lib/db", () => ({
  get prisma() {
    return ctx.prisma
  },
}))

beforeAll(() => {
  ctx = createIsolatedSchema(inject("integrationPostgresUrl"), "labels")
  delete process.env.NEXT_PUBLIC_APP_URL
})

afterAll(async () => {
  await dropIsolatedSchema(ctx.prisma, ctx.schema)
})

beforeEach(async () => {
  await truncateAll(ctx.prisma, ctx.schema)
  currentUser = await makeUser(ctx.prisma)
})

function json(method: string, body?: unknown): Request {
  return new Request("http://localhost/api/labels", {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

function idParams(id: string) {
  return { params: Promise.resolve({ id }) }
}

async function createViaApi(name: string, color = "#ef4444") {
  const { POST } = await import("./route")
  const response = await POST(json("POST", { name, color }))
  return { response, body: await response.json() }
}

describe("/api/labels (integration)", () => {
  it("should create a trimmed, lowercased label and list it with taskCount 0", async () => {
    const { response, body } = await createViaApi("  Bug  ", "#EF4444")

    expect(response.status).toBe(201)
    expect(body).toMatchObject({
      name: "Bug",
      color: "#ef4444",
      taskCount: 0,
    })

    const { GET } = await import("./route")
    const list = await (await GET()).json()
    expect(list.data).toHaveLength(1)
  })

  it("should return 409 when creating a duplicate name", async () => {
    await createViaApi("Bug")
    const { response } = await createViaApi("Bug")
    expect(response.status).toBe(409)
  })

  it("should allow the same name for two different users", async () => {
    await createViaApi("Bug")
    currentUser = await makeUser(ctx.prisma)
    const { response } = await createViaApi("Bug")
    expect(response.status).toBe(201)
  })

  it("should sort case-insensitively and hide other users' labels when listing", async () => {
    await createViaApi("beta")
    await createViaApi("Alpha")
    await createViaApi("Charlie")
    const other = await makeUser(ctx.prisma)
    await ctx.prisma.label.create({
      data: { userId: other.id, name: "Alien", color: "#000000" },
    })

    const { GET } = await import("./route")
    const list = await (await GET()).json()

    expect(list.data.map((l: { name: string }) => l.name)).toEqual([
      "Alpha",
      "beta",
      "Charlie",
    ])
  })

  it("should count exactly the tasks carrying each label", async () => {
    const client = await makeClient(ctx.prisma, { userId: currentUser.id })
    const project = await makeProject(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
    })
    const t1 = await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      projectId: project.id,
    })
    const t2 = await makeTask(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
      projectId: project.id,
    })
    const { body: bug } = await createViaApi("Bug")
    await createViaApi("Idle")
    await ctx.prisma.taskLabel.createMany({
      data: [
        { taskId: t1.id, labelId: bug.id },
        { taskId: t2.id, labelId: bug.id },
      ],
    })

    const { GET } = await import("./route")
    const list = await (await GET()).json()

    expect(
      Object.fromEntries(
        list.data.map((l: { name: string; taskCount: number }) => [
          l.name,
          l.taskCount,
        ]),
      ),
    ).toEqual({ Bug: 2, Idle: 0 })
  })

  describe("PATCH /api/labels/[id]", () => {
    it("should rename, recolor and return 409 on a name taken by another label", async () => {
      const { PATCH } = await import("./[id]/route")
      const { body: bug } = await createViaApi("Bug")
      await createViaApi("Feature")

      const renamed = await PATCH(
        json("PATCH", { name: " Defect ", color: "#00FF00" }),
        idParams(bug.id),
      )
      expect(renamed.status).toBe(200)
      expect(await renamed.json()).toMatchObject({
        name: "Defect",
        color: "#00ff00",
      })

      const clash = await PATCH(
        json("PATCH", { name: "Feature" }),
        idParams(bug.id),
      )
      expect(clash.status).toBe(409)
    })

    it("should accept renaming a label to its own current name", async () => {
      const { PATCH } = await import("./[id]/route")
      const { body: bug } = await createViaApi("Bug")

      const response = await PATCH(
        json("PATCH", { name: "Bug", color: "#111111" }),
        idParams(bug.id),
      )

      expect(response.status).toBe(200)
    })

    it("should return 404 for an unknown id and for another user's label", async () => {
      const { PATCH } = await import("./[id]/route")
      const other = await makeUser(ctx.prisma)
      const foreign = await ctx.prisma.label.create({
        data: { userId: other.id, name: "Theirs", color: "#000000" },
      })

      const unknown = await PATCH(
        json("PATCH", { name: "x" }),
        idParams("nope"),
      )
      const foreignResponse = await PATCH(
        json("PATCH", { name: "x" }),
        idParams(foreign.id),
      )

      expect(unknown.status).toBe(404)
      expect(foreignResponse.status).toBe(404)
      const untouched = await ctx.prisma.label.findUniqueOrThrow({
        where: { id: foreign.id },
      })
      expect(untouched.name).toBe("Theirs")
    })
  })

  describe("DELETE /api/labels/[id]", () => {
    it("should remove the task links but keep the tasks", async () => {
      const { DELETE } = await import("./[id]/route")
      const client = await makeClient(ctx.prisma, { userId: currentUser.id })
      const project = await makeProject(ctx.prisma, {
        userId: currentUser.id,
        clientId: client.id,
      })
      const task = await makeTask(ctx.prisma, {
        userId: currentUser.id,
        clientId: client.id,
        projectId: project.id,
      })
      const { body: bug } = await createViaApi("Bug")
      await ctx.prisma.taskLabel.create({
        data: { taskId: task.id, labelId: bug.id },
      })

      const response = await DELETE(json("DELETE"), idParams(bug.id))

      expect(response.status).toBe(204)
      expect(await ctx.prisma.label.count()).toBe(0)
      expect(await ctx.prisma.taskLabel.count()).toBe(0)
      expect(
        await ctx.prisma.task.findUnique({ where: { id: task.id } }),
      ).not.toBeNull()
    })

    it("should return 404 for another user's label and leave it in place", async () => {
      const { DELETE } = await import("./[id]/route")
      const other = await makeUser(ctx.prisma)
      const foreign = await ctx.prisma.label.create({
        data: { userId: other.id, name: "Theirs", color: "#000000" },
      })

      const response = await DELETE(json("DELETE"), idParams(foreign.id))

      expect(response.status).toBe(404)
      expect(await ctx.prisma.label.count()).toBe(1)
    })
  })
})
