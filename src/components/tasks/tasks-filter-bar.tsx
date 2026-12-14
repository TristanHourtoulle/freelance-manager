"use client"

import { Icon } from "@/components/ui/icon"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { TasksSelectionFilter } from "@/components/tasks/tasks-selection-filter"
import { TasksLabelFilter } from "@/components/tasks/tasks-label-filter"
import type { LabelDTO } from "@/domain/labels/types"
import type { ClientDTO } from "@/hooks/use-clients"
import type { ProjectDTO } from "@/hooks/use-projects"
import type { TaskCountsSummary } from "@/hooks/use-tasks"
import type { TasksSelection } from "@/components/tasks/use-tasks-selection"
import { SortMenu } from "@/components/ui/sort-menu"
import {
  TASK_SOURCE_CHIP_OPTIONS,
  sourceToChipValue,
  type TaskSortId,
  type TaskSortOrder,
  type TaskSourceChipId,
  type TaskSourceId,
  type TaskStatusChipId,
} from "@/components/tasks/tasks-filters"
import {
  TASK_SORT_OPTIONS,
  fromSortOptionId,
  toSortOptionId,
} from "@/components/tasks/tasks-sort-options"

/**
 * Props of the Tasks page filter bar.
 */
export interface TasksFilterBarProps {
  searchTerm: string
  onSearchTermChange: (value: string) => void
  statusFilter: TaskStatusChipId
  onStatusFilterChange: (value: TaskStatusChipId) => void
  sources: readonly TaskSourceId[]
  onSourcesChange: (sources: TaskSourceId[]) => void
  sort: TaskSortId | null
  order: TaskSortOrder
  onSortChange: (sort: TaskSortId | null, order: TaskSortOrder) => void
  counts: TaskCountsSummary | undefined
  clients: readonly ClientDTO[]
  projects: readonly ProjectDTO[]
  clientIds: readonly string[]
  projectIds: readonly string[]
  onSelectionChange: (selection: TasksSelection) => void
  labels: readonly LabelDTO[]
  labelIds: readonly string[]
  onLabelIdsChange: (labelIds: string[]) => void
  /** Whether any filter or sort is active; the reset button only shows then. */
  hasActiveFilters: boolean
  onReset: () => void
}

/**
 * The Tasks page filter row: free-text search, status and source segmented
 * controls, a sort menu, one client/project multi-select and one label
 * multi-select ({@link FilterCombobox}). Status, source and sort are URL-backed by the
 * caller; this component is purely controlled.
 *
 * Inside the combobox, clients form the first section and projects are
 * grouped under their client. When clients are selected, project options
 * narrow to those clients' projects, so an impossible client × project
 * combination cannot be built. The combobox emits one flat id array; this
 * component partitions it back into `clientIds` / `projectIds`, keeping ids
 * that are not in the loaded lists in their previous bucket so URL-driven
 * selections survive a partially loaded page.
 *
 * @param props - Controlled search / status / selection state plus the
 * clients, projects and server counts feeding the controls.
 * @returns The filter row.
 */
export function TasksFilterBar({
  searchTerm,
  onSearchTermChange,
  statusFilter,
  onStatusFilterChange,
  sources,
  onSourcesChange,
  sort,
  order,
  onSortChange,
  counts,
  clients,
  projects,
  clientIds,
  projectIds,
  onSelectionChange,
  labels,
  labelIds,
  onLabelIdsChange,
  hasActiveFilters,
  onReset,
}: TasksFilterBarProps) {
  const sourceValue = sourceToChipValue(sources)

  return (
    <div
      style={{
        marginBottom: 14,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      {/* Row 1 keeps a fixed height so the reset button never shifts row 2. */}
      <div
        className="row gap-12"
        data-testid="tasks-filter-row-search"
        style={{ minHeight: 36 }}
      >
        <div style={{ position: "relative", flex: "0 0 320px", width: 320 }}>
          <Icon
            name="search"
            size={14}
            className="muted"
            style={{ position: "absolute", left: 12, top: 10 }}
          />
          <input
            className="input"
            style={{ paddingLeft: 34 }}
            placeholder="Rechercher par ID ou titre…"
            value={searchTerm}
            onChange={(e) => onSearchTermChange(e.target.value)}
          />
        </div>
        {hasActiveFilters && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onReset}>
            <Icon name="x" size={12} />
            Réinitialiser les filtres
          </button>
        )}
      </div>
      <div
        className="row gap-12"
        data-testid="tasks-filter-row-controls"
        style={{ flexWrap: "wrap" }}
      >
        <SegmentedControl<TaskStatusChipId>
          options={[
            { id: "all", label: "Tout", count: counts?.all },
            { id: "pending", label: "À facturer", count: counts?.pending },
            { id: "done", label: "Done", count: counts?.done },
            {
              id: "in_progress",
              label: "In progress",
              count: counts?.in_progress,
            },
            {
              id: "non_billable",
              label: "Non facturable",
              count: counts?.non_billable,
            },
          ]}
          value={statusFilter}
          onChange={onStatusFilterChange}
          label="Filtrer par statut"
        />
        <SegmentedControl<TaskSourceChipId | "multiple">
          options={TASK_SOURCE_CHIP_OPTIONS}
          value={sourceValue}
          onChange={(id) => {
            if (id === "multiple") return
            onSourcesChange(id === "all" ? [] : [id])
          }}
          label="Filtrer par source"
        />
        <SortMenu
          label="Trier"
          options={TASK_SORT_OPTIONS}
          value={toSortOptionId(sort, order)}
          onChange={(id) => {
            const next = fromSortOptionId(id)
            onSortChange(next.sort, next.order)
          }}
        />
        <TasksSelectionFilter
          clients={clients}
          projects={projects}
          clientIds={clientIds}
          projectIds={projectIds}
          onSelectionChange={onSelectionChange}
        />
        <TasksLabelFilter
          labels={labels}
          labelIds={labelIds}
          onLabelIdsChange={onLabelIdsChange}
        />
      </div>
    </div>
  )
}
