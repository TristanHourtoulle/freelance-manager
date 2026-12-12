"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api-client"
import { qk, STALE_TIME } from "@/hooks/query-keys"
import type { ProjectDTO } from "@/hooks/use-projects"

export interface ClientDetailDTO {
  id: string
  firstName: string
  lastName: string
  company: string | null
  email: string | null
  phone: string | null
  website: string | null
  address: string | null
  notes: string | null
  billingMode: "DAILY" | "FIXED" | "HOURLY"
  rate: number
  fixedPrice: number | null
  deposit: number | null
  paymentTerms: number | null
  category: "FREELANCE" | "STUDY" | "PERSONAL" | "SIDE_PROJECT"
  color: string | null
  starred: boolean
  archived: boolean
  archivedAt: string | null
  createdAt: string
  workload: {
    days: number
    taskCount: number
    estimatedTaskCount: number
    missingEstimateCount: number
  }
  lastContactAt: string | null
  meetings: {
    id: string
    title: string
    heldAt: string
    durationMinutes: number
    participants: string[]
    summaryMd: string | null
  }[]
  openActions: {
    id: string
    title: string
    type: "RELANCE" | "LINK" | "RDV" | "OTHER"
    status: "TODO" | "WAITING"
    dueDate: string | null
    meetingId: string | null
  }[]
  monthlyRevenue: { month: string; total: number }[]
  projects: {
    id: string
    name: string
    key: string
    description: string | null
    status: "ACTIVE" | "PAUSED" | "COMPLETED"
    linearProjectId: string | null
    source: "LINEAR" | "REGIE" | "MANUAL"
    billing: ProjectDTO["billing"]
  }[]
  linearMappings: {
    id: string
    linearTeamId: string | null
    linearProjectId: string | null
  }[]
  tasks: {
    id: string
    linearIdentifier: string
    linearUrl: string | null
    title: string
    status: "BACKLOG" | "IN_PROGRESS" | "PENDING_INVOICE" | "DONE" | "CANCELED"
    estimate: number | null
    projectId: string
    invoiceId: string | null
    billable: boolean
  }[]
  invoices: {
    id: string
    number: string
    status: "DRAFT" | "SENT" | "CANCELLED"
    paymentStatus: "UNPAID" | "PARTIALLY_PAID" | "PAID" | "OVERPAID"
    isOverdue: boolean
    kind: "STANDARD" | "DEPOSIT"
    issueDate: string
    dueDate: string
    paidAmount: number
    balanceDue: number
    lateFeeAccrued: number
    lateFeeDue: number
    lateFeeClaimedAt: string | null
    lateFeeWaived: boolean
    total: number
    linesCount: number
  }[]
}

export type ActivityKind =
  | "CLIENT_CREATED"
  | "CLIENT_UPDATED"
  | "CLIENT_ARCHIVED"
  | "CLIENT_DUPLICATED"
  | "INVOICE_CREATED"
  | "INVOICE_SENT"
  | "INVOICE_CANCELLED"
  | "PAYMENT_RECORDED"
  | "PAYMENT_DELETED"
  | "TASKS_PENDING"
  | "LINEAR_SYNCED"
  | "TASKS_SYNCED"
  | "ACTION_DONE"
  | "MEETING_LOGGED"
  | "LATE_FEE_CLAIMED"
  | "LATE_FEE_WAIVED"

export interface ActivityItemDTO {
  id: string
  kind: ActivityKind
  title: string
  meta: string | null
  createdAt: string
  invoiceId: string | null
  projectId: string | null
}

export function useClientDetail(id: string | null | undefined) {
  return useQuery({
    queryKey: qk.client.detail(id),
    queryFn: () => api.get<ClientDetailDTO>(`/api/clients/${id}`),
    enabled: Boolean(id),
    staleTime: STALE_TIME.detail,
  })
}

export function useClientActivity(id: string | null | undefined) {
  return useQuery({
    queryKey: qk.client.activity(id),
    queryFn: () =>
      api.get<{ items: ActivityItemDTO[] }>(`/api/clients/${id}/activity`),
    select: (d) => d.items,
    enabled: Boolean(id),
    staleTime: STALE_TIME.list,
  })
}
