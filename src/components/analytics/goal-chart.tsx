"use client"

import { memo } from "react"
import Link from "next/link"
import { fmtEUR } from "@/lib/format"
import type { AnalyticsDTO } from "@/hooks/use-analytics"
import { goalPercent, reachedGoal } from "@/domain/analytics/goal-progress"
import {
  AXIS_TICKS,
  buildTickValues,
  formatAxisTick,
} from "@/components/analytics/charts"

export interface GoalChartProps {
  months: AnalyticsDTO["months"]
  goalTarget: number | null
  /** Narrower layout with larger text, for phone-sized containers. */
  compact?: boolean
}

const MUTED = "oklch(0.58 0.010 240)"

function formatPercent(percent: number): string {
  return `${percent.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`
}

/** Monthly collected revenue bars against a dashed monthly-goal line. */
export const GoalChart = memo(function GoalChart({
  months,
  goalTarget,
  compact = false,
}: GoalChartProps) {
  if (!months.length) return null
  const hasGoal = goalTarget !== null && goalTarget > 0
  const goal = hasGoal ? goalTarget : null

  // The axis always includes the goal, even when every month is below it.
  let max = 1
  for (const m of months) {
    if (Number.isFinite(m.paid) && m.paid > max) max = m.paid
  }
  if (goal !== null && goal > max) max = goal

  const W = compact ? 360 : 900
  const H = compact ? 240 : 280
  const padL = compact ? 36 : 50
  const padR = compact ? 8 : 16
  const padT = 16
  const padB = 30
  const innerW = W - padL - padR
  const innerH = H - padT - padB
  const stepX = innerW / months.length
  const barW = stepX * (compact ? 0.56 : 0.5)
  const tickVals = buildTickValues(max)
  const goalY = goal !== null ? padT + innerH - (goal / max) * innerH : 0

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", height: H, display: "block" }}
        role="img"
        aria-label="CA encaissé par mois comparé à l'objectif"
      >
        {tickVals.map((t, i) => {
          const y = padT + innerH - (innerH * i) / AXIS_TICKS
          return (
            <g key={i}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                stroke="oklch(0.32 0.010 240 / 0.4)"
                strokeDasharray={i === 0 ? "" : "2 4"}
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill={MUTED}
                fontFamily="JetBrains Mono"
              >
                {formatAxisTick(t)}
              </text>
            </g>
          )
        })}
        {months.map((m, i) => {
          const paid = Number.isFinite(m.paid) && m.paid > 0 ? m.paid : 0
          const x = padL + i * stepX + (stepX - barW) / 2
          const h = (paid / max) * innerH
          const y = padT + innerH - h
          const percent = goalPercent(paid, goal)
          const reached = reachedGoal(paid, goal)
          const tooltip =
            `${m.label} : ${fmtEUR(paid)}` +
            (percent !== null
              ? ` · ${formatPercent(percent)} de l'objectif`
              : "")
          return (
            <g key={i} data-testid="goal-bar" data-reached={reached}>
              <title>{tooltip}</title>
              <rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx="3"
                fill={reached ? "var(--cyan)" : "var(--accent)"}
                opacity={m.isCurrent || reached ? 1 : 0.6}
                stroke={m.isCurrent ? "var(--text-0)" : "none"}
                strokeWidth={m.isCurrent ? 1.5 : 0}
              />
              {percent !== null && !compact && (
                <text
                  x={padL + i * stepX + stepX / 2}
                  y={Math.max(y - 6, 10)}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="JetBrains Mono"
                  fill={reached ? "var(--cyan)" : MUTED}
                >
                  {Math.round(percent)}%
                </text>
              )}
              <text
                x={padL + i * stepX + stepX / 2}
                y={H - padB + 18}
                textAnchor="middle"
                fontSize={compact ? "9" : "11"}
                fill={m.isCurrent ? "var(--text-0)" : MUTED}
                fontWeight={m.isCurrent ? 600 : 400}
              >
                {m.label}
              </text>
            </g>
          )
        })}
        {goal !== null && (
          <line
            data-testid="goal-line"
            x1={padL}
            y1={goalY}
            x2={W - padR}
            y2={goalY}
            stroke="var(--warn)"
            strokeWidth="1.6"
            strokeDasharray="6 4"
          />
        )}
      </svg>
      <div className="legend" style={{ marginTop: 8 }}>
        <span>
          <span
            className="legend-dot"
            style={{ background: "var(--accent)" }}
          />
          Encaissé
        </span>
        {goal !== null && (
          <>
            <span>
              <span
                className="legend-dot"
                style={{ background: "var(--cyan)" }}
              />
              Objectif atteint
            </span>
            <span>
              <span
                className="legend-dot"
                style={{ background: "var(--warn)" }}
              />
              Objectif {fmtEUR(goal)}
            </span>
          </>
        )}
      </div>
      {goal === null && (
        <div className="xs muted" style={{ marginTop: 8 }}>
          <Link href="/settings" style={{ color: "var(--info)" }}>
            Définis un objectif dans Réglages pour le comparer
          </Link>
        </div>
      )}
    </div>
  )
})
