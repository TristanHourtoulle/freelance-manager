"use client"

import { useMemo } from "react"
import { FilterCombobox } from "@/components/ui/filter-combobox"
import { useLabels } from "@/hooks/use-labels"
import { LabelChip } from "./label-chip"

/**
 * Props of {@link LabelPicker}.
 */
export interface LabelPickerProps {
  selectedIds: readonly string[]
  onChange: (ids: string[]) => void
  disabled?: boolean
}

export const LABEL_PICKER_ERROR_TEXT =
  "Impossible de charger les étiquettes. Réessaie plus tard."
export const LABEL_PICKER_EMPTY_TEXT =
  "Aucune étiquette. Crée-en dans les Réglages."

/**
 * Multi-select of the user's labels built on the shared FilterCombobox, with
 * the chosen labels shown as removable chips. Ids in `selectedIds` that are
 * unknown to the loaded labels are kept untouched by selections and removals.
 *
 * @param props - Controlled `selectedIds`/`onChange` and an optional `disabled` flag.
 * @returns The picker, or a message when labels failed to load or none exist.
 */
export function LabelPicker({
  selectedIds,
  onChange,
  disabled = false,
}: LabelPickerProps) {
  const { data: labels = [], isError, isSuccess } = useLabels()

  const options = useMemo(
    () => labels.map((l) => ({ id: l.id, label: l.name, swatch: l.color })),
    [labels],
  )
  const knownIds = useMemo(() => new Set(labels.map((l) => l.id)), [labels])
  const chosen = useMemo(
    () => labels.filter((l) => selectedIds.includes(l.id)),
    [labels, selectedIds],
  )

  /** Re-appends unknown ids so a selection change never drops them. */
  function emit(next: readonly string[]) {
    const unknown = selectedIds.filter(
      (id) => !knownIds.has(id) && !next.includes(id),
    )
    onChange([...next, ...unknown])
  }

  if (isError) {
    return (
      <p className="label-picker-message" role="alert">
        {LABEL_PICKER_ERROR_TEXT}
      </p>
    )
  }
  if (isSuccess && labels.length === 0) {
    return <p className="label-picker-message">{LABEL_PICKER_EMPTY_TEXT}</p>
  }

  return (
    <div className="label-picker">
      <FilterCombobox
        label="Étiquettes"
        options={options}
        selected={selectedIds}
        onChange={emit}
        placeholder="Rechercher une étiquette…"
        emptyLabel="Aucune étiquette trouvée"
        disabled={disabled}
      />
      {chosen.length > 0 && (
        <div className="label-chip-list">
          {chosen.map((l) => (
            <LabelChip
              key={l.id}
              label={l}
              onRemove={
                disabled
                  ? undefined
                  : () => emit(selectedIds.filter((id) => id !== l.id))
              }
            />
          ))}
        </div>
      )}
    </div>
  )
}
