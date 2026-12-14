"use client"

import { useMemo } from "react"
import {
  FilterCombobox,
  type FilterComboboxOption,
} from "@/components/ui/filter-combobox"
import type { LabelDTO } from "@/domain/labels/types"
import { useLabels } from "@/hooks/use-labels"
import { LabelChip } from "./label-chip"

export const LABEL_PICKER_EMPTY_TEXT =
  "Aucune étiquette. Crée-en dans les Réglages."
export const LABEL_PICKER_LOADING_TEXT = "Chargement…"
export const LABEL_PICKER_ERROR_TEXT =
  "Impossible de charger les étiquettes. Réessaie plus tard."

/**
 * Props of the {@link LabelPicker} component.
 */
export interface LabelPickerProps {
  selectedIds: readonly string[]
  onChange: (ids: string[]) => void
  disabled?: boolean
}

/**
 * Multi-select label picker built on the shared FilterCombobox, fed by
 * `useLabels()`, showing the chosen labels as removable chips.
 *
 * Ids in `selectedIds` that are not (yet) in the loaded list are kept
 * untouched by toggles and removals, they just have no chip.
 *
 * @param props - Controlled `selectedIds`/`onChange` and an optional `disabled`.
 * @returns The combobox trigger followed by the selected chips.
 */
export function LabelPicker({
  selectedIds,
  onChange,
  disabled = false,
}: LabelPickerProps) {
  const { data, isLoading, isError } = useLabels()
  const labels = useMemo<readonly LabelDTO[]>(() => data ?? [], [data])

  const options = useMemo<FilterComboboxOption[]>(
    () => labels.map((l) => ({ id: l.id, label: l.name, swatch: l.color })),
    [labels],
  )
  const selectedLabels = useMemo(
    () => labels.filter((l) => selectedIds.includes(l.id)),
    [labels, selectedIds],
  )

  const emptyLabel = isLoading
    ? LABEL_PICKER_LOADING_TEXT
    : isError && labels.length === 0
      ? LABEL_PICKER_ERROR_TEXT
      : labels.length === 0
        ? LABEL_PICKER_EMPTY_TEXT
        : "Aucun résultat"

  return (
    <div className="label-picker">
      <FilterCombobox
        label="Étiquettes"
        options={options}
        selected={selectedIds}
        onChange={onChange}
        placeholder="Rechercher une étiquette…"
        emptyLabel={emptyLabel}
        disabled={disabled}
      />
      {selectedLabels.length > 0 && (
        <div className="label-picker-selected">
          {selectedLabels.map((l) => (
            <LabelChip
              key={l.id}
              label={l}
              onRemove={
                disabled
                  ? undefined
                  : () => onChange(selectedIds.filter((id) => id !== l.id))
              }
            />
          ))}
        </div>
      )}
    </div>
  )
}
