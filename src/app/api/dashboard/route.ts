import { NextResponse } from "next/server"
import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db"
import { taskReference } from "@/domain/tasks/reference"
import { taskBillingTerms } from "@/domain/billing/effective"
import {
  apiServerError,
  apiUnauthorized,
  decimalToNumber,
  getAuthUser,
} from "@/lib/api"
import { computeDashboardKpis } from "@/domain/billing/kpis"
import { PIPELINE_TASK_WHERE } from "@/domain/tasks/billability"
import {
  clampWorkingDaysPerWeek,
  summarizeWorkload,
} from "@/domain/capacity/workload"
import { buildRevenueGoal } from "@/domain/goals/revenue-goal"
import { getCollectedCentsByMonth } from "@/lib/data/revenue-goal"
import { sweepOverdueRelances } from "@/lib/relance"
import {
  DEFAULT_LATE_FEE_ANNUAL_RATE,
  DEFAULT_LATE_FEE_FIXED_AMOUNT,
} from "@/lib/schemas/settings"

export async function GET() {
  const user = await getAuthUser()
  if (!user) return apiUnauthorized()

  try {
    const today = new Date()
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)
    const yearStart = new Date(today.getFullYear(), 0, 1)
    const chartStart = new Date(today.getFullYear(), today.getMonth() - 7, 1)
    // The goal follows the UTC calendar month (contract), unlike kpi.revenueMonth.
    const goalMonthStart = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1),
    )

    const pendingTasksWhere = PIPELINE_TASK_WHERE(user.id)

    const openTasksWhere: Prisma.TaskWhereInput = {
      userId: user.id,
      status: { in: ["BACKLOG", "IN_PROGRESS"] },
    }

    const [
      openInvoices,
      paymentTotals,
      paymentBuckets,
      pipelineTasks,
      recentInvoices,
      recentTasks,
      openTasks,
      inProgressTasks,
      inProgressCount,
      lastSync,
      goalCollectedRows,
    ] = await Promise.all([
      prisma.invoice.findMany({
        where: {
          userId: user.id,
          status: "SENT",
          paymentStatus: { in: ["UNPAID", "PARTIALLY_PAID"] },
        },
        select: {
          id: true,
          number: true,
          clientId: true,
          status: true,
          paymentStatus: true,
          total: true,
          dueDate: true,
          lateFeeFixed: true,
          lateFeeInterest: true,
          lateFeeClaimedAt: true,
          lateFeeWaived: true,
          payments: {
            select: { amount: true, paidAt: true, penaltyAmount: true },
          },
        },
      }),
      prisma.$queryRaw<
        {
          paid_count: bigint
          paid_count_month: bigint
          paid_count_year: bigint
          revenue_month: number
          revenue_year: number
        }[]
      >`
        SELECT
          COUNT(*)::bigint AS paid_count,
          COUNT(*) FILTER (WHERE "paidAt" >= ${monthStart})::bigint AS paid_count_month,
          COUNT(*) FILTER (WHERE "paidAt" >= ${yearStart})::bigint AS paid_count_year,
          COALESCE(SUM(amount) FILTER (WHERE "paidAt" >= ${monthStart}), 0)::float AS revenue_month,
          COALESCE(SUM(amount) FILTER (WHERE "paidAt" >= ${yearStart}), 0)::float AS revenue_year
        FROM payments
        WHERE "userId" = ${user.id}
      `,
      prisma.$queryRaw<{ month: Date; total: number }[]>`
        SELECT
          date_trunc('month', "paidAt") AS month,
          SUM(amount)::float AS total
        FROM payments
        WHERE "userId" = ${user.id} AND "paidAt" >= ${chartStart}
        GROUP BY 1
        ORDER BY 1
      `,
      prisma.task.findMany({
        where: pendingTasksWhere,
        select: {
          clientId: true,
          estimate: true,
          completedAt: true,
          client: { select: { billingMode: true, rate: true } },
          project: { select: { billingMode: true, rate: true } },
        },
      }),
      prisma.invoice.findMany({
        where: { userId: user.id },
        orderBy: { issueDate: "desc" },
        take: 5,
        include: {
          client: {
            select: {
              firstName: true,
              lastName: true,
              company: true,
              color: true,
            },
          },
          payments: {
            select: { amount: true, paidAt: true, penaltyAmount: true },
          },
        },
      }),
      prisma.task.findMany({
        where: { userId: user.id, completedAt: { not: null } },
        orderBy: { completedAt: "desc" },
        take: 6,
        select: {
          id: true,
          linearIdentifier: true,
          linearUrl: true,
          title: true,
          status: true,
          project: { select: { key: true } },
        },
      }),
      prisma.task.findMany({
        where: openTasksWhere,
        select: { estimate: true },
      }),
      prisma.task.findMany({
        where: { userId: user.id, status: "IN_PROGRESS" },
        orderBy: [{ priority: "desc" }, { linearUpdatedAt: "desc" }],
        take: 3,
        select: {
          id: true,
          linearIdentifier: true,
          linearUrl: true,
          title: true,
          project: { select: { key: true } },
        },
      }),
      prisma.task.count({
        where: { userId: user.id, status: "IN_PROGRESS" },
      }),
      prisma.userSettings.findUnique({
        where: { userId: user.id },
        select: {
          linearLastSyncedAt: true,
          workingDaysPerWeek: true,
          lateFeeFixedAmount: true,
          lateFeeAnnualRate: true,
          monthlyRevenueGoal: true,
        },
      }),
      getCollectedCentsByMonth(user.id, goalMonthStart),
    ])

    const collectedCents =
      goalCollectedRows.find(
        (row) => row.month.getTime() === goalMonthStart.getTime(),
      )?.cents ?? 0

    const workload = summarizeWorkload(openTasks)

    const lateFeePolicy = {
      fixedAmount:
        decimalToNumber(lastSync?.lateFeeFixedAmount) ??
        DEFAULT_LATE_FEE_FIXED_AMOUNT,
      annualRate:
        decimalToNumber(lastSync?.lateFeeAnnualRate) ??
        DEFAULT_LATE_FEE_ANNUAL_RATE,
    }

    const {
      kpi,
      months,
      overdue,
      recentInvoices: recentInvoicesOut,
      pipelineAging,
    } = computeDashboardKpis({
      now: today,
      openInvoices,
      paymentTotals,
      paymentBuckets,
      pipelineTasks: pipelineTasks.map((task) => ({
        clientId: task.clientId,
        estimate: task.estimate,
        ...taskBillingTerms(task),
        completedAt: task.completedAt,
      })),
      recentInvoices,
      lateFeePolicy,
    })

    await sweepOverdueRelances({
      userId: user.id,
      now: today,
      invoices: openInvoices,
    })

    return NextResponse.json({
      kpi,
      months,
      overdue,
      pipelineAging,
      recentInvoices: recentInvoicesOut,
      recentTasks: recentTasks.map((t) => ({
        id: t.id,
        linearIdentifier: taskReference(t),
        linearUrl: t.linearUrl,
        title: t.title,
        status: t.status,
        projectKey: t.project?.key ?? null,
      })),
      capacity: {
        days: workload.days,
        taskCount: workload.taskCount,
        estimatedTaskCount: workload.estimatedTaskCount,
        missingEstimateCount: workload.missingEstimateCount,
        workingDaysPerWeek: clampWorkingDaysPerWeek(
          lastSync?.workingDaysPerWeek,
        ),
      },
      inProgress: {
        count: inProgressCount,
        top: inProgressTasks.map((t) => ({
          id: t.id,
          linearIdentifier: taskReference(t),
          linearUrl: t.linearUrl,
          title: t.title,
          projectKey: t.project?.key ?? null,
        })),
      },
      lastSync: lastSync?.linearLastSyncedAt?.toISOString() ?? null,
      goal: buildRevenueGoal({
        now: today,
        collectedCents,
        targetEuros: decimalToNumber(lastSync?.monthlyRevenueGoal),
      }),
    })
  } catch (error) {
    return apiServerError(error)
  }
}
