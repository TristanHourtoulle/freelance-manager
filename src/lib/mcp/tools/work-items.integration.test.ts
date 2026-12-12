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
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js"
import {
  createIsolatedSchema,
  dropIsolatedSchema,
  truncateAll,
  type IsolatedSchema,
} from "@/test/integration/db"
import {
  makeClient,
  makeInvoice,
  makeLinearMapping,
  makeProject,
  makeTask,
  makeUser,
} from "@/test/integration/factories"

let ctx: IsolatedSchema

const { rawRequest } = vi.hoisted(() => ({ rawRequest: vi.fn() }))

vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: vi.fn() } } }))
vi.mock("@/lib/db", () => ({
  get prisma() {
    return ctx.prisma
  },
}))
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}))
vi.mock("@/lib/activity", () => ({ deferActivityLog: vi.fn() }))
vi.mock("@/lib/mcp/audit", () => ({
  withMcpAudit: (_context: unknown, execute: () => Promise<unknown>) =>
    execute(),
}))
vi.mock("@/lib/encryption", () => ({
  decrypt: vi.fn(() => "fake-token"),
  encrypt: vi.fn(),
}))
vi.mock("@linear/sdk", () => ({
  LinearClient: vi.fn(function LinearClient() {
    return { client: { rawRequest } }
  }),
}))

import { createProject } from "@/lib/mcp/tools/projects-write"
import { createTask, setTaskStatus } from "@/lib/mcp/tools/tasks-write"
import { logTime } from "@/lib/mcp/tools/time-entries"
import { listProjects } from "@/lib/mcp/tools/projects"
import { listTasks, setTaskActualDays } from "@/lib/mcp/tools/tasks"
import { syncLinearTasks } from "@/lib/linear"

beforeAll(() => {
  ctx = createIsolatedSchema(inject("integrationPostgresUrl"), "work_items")
})

afterAll(async () => {
  await dropIsolatedSchema(ctx.prisma, ctx.schema)
})

beforeEach(async () => {
  await truncateAll(ctx.prisma, ctx.schema)
  rawRequest.mockReset()
})

function content<T>(result: CallToolResult): T {
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
  return result.structuredContent as T
}

interface ProjectOut {
  id: string
  key: string
  source: string
  created: boolean
  billable: boolean
  rate: number | null
}

interface TaskOut {
  id: string
  identifier: string | null
  billable: boolean
  status: string
  created: boolean
}

interface EntryOut {
  id: string
  taskActualDays: number | null
  created: boolean
}

async function seedClient() {
  const user = await makeUser(ctx.prisma)
  const client = await makeClient(ctx.prisma, { userId: user.id, rate: 500 })
  return { userId: user.id, clientId: client.id }
}

function projectArgs(
  clientId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    clientId,
    name: "Just Arrived",
    status: "ACTIVE" as const,
    billable: true,
    source: "REGIE" as const,
    externalRef: "regie:project:ja",
    repoUrl: null,
    ...overrides,
  }
}

function taskArgs(projectId: string, overrides: Record<string, unknown> = {}) {
  return {
    projectId,
    title: "Build the login page",
    status: "BACKLOG" as const,
    source: "REGIE" as const,
    externalRef: "regie:task:1",
    ...overrides,
  }
}

function entryArgs(overrides: Record<string, unknown> = {}) {
  return {
    hours: 4,
    note: "Login form and validation",
    date: "2026-12-12",
    externalRef: "regie:time:1",
    ...overrides,
  }
}

describe("create_project", () => {
  it("should create one project and return created=false on a replay", async () => {
    const { userId, clientId } = await seedClient()

    const first = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId, { rate: 650 })),
    )
    const replay = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId, { name: "Other" })),
    )

    expect(first).toMatchObject({
      created: true,
      source: "REGIE",
      key: "JA",
      rate: 650,
    })
    expect(replay).toMatchObject({ id: first.id, created: false })
    expect(await ctx.prisma.project.count()).toBe(1)
    const stored = await ctx.prisma.project.findUniqueOrThrow({
      where: { id: first.id },
    })
    expect(stored.linearProjectId).toBeNull()
    expect(stored.name).toBe("Just Arrived")
  })

  it("should create exactly one row when identical calls race", async () => {
    const { userId, clientId } = await seedClient()

    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        createProject(userId, projectArgs(clientId)),
      ),
    )

    const outs = results.map((r) => content<ProjectOut>(r))
    expect(new Set(outs.map((o) => o.id)).size).toBe(1)
    expect(outs.filter((o) => o.created)).toHaveLength(1)
    expect(await ctx.prisma.project.count()).toBe(1)
  })

  it("should refuse a client that belongs to another user", async () => {
    const { clientId } = await seedClient()
    const other = await makeUser(ctx.prisma)

    const result = await createProject(other.id, projectArgs(clientId))

    expect(result.isError).toBe(true)
    expect(await ctx.prisma.project.count()).toBe(0)
  })
})

describe("create_task", () => {
  it("should inherit a non-billable project and stay valid for billability rules", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId, { billable: false })),
    )

    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )

    expect(task).toMatchObject({
      billable: false,
      identifier: "JA-R1",
      created: true,
    })
    const stored = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    })
    expect(stored.nonBillableReason).toBe("NON_BILLED_WORK")
    expect(stored.linearIssueId).toBeNull()
    expect(stored.source).toBe("REGIE")
    expect(stored.clientId).toBe(clientId)
  })

  it("should number identifiers per project and return created=false on a replay", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )

    await createTask(userId, taskArgs(project.id))
    const second = content<TaskOut>(
      await createTask(
        userId,
        taskArgs(project.id, { externalRef: "regie:task:2" }),
      ),
    )
    const replay = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )

    expect(second.identifier).toBe("JA-R2")
    expect(replay.created).toBe(false)
    expect(await ctx.prisma.task.count()).toBe(2)
  })

  it("should give distinct identifiers to tasks created concurrently", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        createTask(
          userId,
          taskArgs(project.id, { externalRef: `regie:task:c${i}` }),
        ),
      ),
    )

    const identifiers = results.map((r) => content<TaskOut>(r).identifier)
    expect(new Set(identifiers).size).toBe(5)
    expect(identifiers.every((id) => /^JA-R\d+$/.test(id ?? ""))).toBe(true)
  })

  it("should never reuse an identifier already taken by a Linear issue", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    await makeTask(ctx.prisma, {
      userId,
      clientId,
      projectId: project.id,
      linearIdentifier: "JA-1",
    })

    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )

    expect(task.identifier).toBe("JA-R1")
  })

  it("should refuse a project that belongs to another user", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const other = await makeUser(ctx.prisma)

    const result = await createTask(other.id, taskArgs(project.id))

    expect(result.isError).toBe(true)
  })
})

describe("project billing override check", () => {
  it("should refuse a stored mode override without its own price", async () => {
    const { userId, clientId } = await seedClient()

    await expect(
      ctx.prisma.project.create({
        data: {
          userId,
          clientId,
          name: "Broken",
          key: "BR",
          source: "MANUAL",
          externalRef: "manual:broken",
          billingMode: "HOURLY",
        },
      }),
    ).rejects.toThrow()
  })
})

describe("log_time", () => {
  it("should add hours / 8 to actualDays and never twice on a replay", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )

    const first = content<EntryOut>(
      await logTime(userId, entryArgs({ taskId: task.id })),
    )
    const replay = content<EntryOut>(
      await logTime(userId, entryArgs({ taskId: task.id, hours: 9 })),
    )

    expect(first).toMatchObject({ created: true, taskActualDays: 0.5 })
    expect(replay).toMatchObject({
      id: first.id,
      created: false,
      taskActualDays: 0.5,
    })
    expect(await ctx.prisma.timeEntry.count()).toBe(1)
  })

  it("should find the task by its externalRef and use the project's hours per day", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId, { hoursPerDay: 7 })),
    )
    await createTask(userId, taskArgs(project.id))

    await logTime(
      userId,
      entryArgs({ taskExternalRef: "regie:task:1", hours: 7 }),
    )
    const second = content<EntryOut>(
      await logTime(
        userId,
        entryArgs({
          taskExternalRef: "regie:task:1",
          hours: 3.5,
          externalRef: "regie:time:2",
        }),
      ),
    )

    expect(second.taskActualDays).toBe(1.5)
  })

  it("should increment actualDays once when identical calls race", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )

    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        logTime(userId, entryArgs({ taskId: task.id, hours: 8 })),
      ),
    )

    const outs = results.map((r) => content<EntryOut>(r))
    expect(outs.filter((o) => o.created)).toHaveLength(1)
    expect(await ctx.prisma.timeEntry.count()).toBe(1)
    const stored = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    })
    expect(Number(stored.actualDays)).toBe(1)
  })

  it("should make eight one-hour entries exactly one day", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )

    for (let i = 0; i < 8; i++) {
      await logTime(
        userId,
        entryArgs({
          taskId: task.id,
          hours: 1,
          externalRef: `regie:time:h${i}`,
        }),
      )
    }

    const stored = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    })
    expect(Number(stored.actualDays)).toBe(1)
  })

  it("should bill exactly the logged hours on an HOURLY project, whatever its hours per day", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(
        userId,
        projectArgs(clientId, {
          billingMode: "HOURLY",
          rate: 90,
          hoursPerDay: 7,
        }),
      ),
    )
    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )

    const one = content<EntryOut>(
      await logTime(userId, entryArgs({ taskId: task.id, hours: 1 })),
    )
    const seven = content<EntryOut>(
      await logTime(
        userId,
        entryArgs({ taskId: task.id, hours: 6, externalRef: "regie:time:2" }),
      ),
    )

    expect((one.taskActualDays ?? 0) * 8).toBe(1)
    expect((seven.taskActualDays ?? 0) * 8).toBe(7)
  })

  it("should count every entry when different entries race", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )

    await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        logTime(
          userId,
          entryArgs({
            taskId: task.id,
            hours: 2,
            externalRef: `regie:time:r${i}`,
          }),
        ),
      ),
    )

    const stored = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    })
    expect(Number(stored.actualDays)).toBe(1)
  })

  it("should refuse a Linear task", async () => {
    const { userId, clientId } = await seedClient()
    const project = await makeProject(ctx.prisma, { userId, clientId })
    const task = await makeTask(ctx.prisma, {
      userId,
      clientId,
      projectId: project.id,
    })

    const result = await logTime(userId, entryArgs({ taskId: task.id }))

    expect(result.isError).toBe(true)
    expect(await ctx.prisma.timeEntry.count()).toBe(0)
  })

  it("should refuse an invoiced task", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )
    const invoice = await makeInvoice(ctx.prisma, { userId, clientId })
    await ctx.prisma.task.update({
      where: { id: task.id },
      data: { invoiceId: invoice.id, status: "DONE" },
    })

    const result = await logTime(userId, entryArgs({ taskId: task.id }))

    expect(result.isError).toBe(true)
    expect(await ctx.prisma.timeEntry.count()).toBe(0)
  })

  it("should refuse a task whose actualDays was set by hand", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )
    await setTaskActualDays(userId, { taskId: task.id, actualDays: 3 })

    const result = await logTime(userId, entryArgs({ taskId: task.id }))

    expect(result.isError).toBe(true)
    const stored = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    })
    expect(Number(stored.actualDays)).toBe(3)
  })

  it("should return the estimate next to the logged days", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id, { estimateDays: 2 })),
    )

    const entry = content<EntryOut & { taskEstimate: number | null }>(
      await logTime(userId, entryArgs({ taskId: task.id, hours: 4 })),
    )

    expect(entry).toMatchObject({ taskActualDays: 0.5, taskEstimate: 2 })
  })

  it("should refuse a task of another user", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )
    const other = await makeUser(ctx.prisma)

    const result = await logTime(other.id, entryArgs({ taskId: task.id }))

    expect(result.isError).toBe(true)
    expect(await ctx.prisma.timeEntry.count()).toBe(0)
  })
})

describe("set_task_actual_days", () => {
  it("should refuse a task that has logged time, so history and actualDays agree", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )
    await logTime(userId, entryArgs({ taskId: task.id, hours: 4 }))

    const result = await setTaskActualDays(userId, {
      taskId: task.id,
      actualDays: 5,
    })

    expect(result.isError).toBe(true)
    const stored = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    })
    expect(Number(stored.actualDays)).toBe(0.5)
  })
})

describe("set_task_status", () => {
  it("should move a Régie task to PENDING_INVOICE with a completion date", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const task = content<TaskOut>(
      await createTask(userId, taskArgs(project.id)),
    )

    const out = content<{ status: string; completedAt: string | null }>(
      await setTaskStatus(userId, {
        taskId: task.id,
        status: "PENDING_INVOICE",
      }),
    )

    expect(out.status).toBe("PENDING_INVOICE")
    expect(out.completedAt).not.toBeNull()
  })

  it("should refuse a Linear task", async () => {
    const { userId, clientId } = await seedClient()
    const project = await makeProject(ctx.prisma, { userId, clientId })
    const task = await makeTask(ctx.prisma, {
      userId,
      clientId,
      projectId: project.id,
      status: "BACKLOG",
    })

    const result = await setTaskStatus(userId, {
      taskId: task.id,
      status: "PENDING_INVOICE",
    })

    expect(result.isError).toBe(true)
    const stored = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    })
    expect(stored.status).toBe("BACKLOG")
  })
})

describe("read tools", () => {
  it("should expose source and externalRef and filter on them", async () => {
    const { userId, clientId } = await seedClient()
    const project = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    await createTask(userId, taskArgs(project.id))
    const linearProject = await makeProject(ctx.prisma, { userId, clientId })
    await makeTask(ctx.prisma, {
      userId,
      clientId,
      projectId: linearProject.id,
    })

    const projects = content<{
      data: { source: string; externalRef: string | null }[]
    }>(
      await listProjects(userId, {
        limit: 25,
        fetchAll: false,
        externalRef: "regie:project:ja",
      }),
    )
    const tasks = content<{
      data: { source: string; externalRef: string | null }[]
    }>(await listTasks(userId, { limit: 25, fetchAll: false, source: "REGIE" }))

    expect(projects.data).toEqual([
      expect.objectContaining({
        source: "REGIE",
        externalRef: "regie:project:ja",
      }),
    ])
    expect(tasks.data).toEqual([
      expect.objectContaining({ source: "REGIE", externalRef: "regie:task:1" }),
    ])
  })
})

describe("Linear sync isolation", () => {
  it("should never touch Régie projects and tasks", async () => {
    const { userId, clientId } = await seedClient()
    await ctx.prisma.userSettings.create({
      data: {
        userId,
        linearApiTokenEncrypted: new Uint8Array([1]),
        linearApiTokenIv: new Uint8Array([2]),
        linearApiTokenKeyVersion: 1,
      },
    })
    await makeLinearMapping(ctx.prisma, { clientId, linearProjectId: "lp-1" })
    const regieProject = content<ProjectOut>(
      await createProject(userId, projectArgs(clientId)),
    )
    const regieTask = content<TaskOut>(
      await createTask(userId, taskArgs(regieProject.id)),
    )
    await setTaskStatus(userId, { taskId: regieTask.id, status: "IN_PROGRESS" })
    const before = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: regieTask.id },
    })
    rawRequest.mockResolvedValue({
      status: 200,
      data: {
        issues: {
          nodes: [
            {
              id: "issue-1",
              identifier: "TRI-1",
              url: null,
              title: "Linear task",
              description: null,
              priority: 0,
              estimate: 2,
              completedAt: null,
              dueDate: null,
              createdAt: null,
              updatedAt: null,
              state: { name: "Todo", type: "unstarted" },
              team: { id: "team-1", key: "TRI" },
              project: {
                id: "lp-1",
                name: "Alpha",
                description: null,
                state: "started",
                createdAt: null,
                startDate: null,
                targetDate: null,
              },
            },
          ],
        },
      },
    })

    await syncLinearTasks(userId, async () => {})
    await syncLinearTasks(userId, async () => {})

    const after = await ctx.prisma.task.findUniqueOrThrow({
      where: { id: regieTask.id },
    })
    expect(after).toEqual(before)
    expect(
      await ctx.prisma.project.count({ where: { id: regieProject.id } }),
    ).toBe(1)
    const linearTasks = await ctx.prisma.task.findMany({
      where: { source: "LINEAR" },
    })
    expect(linearTasks).toHaveLength(1)
    expect(linearTasks[0]!.linearIssueId).toBe("issue-1")
    expect(await ctx.prisma.project.count()).toBe(2)
  })
})
