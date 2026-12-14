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
  ctx = createIsolatedSchema(inject("integrationPostgresUrl"), "task_labels")
})

afterAll(async () => {
  await dropIsolatedSchema(ctx.prisma, ctx.schema)
})

beforeEach(async () => {
  delete process.env.NEXT_PUBLIC_APP_URL
  await truncateAll(ctx.prisma, ctx.schema)
  currentUser = await makeUser(ctx.prisma)
})

function putRequest(taskId: string, body: unknown): Request {
  return new Request(`http://localhost/api/tasks/${taskId}/labels`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
}

async function setup(source: "LINEAR" | "REGIE" | "MANUAL" = "MANUAL") {
  const client = await makeClient(ctx.prisma, { userId: currentUser.id })
  const project = await makeProject(ctx.prisma, {
    userId: currentUser.id,
    clientId: client.id,
  })
  const task = await makeTask(ctx.prisma, {
    userId: currentUser.id,
    clientId: client.id,
    projectId: project.id,
    source,
  })
  return { client, project, task }
}

function makeLabel(userId: string, name: string, color = "#22c55e") {
  return ctx.prisma.label.create({ data: { userId, name, color } })
}

async function callPut(taskId: string, body: unknown) {
  const { PUT } = await import("./route")
  return PUT(putRequest(taskId, body), {
    params: Promise.resolve({ id: taskId }),
  })
}

describe("PUT /api/tasks/[id]/labels (integration)", () => {
  it("should replace the label set and return the task with labels sorted by name", async () => {
    const { task } = await setup()
    const bug = await makeLabel(currentUser.id, "bug")
    const alpha = await makeLabel(currentUser.id, "alpha")
    const other = await makeLabel(currentUser.id, "other")
    await ctx.prisma.taskLabel.create({
      data: { taskId: task.id, labelId: other.id },
    })

    const res = await callPut(task.id, { labelIds: [bug.id, alpha.id] })
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.labels.map((l: { name: string }) => l.name)).toEqual([
      "alpha",
      "bug",
    ])
    const links = await ctx.prisma.taskLabel.findMany({
      where: { taskId: task.id },
    })
    expect(links.map((l) => l.labelId).toSorted()).toEqual(
      [bug.id, alpha.id].toSorted(),
    )
  })

  it("should remove every label when labelIds is empty", async () => {
    const { task } = await setup()
    const bug = await makeLabel(currentUser.id, "bug")
    await ctx.prisma.taskLabel.create({
      data: { taskId: task.id, labelId: bug.id },
    })

    const res = await callPut(task.id, { labelIds: [] })

    expect(res.status).toBe(200)
    expect((await res.json()).labels).toEqual([])
    expect(await ctx.prisma.taskLabel.count({ where: { taskId: task.id } })).toBe(
      0,
    )
    expect(await ctx.prisma.label.count()).toBe(1)
  })

  it("should label a LINEAR task without modifying its Task row", async () => {
    const { task } = await setup("LINEAR")
    const bug = await makeLabel(currentUser.id, "bug")
    const before = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    })

    const res = await callPut(task.id, { labelIds: [bug.id] })

    expect(res.status).toBe(200)
    const after = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    })
    expect(after).toEqual(before)
  })

  it("should answer 404 and change nothing when a label belongs to another user", async () => {
    const { task } = await setup()
    const mine = await makeLabel(currentUser.id, "mine")
    const stranger = await makeUser(ctx.prisma)
    const foreign = await makeLabel(stranger.id, "foreign")
    await ctx.prisma.taskLabel.create({
      data: { taskId: task.id, labelId: mine.id },
    })

    const res = await callPut(task.id, { labelIds: [foreign.id] })

    expect(res.status).toBe(404)
    const links = await ctx.prisma.taskLabel.findMany({
      where: { taskId: task.id },
    })
    expect(links.map((l) => l.labelId)).toEqual([mine.id])
  })

  it("should answer 404 for an unknown label and for another user's task", async () => {
    const { task } = await setup()
    const unknown = await callPut(task.id, { labelIds: ["nope"] })
    expect(unknown.status).toBe(404)

    const stranger = await makeUser(ctx.prisma)
    currentUser = stranger
    const foreignTask = await callPut(task.id, { labelIds: [] })
    expect(foreignTask.status).toBe(404)
  })

  it("should answer 400 on an invalid body", async () => {
    const { task } = await setup()

    const res = await callPut(task.id, { labelIds: "bug" })

    expect(res.status).toBe(400)
  })
})
