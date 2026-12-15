"use client"

import Link from "next/link"
import { Icon } from "@/components/ui/icon"
import { fmtEUR } from "@/lib/format"
import type { DashboardDTO } from "@/hooks/use-dashboard"
import {
  formatGoalPercent,
  goalBarWidth,
  goalGapCents,
  isGoalReached,
} from "@/domain/dashboard/revenue-goal-view"

export interface RevenueGoalCardProps {
  goal: DashboardDTO["goal"]
}

function GoalProjection({
  target,
  projected,
}: {
  target: number
  projected: number
}) {
  const gapCents = goalGapCents(target, projected)
  return (
    <div className="small" style={{ marginTop: 10 }}>
      <span className="muted">
        Projection fin de mois : <span className="num">{fmtEUR(projected)}</span>
      </span>
      {gapCents > 0 ? (
        <div className="xs" style={{ color: "var(--warn)", marginTop: 2 }}>
          {fmtEUR(gapCents / 100)} sous l&apos;objectif
        </div>
      ) : (
        <div className="xs muted" style={{ marginTop: 2 }}>
          au-dessus de l&apos;objectif
        </div>
      )}
    </div>
  )
}

/**
 * « Objectif du mois » card: collected revenue against the monthly goal, a
 * progress bar and the month-end projection; invites to set a goal without one.
 *
 * Shared by the desktop and mobile dashboards.
 *
 * @param goal - The goal slice of the dashboard payload.
 */
export function RevenueGoalCard({ goal }: RevenueGoalCardProps) {
  const { target, collected, percent, projected } = goal

  if (target == null) {
    return (
      <div className="card">
        <div className="row gap-8" style={{ marginBottom: 12 }}>
          <span style={{ fontWeight: 600 }}>Objectif du mois</span>
        </div>
        <div className="kpi-label">
          <Icon name="euro" size={11} />
          Encaissé · ce mois
        </div>
        <div className="strip-value">{fmtEUR(collected)}</div>
        <div className="muted small" style={{ margin: "10px 0 12px" }}>
          Définis un objectif mensuel pour suivre ta progression.
        </div>
        <Link href="/settings" className="btn btn-sm btn-secondary">
          Définir un objectif
        </Link>
      </div>
    )
  }

  return (
    <div className="card">
      <div className="row gap-8" style={{ marginBottom: 12 }}>
        <span style={{ fontWeight: 600 }}>Objectif du mois</span>
        {isGoalReached(percent) && (
          <span className="pill pill-no-dot pill-paid">Objectif atteint</span>
        )}
      </div>
      <div className="row gap-8" style={{ alignItems: "baseline" }}>
        <span className="strip-value">{fmtEUR(collected)}</span>
        <span className="muted small">sur {fmtEUR(target)}</span>
        <span className="grow" />
        <span className="num" style={{ fontWeight: 600 }}>
          {formatGoalPercent(percent)}
        </span>
      </div>
      <div
        className="top-bar-bg"
        style={{ marginTop: 10 }}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(goalBarWidth(percent))}
        aria-label="Progression de l'objectif du mois"
      >
        <div
          className="top-bar-fill"
          style={{ width: `${goalBarWidth(percent)}%` }}
        />
      </div>
      {projected != null && (
        <GoalProjection target={target} projected={projected} />
      )}
    </div>
  )
}
