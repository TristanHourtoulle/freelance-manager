"use client"

import { useMemo } from "react"
import {
  FilterCombobox,
  type FilterComboboxOption,
} from "@/components/ui/filter-combobox"
import type { LabelDTO } from "@/domain/labels/types"

/**
 * Props of the label multi-select shared by the desktop and mobile Tasks pages.
 */
export interface TasksLabelFilterProps {
  labels: readonly LabelDTO[]
  labelIds: readonly string[]
  onLabelIdsChange: (labelIds: string[]) => void
}

/**
 * Multi-select of labels (OR logic on the server) built on the shared
 * {@link FilterCombobox}, with each label's colour as a swatch. Selected ids
 * that are missing from `labels` (URL-driven, labels not loaded yet) are kept
 * by the combobox, so a shared link survives a partially loaded page.
 *
 * @param props - The labels feeding the options, plus the controlled selection and its change callback.
 * @returns The combobox trigger and its popover.
 */
export function TasksLabelFilter({
  labels,
  labelIds,
  onLabelIdsChange,
}: TasksLabelFilterProps) {
  const options = useMemo<FilterComboboxOption[]>(
    () => labels.map((l) => ({ id: l.id, label: l.name, swatch: l.color })),
    [labels],
  )

  return (
    <FilterCombobox
      label="Étiquettes"
      options={options}
      selected={labelIds}
      onChange={onLabelIdsChange}
      placeholder="Rechercher une étiquette…"
      emptyLabel="Aucune étiquette trouvée"
    />
  )
}
