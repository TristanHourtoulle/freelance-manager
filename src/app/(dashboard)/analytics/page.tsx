"use client"

import { useMemo, useState } from "react"
import { Icon } from "@/components/ui/icon"
import { fmtEUR, fmtRatio, fmtSharePct, initials } from "@/lib/format"
import { downloadAnalyticsCsv } from "@/lib/analytics-csv"
import {
  useAnalytics,
  type AnalyticsRange,
  type ClientCategoryKey,
} from "@/hooks/use-analytics"
import {
  ActivityHeatmap,
  Donut,
  DualChart,
  Sparkline,
  ThroughputChart,
} from "@/components/analytics/charts"
import { GoalChart } from "@/components/analytics/goal-chart"
import dynamic from "next/dynamic"
import { useIsMobile } from "@/hooks/use-is-mobile"
import { MobilePageSkeleton } from "@/components/mobile/mobile-page-skeleton"
import { PageSkeleton } from "@/components/ui/page-skeleton"
import {
  SegmentedControl,
  type SegmentedControlOption,
} from "@/components/ui/segmented-control"

const MobileAnalyticsPage = dynamic(
  () => import("./mobile").then((m) => m.MobileAnalyticsPage),
  {
    ssr: false,
    loading: () => (
      <MobilePageSkeleton
        title="Analytics"
        variant="list"
        rows={4}
        back="/more"
      />
    ),
  },
)

export const ANALYTICS_RANGE_OPTIONS: readonly SegmentedControlOption<AnalyticsRange>[] =
  [
    { id: "3m", label: "3 mois" },
    { id: "6m", label: "6 mois" },
    { id: "12m", label: "12 mois" },
  ]

const TYPE_LABEL: Record<"DAILY" | "FIXED" | "HOURLY", string> = {
  DAILY: "TJM",
  FIXED: "Forfait",
  HOURLY: "Horaire",
}
const TYPE_COLOR: Record<"DAILY" | "FIXED" | "HOURLY", string> = {
  DAILY: "oklch(0.86 0.19 128)",
  FIXED: "oklch(0.75 0.15 300)",
  HOURLY: "oklch(0.78 0.13 180)",
}

const CATEGORY_LABEL: Record<ClientCategoryKey, string> = {
  FREELANCE: "Freelance",
  STUDY: "Études",
  PERSONAL: "Perso",
  SIDE_PROJECT: "Side project",
}

function concentrationColor(
  level: "ok" | "warn" | "danger",
): string | undefined {
  if (level === "danger") return "var(--danger)"
  if (level === "warn") return "var(--warn)"
  return undefined
}

function accuracyColor(ratio: number | null): string | undefined {
  if (ratio === null) return undefined
  if (ratio > 1.3) return "var(--danger)"
  if (ratio > 1.1) return "var(--warn)"
  return undefined
}

function nonFreelanceColor(share: number | null): string | undefined {
  return share !== null && share >= 0.3 ? "var(--warn)" : undefined
}

export default function AnalyticsPage() {
  const isMobile = useIsMobile()
  if (isMobile) return <MobileAnalyticsPage />
  return <DesktopAnalyticsPage />
}

function DesktopAnalyticsPage() {
  const [range, setRange] = useState<AnalyticsRange>("12m")
  const { data, isLoading } = useAnalytics(range)
  // The goal chart always shows 12 months; the query is cached per range.
  const { data: data12m } = useAnalytics("12m")
  const goalData = range === "12m" ? data : data12m

  const monthsCount = range === "3m" ? 3 : range === "6m" ? 6 : 12

  const months = data?.months
  const byType = data?.byType
  const weeks = data?.weeks

  const sparkData = useMemo(
    () => (months ? months.map((m) => m.paid) : []),
    [months],
  )
  const donutSegments = useMemo(
    () =>
      byType
        ? byType.map((b) => ({
            label: TYPE_LABEL[b.type],
            value: b.revenue,
            color: TYPE_COLOR[b.type],
          }))
        : [],
    [byType],
  )
  const heatmapWeekLabels = useMemo(
    () => (weeks ? weeks.map((w, i) => (i % 3 === 0 ? w.label : "")) : []),
    [weeks],
  )

  if (isLoading || !data) {
    return (
      <PageSkeleton
        title="Analytics"
        maxWidth={1500}
        kpis={4}
        showChart
        rows={6}
      />
    )
  }

  const {
    kpi,
    byClient,
    heatmap,
    concentration,
    estimateAccuracy,
    categoryMix,
  } = data
  const accuracy = estimateAccuracy.overall
  const nonFreelanceRows = categoryMix.rows.filter(
    (r) => r.category !== "FREELANCE",
  )
  const trendUp = kpi.trend >= 0
  const totalByType = (byType ?? []).reduce((s, b) => s + b.revenue, 0)

  const topMax = byClient[0]?.revenue ?? 1

  return (
    <div className="page" style={{ maxWidth: 1500 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics</h1>
          <div className="page-sub">
            Performances financières · {monthsCount} derniers mois
          </div>
        </div>
        <div className="page-actions row gap-12">
          <SegmentedControl
            options={ANALYTICS_RANGE_OPTIONS}
            value={range}
            onChange={setRange}
            label="Période"
          />
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => downloadAnalyticsCsv(data)}
          >
            <Icon name="download" size={14} />
            Export
          </button>
        </div>
      </div>

      <div className="ana-hero">
        <div className="ana-hero-content">
          <div>
            <div className="row gap-8" style={{ marginBottom: 6 }}>
              <span className="auth-eyebrow" style={{ margin: 0 }}>
                <Icon name="chart" size={11} />
                Revenu total · {monthsCount}M
              </span>
              <span className={"kpi-trend " + (trendUp ? "up" : "down")}>
                <Icon name={trendUp ? "arrow-up" : "arrow-down"} size={10} />
                {trendUp ? "+" : ""}
                {kpi.trend}%
              </span>
            </div>
            <h2 className="ana-headline">Tu encaisses</h2>
            <div className="ana-bigfig">{fmtEUR(kpi.totalRevenue)}</div>
            <div
              className="small muted"
              style={{
                marginTop: 14,
                display: "flex",
                flexWrap: "wrap",
                gap: "6px 16px",
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  whiteSpace: "nowrap",
                }}
              >
                <Icon name="euro" size={11} /> Moyenne {fmtEUR(kpi.avgRevenue)}
                /mois
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  whiteSpace: "nowrap",
                }}
              >
                <Icon name="clock" size={11} /> Délai moyen de paiement{" "}
                {kpi.avgDelay}j
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  whiteSpace: "nowrap",
                }}
              >
                <Icon name="invoice" size={11} /> {kpi.paidCount} factures
                payées
              </span>
            </div>
          </div>
          <Sparkline data={sparkData} />
        </div>
      </div>

      <div className="ana-grid" style={{ marginBottom: 16 }}>
        <div className="ana-card">
          <div className="ana-card-head">
            <div>
              <h3 className="ana-card-title">Revenu vs Facturation</h3>
              <div className="ana-card-sub">
                Comparaison mensuelle · payé (encaissé) vs émis
              </div>
            </div>
            <div className="legend">
              <span>
                <span
                  className="legend-dot"
                  style={{ background: "var(--accent)" }}
                />
                Payé
              </span>
              <span>
                <span
                  className="legend-dot"
                  style={{ background: "var(--info)" }}
                />
                Émis
              </span>
            </div>
          </div>
          <DualChart months={months ?? []} />
        </div>
      </div>

      <div className="ana-grid" style={{ marginBottom: 16 }}>
        <div className="ana-card">
          <div className="ana-card-head">
            <div>
              <h3 className="ana-card-title">CA encaissé vs objectif</h3>
              <div className="ana-card-sub">12 derniers mois</div>
            </div>
          </div>
          <GoalChart
            months={goalData?.months ?? []}
            goalTarget={goalData?.goalTarget ?? null}
          />
        </div>
      </div>

      <div className="ana-grid ana-grid-3" style={{ marginBottom: 16 }}>
        <div className="ana-card">
          <div className="ana-card-head">
            <div>
              <h3 className="ana-card-title">Top clients</h3>
              <div className="ana-card-sub">
                Revenu cumulé par client · part du revenu total · TJM effectif
                estimé
              </div>
            </div>
          </div>
          <div>
            {byClient.length === 0 && (
              <div className="muted small" style={{ padding: "10px 0" }}>
                Pas encore de paiements encaissés.
              </div>
            )}
            {byClient.map((x, i) => (
              <div key={x.client.id} className="top-row">
                <div
                  className="av av-sm"
                  style={{
                    background: x.client.color ?? "var(--bg-3)",
                  }}
                >
                  {initials(`${x.client.firstName} ${x.client.lastName}`)}
                </div>
                <div>
                  <div className="strong small">
                    {x.client.company ??
                      `${x.client.firstName} ${x.client.lastName}`}
                  </div>
                  <div className="xs muted">
                    {x.client.firstName} {x.client.lastName} ·{" "}
                    {fmtSharePct(x.revenueShare)} du revenu
                    {x.revenueShare !== null &&
                      x.daysShare !== null &&
                      Math.abs(x.daysShare - x.revenueShare) > 0.1 && (
                        <span style={{ color: "var(--warn)" }}>
                          {" "}
                          · {fmtSharePct(x.daysShare)} du temps
                        </span>
                      )}
                  </div>
                </div>
                <div className="top-bar-bg" style={{ width: 100 }}>
                  <div
                    className="top-bar-fill"
                    style={{
                      width: `${(x.revenue / topMax) * 100}%`,
                      background:
                        i === 0
                          ? "var(--accent)"
                          : i === 1
                            ? "var(--info)"
                            : "var(--purple)",
                    }}
                  />
                </div>
                <div style={{ minWidth: 96, textAlign: "right" }}>
                  <div className="num strong">{fmtEUR(x.revenue)}</div>
                  <div
                    className="xs muted num"
                    title="TJM effectif estimé — revenu encaissé rapporté au temps saisi ou estimé"
                  >
                    {x.effectiveRate !== null
                      ? `${fmtEUR(x.effectiveRate)}/j`
                      : "—"}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="ana-card">
          <div className="ana-card-head">
            <div>
              <h3 className="ana-card-title">Mix par type</h3>
              <div className="ana-card-sub">Part de revenu</div>
            </div>
          </div>
          <Donut segments={donutSegments} total={totalByType} format={fmtEUR} />
        </div>

        <div className="ana-card">
          <div className="ana-card-head">
            <div>
              <h3 className="ana-card-title">Métriques clés</h3>
              <div className="ana-card-sub">Sur la période</div>
            </div>
          </div>
          <div>
            <div className="ana-metric">
              <div className="ana-metric-row">
                <span className="ana-metric-label">
                  Délai moyen de paiement
                </span>
                <span className="ana-metric-value">
                  {kpi.avgDelay} <span className="muted small">j</span>
                </span>
              </div>
            </div>
            <div className="ana-metric">
              <div className="ana-metric-row">
                <span className="ana-metric-label">Panier moyen / facture</span>
                <span className="ana-metric-value">
                  {fmtEUR(kpi.avgInvoice)}
                </span>
              </div>
              <div className="row gap-4 xs muted">
                {kpi.paidCount} facture{kpi.paidCount > 1 ? "s" : ""} payée
                {kpi.paidCount > 1 ? "s" : ""}
              </div>
            </div>
            <div className="ana-metric">
              <div className="ana-metric-row">
                <span className="ana-metric-label">
                  Taux d&apos;encaissement
                </span>
                <span className="ana-metric-value">{kpi.collectionRate}%</span>
              </div>
              <div className="row gap-4 xs muted">
                tasks done → factures payées
              </div>
            </div>
            <div className="ana-metric">
              <div className="ana-metric-row">
                <span className="ana-metric-label">Taux de signature</span>
                <span className="ana-metric-value">{kpi.winRate}%</span>
              </div>
              <div className="row gap-4 xs muted">devis acceptés</div>
            </div>
            <div className="ana-metric">
              <div className="ana-metric-row">
                <span className="ana-metric-label">Délai de décision</span>
                <span className="ana-metric-value">
                  {kpi.avgDecisionDays} j
                </span>
              </div>
              <div className="row gap-4 xs muted">envoi → réponse client</div>
            </div>
            <div className="ana-metric">
              <div className="ana-metric-row">
                <span className="ana-metric-label">Run-rate annuel</span>
                <span className="ana-metric-value">{fmtEUR(kpi.runRate)}</span>
              </div>
              <div className="row gap-4 xs muted">Sur la moyenne récente</div>
            </div>
            <div className="ana-metric">
              <div className="ana-metric-row">
                <span className="ana-metric-label">Concentration client</span>
                <span
                  className="ana-metric-value num"
                  style={{ color: concentrationColor(concentration.level) }}
                >
                  {fmtSharePct(concentration.topClientShare)}
                </span>
              </div>
              <div className="row gap-4 xs muted">
                top 3 : {fmtSharePct(concentration.topThreeShare)}
              </div>
            </div>
            <div className="ana-metric">
              <div className="ana-metric-row">
                <span className="ana-metric-label">
                  Précision des estimations
                </span>
                <span
                  className="ana-metric-value num"
                  style={{
                    color: accuracy.reliable
                      ? accuracyColor(accuracy.ratio)
                      : undefined,
                  }}
                >
                  {accuracy.reliable ? fmtRatio(accuracy.ratio) : "—"}
                </span>
              </div>
              <div className="row gap-4 xs muted">
                {accuracy.reliable
                  ? `${accuracy.n} tasks mesurées · ${fmtSharePct(accuracy.coverage)} de couverture`
                  : `Pas assez de données (${accuracy.n}/5 tasks mesurées)`}
              </div>
            </div>
            <div className="ana-metric">
              <div className="ana-metric-row">
                <span className="ana-metric-label">Effort hors freelance</span>
                <span
                  className="ana-metric-value num"
                  style={{
                    color: nonFreelanceColor(categoryMix.nonFreelanceDaysShare),
                  }}
                >
                  {fmtSharePct(categoryMix.nonFreelanceDaysShare)}
                </span>
              </div>
              <div className="row gap-4 xs muted">
                {nonFreelanceRows.length === 0
                  ? "Aucun effort hors freelance"
                  : nonFreelanceRows
                      .map((r) => `${CATEGORY_LABEL[r.category]} ${r.days} j`)
                      .join(" · ")}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="ana-grid ana-grid-2">
        <div className="ana-card">
          <div className="ana-card-head">
            <div>
              <h3 className="ana-card-title">Throughput tasks</h3>
              <div className="ana-card-sub">
                Tasks terminées vs facturées · 12 dernières semaines
              </div>
            </div>
            <div className="legend">
              <span>
                <span
                  className="legend-dot"
                  style={{ background: "var(--accent)" }}
                />
                Done
              </span>
              <span>
                <span
                  className="legend-dot"
                  style={{ background: "var(--purple)" }}
                />
                Facturée
              </span>
            </div>
          </div>
          <ThroughputChart weeks={weeks ?? []} />
        </div>

        <div className="ana-card">
          <div className="ana-card-head">
            <div>
              <h3 className="ana-card-title">Activité hebdomadaire</h3>
              <div className="ana-card-sub">Heatmap tasks terminées</div>
            </div>
          </div>
          <ActivityHeatmap rows={heatmap} weekLabels={heatmapWeekLabels} />
        </div>
      </div>
    </div>
  )
}
