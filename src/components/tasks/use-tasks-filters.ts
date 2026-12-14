"use client"

import { useCallback, useMemo } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  parseIdListParam,
  pruneProjectIds,
  type ProjectClientLink,
  type TasksSelection,
} from "@/components/tasks/use-tasks-selection"
import {
  DEFAULT_TASK_SORT_ORDER,
  DEFAULT_TASK_STATUS_CHIP,
  parseTasksFilters,
  serializeTasksFilters,
  type TaskSortId,
  type TaskSortOrder,
  type TaskSourceId,
  type TaskStatusChipId,
  type TasksUrlFilters,
} from "@/components/tasks/tasks-filters"

/** Every query param this hook owns; anything else is left untouched. */
const MANAGED_PARAMS = [
  "status",
  "source",
  "sort",
  "order",
  "labelIds",
  "clientId",
  "clientIds",
  "projectId",
  "projectIds",
] as const

interface FiltersState extends TasksUrlFilters, TasksSelection {}

/**
 * URL-backed filters of the Tasks page: status chip, sources, labels, sort, and
 * the client/project selection.
 *
 * Superset of `useTasksSelection`. Every write goes through `router.replace`
 * with `scroll: false` (no history entry, no page jump), preserves query
 * params it does not own, omits default values, and prunes selected projects
 * whose client leaves the selection.
 *
 * @param projects - Known projects, used to prune impossible selections.
 * @returns The current filters plus one setter per filter and `resetFilters`.
 */
export function useTasksFilters(projects: readonly ProjectClientLink[]) {
  const router = useRouter()
  const pathname = usePathname()
  const search = useSearchParams()

  const urlFilters = useMemo(() => parseTasksFilters(search), [search])
  const clientIds = useMemo(
    () => parseIdListParam(search, "clientIds", "clientId"),
    [search],
  )
  const projectIds = useMemo(
    () => parseIdListParam(search, "projectIds", "projectId"),
    [search],
  )

  const current: FiltersState = useMemo(
    () => ({ ...urlFilters, clientIds, projectIds }),
    [urlFilters, clientIds, projectIds],
  )

  const write = useCallback(
    (patch: Partial<FiltersState>) => {
      const next: FiltersState = { ...current, ...patch }
      const params = new URLSearchParams(search.toString())
      for (const key of MANAGED_PARAMS) params.delete(key)
      for (const [key, value] of serializeTasksFilters(next))
        params.set(key, value)
      const prunedProjectIds = pruneProjectIds(
        next.projectIds,
        next.clientIds,
        projects,
      )
      if (next.clientIds.length > 0)
        params.set("clientIds", next.clientIds.join(","))
      if (prunedProjectIds.length > 0)
        params.set("projectIds", prunedProjectIds.join(","))
      const qs = params.toString()
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [current, search, projects, router, pathname],
  )

  const setStatus = useCallback(
    (status: TaskStatusChipId) => write({ status }),
    [write],
  )
  const setSources = useCallback(
    (sources: TaskSourceId[]) => write({ sources }),
    [write],
  )
  const setLabelIds = useCallback(
    (labelIds: string[]) => write({ labelIds }),
    [write],
  )
  const setSort = useCallback(
    (sort: TaskSortId | null, order: TaskSortOrder = DEFAULT_TASK_SORT_ORDER) =>
      write({ sort, order }),
    [write],
  )
  const setSelection = useCallback(
    (selection: TasksSelection) => write(selection),
    [write],
  )
  const resetFilters = useCallback(
    () =>
      write({
        status: DEFAULT_TASK_STATUS_CHIP,
        sources: [],
        labelIds: [],
        sort: null,
        order: DEFAULT_TASK_SORT_ORDER,
        clientIds: [],
        projectIds: [],
      }),
    [write],
  )

  return {
    ...current,
    setStatus,
    setSources,
    setLabelIds,
    setSort,
    setSelection,
    resetFilters,
  }
}
