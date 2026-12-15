"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Icon } from "@/components/ui/icon"
import { useSettings, useUpdateSettings } from "@/hooks/use-settings"
import {
  goalToCents,
  goalToInput,
  parseRevenueGoalInput,
} from "./revenue-goal-form"
import { SettingsCardIcon } from "./settings-card-icon"

/**
 * Settings card for the monthly revenue goal (`monthlyRevenueGoal`).
 *
 * An empty field clears the goal (sent as `null`).
 */
export function RevenueGoalCard() {
  const fieldId = useId()
  const { data: settings, isPending } = useSettings()
  const update = useUpdateSettings()
  const hydratedRef = useRef(false)
  const [text, setText] = useState("")

  useEffect(() => {
    if (hydratedRef.current || !settings) return
    hydratedRef.current = true
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(goalToInput(settings.monthlyRevenueGoal))
  }, [settings])

  const parsed = parseRevenueGoalInput(text)
  const isDirty =
    settings != null &&
    parsed.ok &&
    parsed.valueCents !== goalToCents(settings.monthlyRevenueGoal)

  function handleSave() {
    if (!parsed.ok || !isDirty) return
    update.mutate({ monthlyRevenueGoal: parsed.value })
  }

  return (
    <div className="card">
      <div className="row gap-12" style={{ marginBottom: 16 }}>
        <SettingsCardIcon name="chart" />
        <div className="grow">
          <div className="card-h2">Objectif de chiffre d&apos;affaires</div>
          <div className="muted small" style={{ marginTop: 2 }}>
            Suivi sur le Dashboard et dans Analytics.
          </div>
        </div>
      </div>

      <div className="field">
        <label className="field-label" htmlFor={`${fieldId}-goal`}>
          Objectif mensuel (€)
        </label>
        <input
          id={`${fieldId}-goal`}
          className="input num"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Aucun objectif"
          disabled={isPending}
          value={text}
          aria-invalid={!parsed.ok}
          onChange={(e) => setText(e.target.value)}
        />
        {parsed.ok ? (
          <div className="field-hint">
            Laisse vide pour ne pas suivre d&apos;objectif. Seuls les paiements
            encaissés comptent.
          </div>
        ) : (
          <div
            className="field-hint"
            role="alert"
            style={{ color: "var(--danger)" }}
          >
            {parsed.message}
          </div>
        )}
      </div>

      <div
        className="row"
        style={{
          justifyContent: "flex-end",
          marginTop: 16,
          paddingTop: 16,
          borderTop: "1px solid var(--border)",
        }}
      >
        <button
          className="btn btn-primary"
          onClick={handleSave}
          disabled={!parsed.ok || !isDirty || update.isPending}
        >
          <Icon name="check" size={14} />
          {update.isPending ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </div>
  )
}
