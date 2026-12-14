"use client"

import { useState } from "react"
import { LabelChip } from "@/components/labels/label-chip"
import { LabelColorPicker } from "@/components/labels/label-color-picker"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Icon } from "@/components/ui/icon"
import { Skeleton } from "@/components/ui/skeleton"
import type { LabelDTO } from "@/domain/labels/types"
import { useIsMobile } from "@/hooks/use-is-mobile"
import { useDeleteLabel, useLabels, useUpdateLabel } from "@/hooks/use-labels"
import { LabelFormDialog } from "./label-form-dialog"

/**
 * Builds the French sentence describing how many tasks lose a label.
 *
 * @param count - Number of tasks carrying the label.
 * @returns The sentence, singular for 0 or 1 task.
 */
function taskCountText(count: number): string {
  return `${count} ${count > 1 ? "tâches" : "tâche"}`
}

type DialogState =
  | { kind: "none" }
  | { kind: "create" }
  | { kind: "edit"; label: LabelDTO }
  | { kind: "delete"; label: LabelDTO }

/**
 * Settings card to manage task labels: list with task counts, creation,
 * rename (modal), inline color change and confirmed deletion.
 */
export function LabelsCard() {
  const isMobile = useIsMobile()
  const { data: labels, isPending, isError, refetch } = useLabels()
  const update = useUpdateLabel()
  const remove = useDeleteLabel()
  const [dialog, setDialog] = useState<DialogState>({ kind: "none" })
  const [colorEditingId, setColorEditingId] = useState<string | null>(null)
  const closeDialog = () => setDialog({ kind: "none" })
  const buttonSize = isMobile ? 44 : 32

  function confirmDelete(label: LabelDTO) {
    remove.mutate(label.id, { onSuccess: closeDialog })
  }

  function renderBody() {
    if (isPending) {
      return (
        <div className="col gap-8" aria-label="Chargement des étiquettes">
          <Skeleton height={40} radius={8} />
          <Skeleton height={40} radius={8} />
          <Skeleton height={40} radius={8} />
        </div>
      )
    }
    if (isError) {
      return (
        <div className="row gap-12">
          <span className="small" style={{ color: "var(--danger)" }}>
            Impossible de charger les étiquettes.
          </span>
          <button className="btn btn-ghost" onClick={() => refetch()}>
            Réessayer
          </button>
        </div>
      )
    }
    if (labels.length === 0) {
      return (
        <div className="muted small" style={{ padding: "12px 0" }}>
          Aucune étiquette pour le moment. Crée-en une pour classer tes tâches.
        </div>
      )
    }
    return (
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }} className="col">
        {labels.map((label) => (
          <li
            key={label.id}
            style={{ borderTop: "1px solid var(--border)", padding: "8px 0" }}
          >
            <div className="row gap-12" style={{ minHeight: buttonSize }}>
              <div className="grow" style={{ minWidth: 0 }}>
                <LabelChip label={label} size="md" />
              </div>
              <span className="muted small num">
                {taskCountText(label.taskCount)}
              </span>
              <button
                className="icon-btn"
                style={{ width: buttonSize, height: buttonSize }}
                aria-label={`Renommer l'étiquette ${label.name}`}
                onClick={() => setDialog({ kind: "edit", label })}
              >
                <Icon name="edit" size={15} />
              </button>
              <button
                className="icon-btn"
                style={{ width: buttonSize, height: buttonSize }}
                aria-label={`Changer la couleur de l'étiquette ${label.name}`}
                aria-expanded={colorEditingId === label.id}
                onClick={() =>
                  setColorEditingId(
                    colorEditingId === label.id ? null : label.id,
                  )
                }
              >
                <span
                  aria-hidden
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: "50%",
                    background: label.color,
                    display: "block",
                  }}
                />
              </button>
              <button
                className="icon-btn"
                style={{ width: buttonSize, height: buttonSize }}
                aria-label={`Supprimer l'étiquette ${label.name}`}
                onClick={() => setDialog({ kind: "delete", label })}
              >
                <Icon name="trash" size={15} />
              </button>
            </div>
            {colorEditingId === label.id && (
              <div style={{ marginTop: 8 }}>
                <LabelColorPicker
                  value={label.color}
                  onChange={(hex) => {
                    if (hex === label.color) return
                    update.mutate({ id: label.id, color: hex })
                    setColorEditingId(null)
                  }}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="card">
      <div className="row gap-12" style={{ marginBottom: 16 }}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 9,
            background: "var(--accent-soft)",
            display: "grid",
            placeItems: "center",
            color: "var(--accent)",
          }}
        >
          <Icon name="tag" size={18} />
        </div>
        <div className="grow">
          <div className="card-h2">Étiquettes</div>
          <div className="muted small" style={{ marginTop: 2 }}>
            Classe et filtre tes tâches avec des étiquettes colorées.
          </div>
        </div>
        <button
          className="btn btn-primary"
          style={isMobile ? { minHeight: 44 } : undefined}
          onClick={() => setDialog({ kind: "create" })}
        >
          <Icon name="plus" size={14} />
          Nouvelle étiquette
        </button>
      </div>

      {renderBody()}

      {dialog.kind === "create" && <LabelFormDialog onClose={closeDialog} />}
      {dialog.kind === "edit" && (
        <LabelFormDialog label={dialog.label} onClose={closeDialog} />
      )}
      {dialog.kind === "delete" && (
        <ConfirmDialog
          title={`Supprimer l'étiquette « ${dialog.label.name} » ?`}
          description={`Elle sera retirée de ${taskCountText(dialog.label.taskCount)}. Les tâches ne sont pas supprimées.`}
          confirmLabel="Supprimer"
          icon="trash"
          danger
          isPending={remove.isPending}
          onCancel={closeDialog}
          onConfirm={() => confirmDelete(dialog.label)}
        />
      )}
    </div>
  )
}
