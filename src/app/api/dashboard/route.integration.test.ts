import {
  afterAll,
  afterEach,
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
  makeInvoiceWithClaimedLateFee,
  makePayment,
  makeUser,
  makeUserSettings,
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
  ctx = createIsolatedSchema(inject("integrationPostgresUrl"), "dashboard")
  delete process.env.NEXT_PUBLIC_APP_URL
})

afterAll(async () => {
  await dropIsolatedSchema(ctx.prisma, ctx.schema)
})

beforeEach(async () => {
  await truncateAll(ctx.prisma, ctx.schema)
  currentUser = await makeUser(ctx.prisma)
})

interface DashboardResponse {
  kpi: {
    outstanding: number
    overdueAmount: number
    overdueCount: number
    lateFeeAccrued: number
  }
  overdue: { id: string; total: number }[]
}

describe("GET /api/dashboard (integration)", () => {
  it("folds a claimed, unpaid penalty into overdueAmount and lateFeeAccrued (select-completeness)", async () => {
    const client = await makeClient(ctx.prisma, { userId: currentUser.id })
    await makeInvoiceWithClaimedLateFee(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
    })

    const { GET } = await import("./route")
    const res = await GET()
    const body = (await res.json()) as DashboardResponse

    expect(res.status).toBe(200)
    expect(body.kpi.overdueCount).toBe(1)
    expect(body.kpi.overdueAmount).toBe(45)
    expect(body.kpi.outstanding).toBe(45)
    expect(body.kpi.lateFeeAccrued).toBeGreaterThan(0)
  })

  it("also queues a relance for the overdue invoice it just read", async () => {
    const client = await makeClient(ctx.prisma, { userId: currentUser.id })
    const { invoice } = await makeInvoiceWithClaimedLateFee(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
    })

    const { GET } = await import("./route")
    await GET()

    const actions = await ctx.prisma.clientAction.findMany({
      where: { invoiceId: invoice.id, type: "RELANCE" },
    })
    expect(actions).toHaveLength(1)
  })

  it("honours a configured non-default late-fee annual rate rather than the 10% default", async () => {
    const client = await makeClient(ctx.prisma, { userId: currentUser.id })
    await makeInvoiceWithClaimedLateFee(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
    })

    const { GET } = await import("./route")
    const before = (await (await GET()).json()) as DashboardResponse

    await makeUserSettings(ctx.prisma, {
      userId: currentUser.id,
      lateFeeAnnualRate: 0.4,
      lateFeeFixedAmount: 40,
    })
    const after = (await (await GET()).json()) as DashboardResponse

    expect(after.kpi.lateFeeAccrued).toBeGreaterThan(before.kpi.lateFeeAccrued)
  })

  describe("goal block", () => {
    interface GoalResponse {
      goal: {
        target: number | null
        collected: number
        percent: number | null
        projected: number | null
        daysElapsed: number
        daysInMonth: number
      }
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] })
      vi.setSystemTime(new Date("2026-12-15T12:00:00.000Z"))
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    async function seedInvoice() {
      const client = await makeClient(ctx.prisma, { userId: currentUser.id })
      return makeInvoice(ctx.prisma, {
        userId: currentUser.id,
        clientId: client.id,
        total: 100000,
      })
    }

    async function pay(invoiceId: string, amount: number, paidAt: string) {
      await makePayment(ctx.prisma, {
        userId: currentUser.id,
        invoiceId,
        amount,
        paidAt: new Date(paidAt),
      })
    }

    async function getGoal() {
      const { GET } = await import("./route")
      const body = (await (await GET()).json()) as GoalResponse
      return body.goal
    }

    it("should expose collected without target, percent or projected when no goal is set", async () => {
      const invoice = await seedInvoice()
      await pay(invoice.id, 10, "2026-12-03T10:00:00.000Z")

      const goal = await getGoal()

      expect(goal.target).toBeNull()
      expect(goal.percent).toBeNull()
      expect(goal.projected).toBeNull()
      expect(goal.collected).toBe(10)
      expect(goal.daysElapsed).toBe(15)
      expect(goal.daysInMonth).toBe(31)
    })

    it("should sum payments to the exact cent when a goal is set", async () => {
      await makeUserSettings(ctx.prisma, {
        userId: currentUser.id,
        monthlyRevenueGoal: 2000,
      })
      const invoice = await seedInvoice()
      await pay(invoice.id, 0.1, "2026-12-02T10:00:00.000Z")
      await pay(invoice.id, 0.2, "2026-12-05T10:00:00.000Z")
      await pay(invoice.id, 1234.56, "2026-12-09T10:00:00.000Z")

      const goal = await getGoal()

      expect(goal.target).toBe(2000)
      expect(goal.collected).toBe(1234.86)
      expect(goal.percent).toBe(61.7)
      expect(goal.projected).toBe(2552.04)
    })

    it("should exclude a payment made at 23:59:59 UTC on the last day of the previous month", async () => {
      const invoice = await seedInvoice()
      await pay(invoice.id, 500, "2026-11-30T23:59:59.000Z")
      await pay(invoice.id, 7, "2026-12-10T10:00:00.000Z")

      expect((await getGoal()).collected).toBe(7)
    })

    it("should include a payment made at 00:00:00 UTC on the first day of the month", async () => {
      const invoice = await seedInvoice()
      await pay(invoice.id, 42.42, "2026-12-01T00:00:00.000Z")

      expect((await getGoal()).collected).toBe(42.42)
    })

    it("should report a percent above 100 when the goal is exceeded", async () => {
      await makeUserSettings(ctx.prisma, {
        userId: currentUser.id,
        monthlyRevenueGoal: 1000,
      })
      const invoice = await seedInvoice()
      await pay(invoice.id, 2500, "2026-12-04T10:00:00.000Z")

      expect((await getGoal()).percent).toBe(250)
    })

    it("should ignore other users' payments and goals", async () => {
      const other = await makeUser(ctx.prisma)
      await makeUserSettings(ctx.prisma, {
        userId: other.id,
        monthlyRevenueGoal: 9999,
      })
      const otherClient = await makeClient(ctx.prisma, { userId: other.id })
      const otherInvoice = await makeInvoice(ctx.prisma, {
        userId: other.id,
        clientId: otherClient.id,
      })
      await makePayment(ctx.prisma, {
        userId: other.id,
        invoiceId: otherInvoice.id,
        amount: 800,
        paidAt: new Date("2026-12-05T10:00:00.000Z"),
      })

      const goal = await getGoal()

      expect(goal.target).toBeNull()
      expect(goal.collected).toBe(0)
    })
  })

  it("never mixes another user's invoices into the current user's KPIs", async () => {
    const other = await makeUser(ctx.prisma)
    const otherClient = await makeClient(ctx.prisma, { userId: other.id })
    await makeInvoiceWithClaimedLateFee(ctx.prisma, {
      userId: other.id,
      clientId: otherClient.id,
    })

    const { GET } = await import("./route")
    const res = await GET()
    const body = (await res.json()) as DashboardResponse

    expect(res.status).toBe(200)
    expect(body.kpi.overdueCount).toBe(0)
    expect(body.kpi.outstanding).toBe(0)
    expect(body.overdue).toHaveLength(0)
  })
})
