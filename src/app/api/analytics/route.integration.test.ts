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
  makeAnchorCaseInvoice,
  makeClient,
  makeInvoice,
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
  ctx = createIsolatedSchema(inject("integrationPostgresUrl"), "analytics")
  delete process.env.NEXT_PUBLIC_APP_URL
})

afterAll(async () => {
  await dropIsolatedSchema(ctx.prisma, ctx.schema)
})

beforeEach(async () => {
  await truncateAll(ctx.prisma, ctx.schema)
  currentUser = await makeUser(ctx.prisma)
})

function getRequest(qs = ""): Request {
  return new Request(`http://localhost/api/analytics${qs}`)
}

interface AnalyticsResponse {
  kpi: { paidCount: number; totalRevenue: number }
  byClient: { client: { id: string }; revenue: number }[]
}

describe("GET /api/analytics (integration)", () => {
  /**
   * TRI-1218 regression: `monthBuckets` used to be built from a
   * locally-constructed `Date` (`new Date(y, m, 1)`) read back through a UTC
   * ISO string, which shifted every bucket's key back a month under a
   * positive server UTC offset (this sandbox runs at UTC+2) — the current
   * month's payments (here, the anchor case's final two, 2026-09-02 and
   * 2026-09-04) never landed in `totalRevenue`. `buildMonthlyBuckets`
   * (`@/domain/analytics/month-buckets`) now derives every boundary from the
   * UTC calendar, so `kpi.totalRevenue` is asserted here alongside
   * `byClient[].revenue` (which sums `payments` with no date-bucketing and
   * was never affected).
   */
  it("counts the anchor case's five settling payments as per-client revenue for a fully paid invoice", async () => {
    const client = await makeClient(ctx.prisma, { userId: currentUser.id })
    await makeAnchorCaseInvoice(ctx.prisma, {
      userId: currentUser.id,
      clientId: client.id,
    })

    const { GET } = await import("./route")
    const res = await GET(getRequest())
    const body = (await res.json()) as AnalyticsResponse

    expect(res.status).toBe(200)
    expect(body.kpi.paidCount).toBe(1)
    expect(body.byClient[0]?.revenue).toBeCloseTo(5504.94, 2)
    expect(body.kpi.totalRevenue).toBeCloseTo(5504.94, 2)
  })

  describe("goalTarget and monthly paid series", () => {
    interface GoalAnalyticsResponse {
      goalTarget: number | null
      months: { label: string; paid: number; isCurrent: boolean }[]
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

    async function getBody() {
      const { GET } = await import("./route")
      return (await (await GET(getRequest())).json()) as GoalAnalyticsResponse
    }

    it("should return goalTarget null when no goal is set", async () => {
      const body = await getBody()

      expect(body.goalTarget).toBeNull()
      expect(body.months).toHaveLength(12)
    })

    it("should return goalTarget in euros alongside 12 months", async () => {
      await makeUserSettings(ctx.prisma, {
        userId: currentUser.id,
        monthlyRevenueGoal: 4500.5,
      })

      const body = await getBody()

      expect(body.goalTarget).toBe(4500.5)
      expect(body.months).toHaveLength(12)
      expect(body.months.at(-1)?.isCurrent).toBe(true)
    })

    it("should sum a month's payments to the exact cent", async () => {
      const invoice = await seedInvoice()
      await pay(invoice.id, 0.1, "2026-12-02T10:00:00.000Z")
      await pay(invoice.id, 0.2, "2026-12-05T10:00:00.000Z")
      await pay(invoice.id, 1234.56, "2026-12-09T10:00:00.000Z")

      const body = await getBody()

      expect(body.months.at(-1)?.paid).toBe(1234.86)
    })

    it("should assign boundary payments to the right UTC month", async () => {
      const invoice = await seedInvoice()
      await pay(invoice.id, 500, "2026-11-30T23:59:59.000Z")
      await pay(invoice.id, 7, "2026-12-01T00:00:00.000Z")

      const body = await getBody()

      expect(body.months.at(-1)?.paid).toBe(7)
      expect(body.months.at(-2)?.paid).toBe(500)
    })

    it("should keep the oldest month of the 12 and drop the one before", async () => {
      const invoice = await seedInvoice()
      await pay(invoice.id, 30, "2026-01-01T00:00:00.000Z")
      await pay(invoice.id, 999, "2025-12-31T23:59:59.000Z")

      const body = await getBody()

      expect(body.months[0]?.paid).toBe(30)
    })

    it("should ignore other users' payments and goal", async () => {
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

      const body = await getBody()

      expect(body.goalTarget).toBeNull()
      expect(body.months.every((m) => m.paid === 0)).toBe(true)
    })
  })

  it("never mixes another user's invoices into the current user's analytics", async () => {
    const other = await makeUser(ctx.prisma)
    const otherClient = await makeClient(ctx.prisma, { userId: other.id })
    await makeAnchorCaseInvoice(ctx.prisma, {
      userId: other.id,
      clientId: otherClient.id,
    })

    const { GET } = await import("./route")
    const res = await GET(getRequest())
    const body = (await res.json()) as AnalyticsResponse

    expect(res.status).toBe(200)
    expect(body.kpi.paidCount).toBe(0)
    expect(body.kpi.totalRevenue).toBe(0)
    expect(body.byClient).toHaveLength(0)
  })
})
