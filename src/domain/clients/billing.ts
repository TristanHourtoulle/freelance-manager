import type {
  BillingMode,
  ClientCategory,
  TaskStatus,
} from "@/generated/prisma/client"
import { isPipelineEligible } from "@/domain/tasks/billability"
import { pipelineValueForTask } from "@/lib/billing-math"
import {
  termsWithProject,
  type ProjectBillingOverride,
} from "@/domain/billing/effective"

/**
 * Task fields required by the pipeline gate and the pipeline valuation.
 */
export interface BillableTaskRow {
  status: TaskStatus
  invoiceId: string | null
  billable: boolean
  estimate: number | null
  projectId?: string
}

/**
 * Client billing terms and pipeline gate fields with the cached task rows.
 */
export interface ClientBillingInput<T extends BillableTaskRow> {
  billingMode: BillingMode
  rate: number
  archivedAt: string | null
  category: ClientCategory
  tasks: T[]
  projects?: readonly { id: string; billing: ProjectBillingOverride }[]
}

/**
 * Billable task subset and its total pipeline value in euros.
 */
export interface ClientBillingSummary<T extends BillableTaskRow> {
  billableTasks: T[]
  pipelineValue: number
}

/**
 * Derive the client's billable pipeline from its cached tasks.
 *
 * The gate is the canonical `isPipelineEligible` filter: a task must be
 * `PENDING_INVOICE`, uninvoiced and billable, on an active FREELANCE client.
 * The pipeline value sums `pipelineValueForTask` over that set (FIXED clients
 * and unestimated tasks contribute 0).
 *
 * Each task is valued with its project's billing override when the project
 * sets one (see `resolveEffectiveBilling`), otherwise with the client's terms.
 *
 * @param client - Billing terms, pipeline gate fields and cached task rows,
 *   plus the client's projects with their billing overrides when known.
 * @returns The billable task subset and its total pipeline value in euros.
 */
export function deriveClientBilling<T extends BillableTaskRow>(
  client: ClientBillingInput<T>,
): ClientBillingSummary<T> {
  const projectById = new Map(
    (client.projects ?? []).map((p) => [p.id, p] as const),
  )
  const gate = { archivedAt: client.archivedAt, category: client.category }
  const billableTasks = client.tasks.filter((t) =>
    isPipelineEligible(
      { status: t.status, invoiceId: t.invoiceId, billable: t.billable },
      gate,
    ),
  )
  const pipelineValue = billableTasks.reduce(
    (sum, t) =>
      sum +
      pipelineValueForTask({
        ...termsWithProject(
          client,
          t.projectId ? projectById.get(t.projectId) : null,
        ),
        estimateDays: t.estimate,
      }),
    0,
  )
  return { billableTasks, pipelineValue }
}
