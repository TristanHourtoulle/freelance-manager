import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { computeQuoteKpis } from "@/domain/quotes/kpis"
import { buildMonthlyBuckets } from "@/domain/analytics/month-buckets"

type InvoiceRow = {
  id: string
  clientId: string
  status: string
  paymentStatus: string
  issueDate: Date
  total: number
}
type PaymentRow = { invoiceId: string; amount: number; paidAt: Date }
type ClientRow = {
  id: string
  firstName: string
  lastName: string
  company: string | null
  color: string
  billingMode: string
  stage?: "LEAD" | "ACTIVE" | "DORMANT"
  category: "FREELANCE" | "STUDY" | "PERSONAL" | "SIDE_PROJECT"
}
type TaskRow = {
  id: string
  completedAt: Date | null
  status: string
  invoiceId: string | null
  clientId: string
  estimate: number | null
  actualDays: number | null
}
type MonthBucket = { month: Date; total: number }
type QuoteRow = {
  status: "DRAFT" | "SENT" | "ACCEPTED" | "REFUSED" | "EXPIRED"
  sentAt: Date | null
  decidedAt: Date | null
  total: number
}

type Dataset = {
  invoices: InvoiceRow[]
  payments: PaymentRow[]
  clients: ClientRow[]
  tasks: TaskRow[]
  quotes?: QuoteRow[]
  paidByMonth: MonthBucket[]
  issuedByMonth: MonthBucket[]
  monthlyRevenueGoal?: number | null
}

const findMany = vi.fn()
const queryRaw = vi.fn()
const userSettingsFindUnique = vi.fn()

vi.mock("@/lib/db", () => ({
  prisma: {
    invoice: { findMany: (...a: unknown[]) => findMany("invoice", ...a) },
    payment: { findMany: (...a: unknown[]) => findMany("payment", ...a) },
    client: { findMany: (...a: unknown[]) => findMany("client", ...a) },
    task: { findMany: (...a: unknown[]) => findMany("task", ...a) },
    quote: { findMany: (...a: unknown[]) => findMany("quote", ...a) },
    userSettings: {
      findUnique: (...a: unknown[]) => userSettingsFindUnique(...a),
    },
    $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) =>
      queryRaw(strings, ...values),
  },
}))

vi.mock("@/lib/api", async () => {
  const { NextResponse } = await import("next/server")
  return {
    getAuthUser: vi.fn(async () => ({
      id: "user-1",
      email: "u@example.com",
      name: "User",
    })),
    apiUnauthorized: () =>
      NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    apiServerError: (error: unknown) => {
      throw error
    },
    decimalToNumber: (d: number | null | undefined) =>
      d == null
        ? null
        : typeof d === "number"
          ? d
          : (d as { toNumber(): number }).toNumber(),
  }
})

/**
 * Parity oracle for the route's aggregation — but only partially. `byClient`,
 * `byType`, `weeks`, `heatmap`, `avgDelay`, `collectionRate`, and `quoteKpis`
 * are independently reimplemented here, so a divergence in the route is
 * genuinely caught. Month-bucket construction instead calls the real
 * `buildMonthlyBuckets` on both sides, so `totalRevenue`, `avgRevenue`,
 * `trend`, `avgInvoice`, `runRate`, and `months` are compared against
 * themselves and prove nothing about bucketing correctness. That coverage
 * lives in `month-buckets.test.ts`, including the non-UTC timezone
 * regression.
 */
function referenceAnalytics(
  data: Dataset,
  today: Date,
  months: number,
  rangeKey: string,
) {
  const { invoices, payments, clients, tasks, paidByMonth, issuedByMonth } =
    data

  const monthBuckets = buildMonthlyBuckets(
    today,
    months,
    paidByMonth,
    issuedByMonth,
  )

  const totalRevenue = monthBuckets.reduce((s, m) => s + m.paid, 0)
  const avgRevenue = months > 0 ? Math.round(totalRevenue / months) : 0
  const lastMonth = monthBuckets.at(-1)?.paid ?? 0
  const prevMonth = monthBuckets.at(-2)?.paid ?? lastMonth
  const trend =
    prevMonth > 0 ? Math.round(((lastMonth - prevMonth) / prevMonth) * 100) : 0

  const paidByInvoice = new Map<string, number>()
  for (const p of payments) {
    paidByInvoice.set(
      p.invoiceId,
      (paidByInvoice.get(p.invoiceId) ?? 0) + (p.amount ?? 0),
    )
  }
  const revByClient = new Map<string, number>()
  for (const inv of invoices) {
    const paid = paidByInvoice.get(inv.id) ?? 0
    if (paid > 0)
      revByClient.set(inv.clientId, (revByClient.get(inv.clientId) ?? 0) + paid)
  }
  const byClient = clients
    .map((c) => ({
      client: {
        id: c.id,
        firstName: c.firstName,
        lastName: c.lastName,
        company: c.company,
        color: c.color,
      },
      revenue: revByClient.get(c.id) ?? 0,
    }))
    .filter((x) => x.revenue > 0)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5)
    .map((x) => {
      const days = tasks.reduce((sum, t) => {
        if (t.clientId !== x.client.id) return sum
        const effort = t.actualDays != null ? t.actualDays : t.estimate
        return effort == null ? sum : sum + effort
      }, 0)
      return {
        ...x,
        days,
        effectiveRate: days > 0 ? Math.round(x.revenue / days) : null,
      }
    })

  const billingModeRev = { DAILY: 0, FIXED: 0, HOURLY: 0 }
  for (const c of clients) {
    const r = revByClient.get(c.id) ?? 0
    billingModeRev[c.billingMode as keyof typeof billingModeRev] += r
  }
  const byType = (
    [
      { type: "DAILY", revenue: billingModeRev.DAILY },
      { type: "FIXED", revenue: billingModeRev.FIXED },
      { type: "HOURLY", revenue: billingModeRev.HOURLY },
    ] as const
  ).filter((x) => x.revenue > 0)

  const weekCount = 12
  const weekMs = 7 * 24 * 60 * 60 * 1000
  const startOfWeek0 = new Date(today)
  startOfWeek0.setHours(0, 0, 0, 0)
  startOfWeek0.setDate(
    startOfWeek0.getDate() - ((startOfWeek0.getDay() + 6) % 7),
  )
  const weeks = []
  for (let i = weekCount - 1; i >= 0; i--) {
    const wStart = new Date(startOfWeek0.getTime() - i * weekMs)
    const wEnd = new Date(wStart.getTime() + weekMs)
    const done = tasks.filter(
      (t) => t.completedAt && t.completedAt >= wStart && t.completedAt < wEnd,
    ).length
    const invoiced = tasks.filter(
      (t) =>
        t.completedAt &&
        t.completedAt >= wStart &&
        t.completedAt < wEnd &&
        t.invoiceId,
    ).length
    const w = new Date(wStart)
    const oneJan = new Date(w.getFullYear(), 0, 1)
    const weekNum = Math.ceil(
      ((w.getTime() - oneJan.getTime()) / 86400000 + oneJan.getDay() + 1) / 7,
    )
    weeks.push({ label: `S${weekNum}`, done, invoiced })
  }

  const heatmap = []
  for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
    const row = []
    for (let i = weekCount - 1; i >= 0; i--) {
      const wStart = new Date(startOfWeek0.getTime() - i * weekMs)
      const dayStart = new Date(wStart.getTime() + dayIdx * 24 * 60 * 60 * 1000)
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000)
      const count = tasks.filter(
        (t) =>
          t.completedAt && t.completedAt >= dayStart && t.completedAt < dayEnd,
      ).length
      row.push(count)
    }
    heatmap.push(row)
  }

  const fullyPaidInvoices = invoices.filter(
    (inv) => inv.paymentStatus === "PAID" || inv.paymentStatus === "OVERPAID",
  )
  const delays = fullyPaidInvoices
    .map((inv) => {
      const invPayments = payments.filter((p) => p.invoiceId === inv.id)
      if (!invPayments.length) return null
      const last = invPayments.reduce(
        (max, p) => (p.paidAt > max ? p.paidAt : max),
        invPayments[0]!.paidAt,
      )
      return Math.round(
        (last.getTime() - inv.issueDate.getTime()) / (1000 * 60 * 60 * 24),
      )
    })
    .filter((x): x is number => x !== null && x >= 0)
  const avgDelay =
    delays.length > 0
      ? Math.round(delays.reduce((s, d) => s + d, 0) / delays.length)
      : 0

  const sentCount = invoices.filter(
    (inv) =>
      inv.status === "SENT" &&
      (inv.paymentStatus === "UNPAID" ||
        inv.paymentStatus === "PARTIALLY_PAID"),
  ).length
  const collectionRate =
    fullyPaidInvoices.length + sentCount > 0
      ? Math.round(
          (fullyPaidInvoices.length / (fullyPaidInvoices.length + sentCount)) *
            100,
        )
      : 0

  const avgInvoice =
    fullyPaidInvoices.length > 0
      ? Math.round(totalRevenue / fullyPaidInvoices.length)
      : 0

  const quoteKpis = computeQuoteKpis(
    (data.quotes ?? []).map((q) => ({
      status: q.status,
      sentAt: q.sentAt?.toISOString() ?? null,
      decidedAt: q.decidedAt?.toISOString() ?? null,
      total: q.total,
    })),
  )

  return {
    range: rangeKey,
    months: monthBuckets,
    kpi: {
      totalRevenue,
      avgRevenue,
      trend,
      paidCount: fullyPaidInvoices.length,
      avgDelay,
      avgInvoice,
      collectionRate,
      winRate: quoteKpis.winRate,
      avgDecisionDays: quoteKpis.avgDecisionDays,
      runRate: avgRevenue * 12,
    },
    byClient,
    byType,
    weeks,
    heatmap,
  }
}

function buildDataset(): Dataset {
  const clients: ClientRow[] = [
    {
      id: "c1",
      firstName: "Ada",
      lastName: "Lovelace",
      company: "Analytical",
      color: "#123456",
      billingMode: "DAILY",
      category: "FREELANCE",
    },
    {
      id: "c2",
      firstName: "Alan",
      lastName: "Turing",
      company: null,
      color: "#abcdef",
      billingMode: "FIXED",
      category: "SIDE_PROJECT",
    },
    {
      id: "c3",
      firstName: "Grace",
      lastName: "Hopper",
      company: "Navy",
      color: "#0f0f0f",
      billingMode: "HOURLY",
      category: "FREELANCE",
    },
  ]
  const invoices: InvoiceRow[] = [
    {
      id: "i1",
      clientId: "c1",
      status: "PAID",
      paymentStatus: "PAID",
      issueDate: new Date(2026, 1, 1),
      total: 1200,
    },
    {
      id: "i2",
      clientId: "c2",
      status: "PAID",
      paymentStatus: "OVERPAID",
      issueDate: new Date(2026, 1, 10),
      total: 3000,
    },
    {
      id: "i3",
      clientId: "c3",
      status: "SENT",
      paymentStatus: "PARTIALLY_PAID",
      issueDate: new Date(2026, 2, 1),
      total: 800,
    },
    {
      id: "i4",
      clientId: "c1",
      status: "SENT",
      paymentStatus: "UNPAID",
      issueDate: new Date(2026, 2, 5),
      total: 500,
    },
    {
      id: "i5",
      clientId: "c2",
      status: "PAID",
      paymentStatus: "PAID",
      issueDate: new Date(2026, 0, 20),
      total: 0,
    },
  ]
  const payments: PaymentRow[] = [
    { invoiceId: "i1", amount: 600, paidAt: new Date(2026, 1, 15) },
    { invoiceId: "i1", amount: 600, paidAt: new Date(2026, 1, 20) },
    { invoiceId: "i2", amount: 3200, paidAt: new Date(2026, 1, 12) },
    { invoiceId: "i3", amount: 300, paidAt: new Date(2026, 2, 8) },
  ]
  const tasks: TaskRow[] = [
    {
      id: "t1",
      completedAt: new Date(2026, 2, 9),
      status: "done",
      invoiceId: "i1",
      clientId: "c1",
      estimate: 2,
      actualDays: 3,
    },
    {
      id: "t2",
      completedAt: new Date(2026, 2, 15),
      status: "done",
      invoiceId: null,
      clientId: "c1",
      estimate: 1,
      actualDays: null,
    },
    {
      id: "t3",
      completedAt: new Date(2026, 2, 2),
      status: "done",
      invoiceId: "i2",
      clientId: "c2",
      estimate: 4,
      actualDays: 0,
    },
    {
      id: "t4",
      completedAt: new Date(2026, 1, 10),
      status: "done",
      invoiceId: null,
      clientId: "c2",
      estimate: null,
      actualDays: null,
    },
    {
      id: "t5",
      completedAt: new Date(2026, 1, 10),
      status: "done",
      invoiceId: "i3",
      clientId: "c3",
      estimate: 1.5,
      actualDays: null,
    },
    {
      id: "t6",
      completedAt: new Date(2025, 5, 1),
      status: "done",
      invoiceId: null,
      clientId: "c1",
      estimate: 5,
      actualDays: 5,
    },
    {
      id: "t7",
      completedAt: null,
      status: "backlog",
      invoiceId: null,
      clientId: "c3",
      estimate: null,
      actualDays: null,
    },
  ]
  const paidByMonth: MonthBucket[] = [
    { month: new Date(Date.UTC(2026, 0, 1)), total: 0 },
    { month: new Date(Date.UTC(2026, 1, 1)), total: 4400 },
    { month: new Date(Date.UTC(2026, 2, 1)), total: 300 },
  ]
  const issuedByMonth: MonthBucket[] = [
    { month: new Date(Date.UTC(2026, 0, 1)), total: 0 },
    { month: new Date(Date.UTC(2026, 1, 1)), total: 4200 },
    { month: new Date(Date.UTC(2026, 2, 1)), total: 1300 },
  ]
  return {
    invoices,
    payments,
    clients,
    tasks,
    quotes: [],
    paidByMonth,
    issuedByMonth,
  }
}

function wireMocks(data: Dataset) {
  findMany.mockImplementation((model: string, args?: { where?: unknown }) => {
    switch (model) {
      case "invoice":
        return Promise.resolve(data.invoices)
      case "payment":
        return Promise.resolve(data.payments)
      case "client": {
        const where = (args?.where ?? {}) as { stage?: { not?: string } }
        if (where.stage?.not === "LEAD") {
          return Promise.resolve(data.clients.filter((c) => c.stage !== "LEAD"))
        }
        return Promise.resolve(data.clients)
      }
      case "task":
        return Promise.resolve(data.tasks)
      case "quote":
        return Promise.resolve(data.quotes ?? [])
      default:
        return Promise.resolve([])
    }
  })
  queryRaw.mockImplementation((strings: TemplateStringsArray) => {
    const sql = strings.join("")
    if (sql.includes("issueDate")) return Promise.resolve(data.issuedByMonth)
    return Promise.resolve(
      data.paidByMonth.map((row) => ({
        month: row.month,
        cents: BigInt(Math.round(row.total * 100)),
      })),
    )
  })
  userSettingsFindUnique.mockResolvedValue(
    data.monthlyRevenueGoal === undefined
      ? null
      : { monthlyRevenueGoal: data.monthlyRevenueGoal },
  )
}

describe("GET /api/analytics", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 2, 15, 12, 0, 0))
    findMany.mockReset()
    queryRaw.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("keeps every pre-existing field identical to the reference algorithm (12m)", async () => {
    const data = buildDataset()
    wireMocks(data)
    const { GET } = await import("./route")
    const res = await GET(
      new Request("http://localhost/api/analytics?range=12m"),
    )
    const body = await res.json()
    const expected = referenceAnalytics(
      data,
      new Date(2026, 2, 15, 12),
      12,
      "12m",
    )
    expect(body).toMatchObject(expected)
  })

  it("matches the reference algorithm for a 3m range", async () => {
    const data = buildDataset()
    wireMocks(data)
    const { GET } = await import("./route")
    const res = await GET(
      new Request("http://localhost/api/analytics?range=3m"),
    )
    const body = await res.json()
    const expected = referenceAnalytics(
      data,
      new Date(2026, 2, 15, 12),
      3,
      "3m",
    )
    expect(body).toMatchObject(expected)
  })

  it("should return goalTarget null when the user has no settings row", async () => {
    wireMocks(buildDataset())
    const { GET } = await import("./route")
    const body = await (
      await GET(new Request("http://localhost/api/analytics?range=12m"))
    ).json()
    expect(body.goalTarget).toBeNull()
  })

  it("should return goalTarget in euros and 12 months when a goal is set", async () => {
    wireMocks({ ...buildDataset(), monthlyRevenueGoal: 5000.5 })
    const { GET } = await import("./route")
    const body = await (
      await GET(new Request("http://localhost/api/analytics?range=12m"))
    ).json()
    expect(body.goalTarget).toBe(5000.5)
    expect(body.months).toHaveLength(12)
  })

  it("should anchor the payment query at the UTC start of the period", async () => {
    wireMocks(buildDataset())
    const { GET } = await import("./route")
    await GET(new Request("http://localhost/api/analytics?range=3m"))
    const paidCall = queryRaw.mock.calls.find(
      (c) => !(c[0] as TemplateStringsArray).join("").includes("issueDate"),
    )
    expect(paidCall?.[2]).toEqual(new Date(Date.UTC(2026, 0, 1)))
  })

  it("excludes LEAD clients from the revenue attribution query", async () => {
    const data = buildDataset()
    wireMocks(data)
    const { GET } = await import("./route")
    await GET(new Request("http://localhost/api/analytics?range=12m"))

    const clientCall = findMany.mock.calls.find((c) => c[0] === "client")
    expect(clientCall).toBeDefined()
    expect(
      (clientCall![1] as { where: Record<string, unknown> }).where,
    ).toEqual({
      userId: "user-1",
      archivedAt: null,
      stage: { not: "LEAD" },
    })
  })

  it("keeps a revenue-bearing LEAD out of byClient and byType", async () => {
    const data = buildDataset()
    data.clients.push({
      id: "c4",
      firstName: "Lea",
      lastName: "Prospect",
      company: "Lead SAS",
      color: "#999999",
      billingMode: "DAILY",
      category: "FREELANCE",
      stage: "LEAD",
    })
    data.invoices.push({
      id: "i6",
      clientId: "c4",
      status: "PAID",
      paymentStatus: "PAID",
      issueDate: new Date(2026, 1, 2),
      total: 9999,
    })
    data.payments.push({
      invoiceId: "i6",
      amount: 9999,
      paidAt: new Date(2026, 1, 3),
    })
    wireMocks(data)
    const { GET } = await import("./route")
    const res = await GET(
      new Request("http://localhost/api/analytics?range=12m"),
    )
    const body = await res.json()

    expect(
      body.byClient.some(
        (x: { client: { id: string } }) => x.client.id === "c4",
      ),
    ).toBe(false)
    const daily = body.byType.find((x: { type: string }) => x.type === "DAILY")
    expect(daily?.revenue ?? 0).toBe(1200)
  })

  it("exposes the payment collection rate as collectionRate", async () => {
    const data = buildDataset()
    wireMocks(data)
    const { GET } = await import("./route")
    const res = await GET(
      new Request("http://localhost/api/analytics?range=12m"),
    )
    const body = await res.json()
    expect(body.kpi.collectionRate).toBe(60)
    expect(body.kpi.conversion).toBeUndefined()
  })

  it("surfaces the quote win rate and decision delay in the KPI payload", async () => {
    const data = buildDataset()
    data.quotes = [
      {
        status: "ACCEPTED",
        sentAt: new Date(2026, 1, 1),
        decidedAt: new Date(2026, 1, 5),
        total: 4000,
      },
      {
        status: "REFUSED",
        sentAt: new Date(2026, 1, 1),
        decidedAt: new Date(2026, 1, 3),
        total: 1000,
      },
      {
        status: "SENT",
        sentAt: new Date(2026, 2, 1),
        decidedAt: null,
        total: 2500,
      },
    ]
    wireMocks(data)
    const { GET } = await import("./route")
    const res = await GET(
      new Request("http://localhost/api/analytics?range=12m"),
    )
    const body = await res.json()

    expect(body.kpi.winRate).toBe(50)
    expect(body.kpi.avgDecisionDays).toBe(3)
  })

  it("collapses multiple payments into one delay per invoice", async () => {
    const data = buildDataset()
    wireMocks(data)
    const { GET } = await import("./route")
    const res = await GET(
      new Request("http://localhost/api/analytics?range=12m"),
    )
    const body = await res.json()
    expect(body.kpi.paidCount).toBe(3)
    expect(body.kpi.avgDelay).toBeGreaterThan(0)
  })
})

/**
 * Build a dataset where each entry produces exactly one fully paid invoice of
 * the given amount for its own client, so revenue shares are trivial to assert.
 */
function revenueDataset(
  entries: readonly {
    revenue: number
    category?: ClientRow["category"]
    tasks?: { estimate: number | null; actualDays: number | null }[]
  }[],
): Dataset {
  const clients: ClientRow[] = []
  const invoices: InvoiceRow[] = []
  const payments: PaymentRow[] = []
  const tasks: TaskRow[] = []

  entries.forEach((entry, index) => {
    const id = `c${index + 1}`
    clients.push({
      id,
      firstName: `First${index}`,
      lastName: `Last${index}`,
      company: null,
      color: "#000000",
      billingMode: "DAILY",
      category: entry.category ?? "FREELANCE",
    })
    invoices.push({
      id: `i${index + 1}`,
      clientId: id,
      status: "PAID",
      paymentStatus: "PAID",
      issueDate: new Date(2026, 1, 1),
      total: entry.revenue,
    })
    payments.push({
      invoiceId: `i${index + 1}`,
      amount: entry.revenue,
      paidAt: new Date(2026, 1, 10),
    })
    ;(entry.tasks ?? []).forEach((t, ti) => {
      tasks.push({
        id: `t${index + 1}-${ti}`,
        completedAt: new Date(2026, 2, 10),
        status: "done",
        invoiceId: null,
        clientId: id,
        estimate: t.estimate,
        actualDays: t.actualDays,
      })
    })
  })

  return {
    invoices,
    payments,
    clients,
    tasks,
    paidByMonth: [],
    issuedByMonth: [],
  }
}

async function getBody(range = "12m") {
  const { GET } = await import("./route")
  const res = await GET(
    new Request(`http://localhost/api/analytics?range=${range}`),
  )
  return res.json()
}

describe("GET /api/analytics steering signals", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 2, 15, 12, 0, 0))
    findMany.mockReset()
    queryRaw.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("computes the client shares over every client, not over the top 5", async () => {
    wireMocks(
      revenueDataset([
        { revenue: 100 },
        { revenue: 50 },
        { revenue: 30 },
        { revenue: 20 },
        { revenue: 10 },
        { revenue: 5 },
      ]),
    )

    const body = await getBody()

    expect(body.byClient).toHaveLength(5)
    expect(body.concentration.totalRevenue).toBe(215)
    expect(body.byClient[0].revenueShare).toBe(100 / 215)
    expect(body.byClient[0].revenueShare).not.toBe(100 / 210)
  })

  it("flags a dominant client as a danger-level concentration", async () => {
    wireMocks(
      revenueDataset([{ revenue: 60 }, { revenue: 30 }, { revenue: 10 }]),
    )

    const body = await getBody()

    expect(body.concentration.topClientShare).toBeCloseTo(0.6)
    expect(body.concentration.level).toBe("danger")
    expect(body.concentration.topThreeShare).toBe(1)
  })

  it("returns null shares rather than NaN when no revenue was collected", async () => {
    wireMocks(revenueDataset([{ revenue: 0 }, { revenue: 0 }]))

    const body = await getBody()

    expect(body.byClient).toHaveLength(0)
    expect(body.concentration.topClientShare).toBeNull()
    expect(body.concentration.topThreeShare).toBeNull()
    expect(body.concentration.level).toBe("ok")
    expect(body.categoryMix.nonFreelanceDaysShare).toBeNull()
  })

  it("counts only tasks carrying both effort columns and gates a thin sample", async () => {
    wireMocks(
      revenueDataset([
        {
          revenue: 1000,
          tasks: [
            { estimate: 2, actualDays: 3 },
            { estimate: 2, actualDays: 3 },
            { estimate: 1, actualDays: 1 },
            { estimate: 4, actualDays: null },
            { estimate: null, actualDays: 2 },
          ],
        },
      ]),
    )

    const body = await getBody()

    expect(body.estimateAccuracy.overall.n).toBe(3)
    expect(body.estimateAccuracy.overall.reliable).toBe(false)
    expect(body.estimateAccuracy.overall.coverage).toBe(0.6)
    expect(body.estimateAccuracy.byBillingMode.DAILY.n).toBe(3)
    expect(body.estimateAccuracy.byBillingMode.FIXED).toMatchObject({
      ratio: null,
      n: 0,
      reliable: false,
    })
    expect(body.estimateAccuracy.byClient["c1"].n).toBe(3)
  })

  it("splits the effort mix by client category", async () => {
    wireMocks(
      revenueDataset([
        {
          revenue: 1000,
          category: "FREELANCE",
          tasks: [{ estimate: 6, actualDays: null }],
        },
        {
          revenue: 0,
          category: "SIDE_PROJECT",
          tasks: [{ estimate: 4, actualDays: null }],
        },
      ]),
    )

    const body = await getBody()

    expect(body.categoryMix.totalDays).toBe(10)
    expect(body.categoryMix.nonFreelanceDaysShare).toBe(0.4)
    expect(body.categoryMix.rows).toEqual([
      { category: "FREELANCE", taskCount: 1, days: 6, revenue: 1000 },
      { category: "SIDE_PROJECT", taskCount: 1, days: 4, revenue: 0 },
    ])
  })
})
