import { parseIdListParam } from "@/components/tasks/use-tasks-selection"

/** Task origins that can narrow the Tasks page. */
export type TaskSourceId = "LINEAR" | "REGIE" | "MANUAL"

/** Sortable columns of the Tasks page. */
export type TaskSortId = "createdAt" | "estimate"

/** Sort direction. */
export type TaskSortOrder = "asc" | "desc"

/** Status chips of the Tasks page (`invoiced` is the mobile-only chip). */
export type TaskStatusChipId =
  | "all"
  | "pending"
  | "done"
  | "in_progress"
  | "non_billable"
  | "invoiced"

/** Task statuses the API accepts in its `status` list. */
export type TaskApiStatus = "PENDING_INVOICE" | "DONE" | "IN_PROGRESS"

/** Filters carried by the Tasks page query string (besides client/project). */
export interface TasksUrlFilters {
  status: TaskStatusChipId
  sources: TaskSourceId[]
  labelIds: string[]
  sort: TaskSortId | null
  order: TaskSortOrder
}

/** API params a status chip stands for. */
export interface TaskChipApiParams {
  status?: TaskApiStatus[]
  billable?: boolean
  invoiced?: boolean
}

/** Minimal reader satisfied by `URLSearchParams` and Next's search params. */
export interface SearchParamsReader {
  get(name: string): string | null
}

/** Chip the Tasks page opens on: ready-to-bill tasks. */
export const DEFAULT_TASK_STATUS_CHIP: TaskStatusChipId = "pending"

/** Sort direction used when none is given. */
export const DEFAULT_TASK_SORT_ORDER: TaskSortOrder = "desc"

/** Every source, in canonical order (also the serialization order). */
export const TASK_SOURCE_IDS: readonly TaskSourceId[] = [
  "LINEAR",
  "REGIE",
  "MANUAL",
]

const STATUS_CHIP_IDS: readonly TaskStatusChipId[] = [
  "all",
  "pending",
  "done",
  "in_progress",
  "non_billable",
  "invoiced",
]

const SORT_IDS: readonly TaskSortId[] = ["createdAt", "estimate"]

const WORKING_STATUSES: readonly TaskApiStatus[] = [
  "PENDING_INVOICE",
  "DONE",
  "IN_PROGRESS",
]

function isStatusChip(value: string | null): value is TaskStatusChipId {
  return STATUS_CHIP_IDS.some((id) => id === value)
}

function isSortId(value: string | null): value is TaskSortId {
  return SORT_IDS.some((id) => id === value)
}

function isSortOrder(value: string | null): value is TaskSortOrder {
  return value === "asc" || value === "desc"
}

/** Value of the source segmented control: one source, none, or several. */
export type TaskSourceChipId = "all" | TaskSourceId

/** Segments of the source filter, in display order (French UI copy). */
export const TASK_SOURCE_CHIP_OPTIONS: readonly {
  id: TaskSourceChipId
  label: string
}[] = [
  { id: "all", label: "Tout" },
  { id: "LINEAR", label: "Linear" },
  { id: "REGIE", label: "Régie" },
  { id: "MANUAL", label: "Manuelle" },
]

/**
 * Maps the selected sources to the segment that should appear pressed.
 * Several sources (hand-written or shared URL) match no single segment, so
 * "multiple" is returned and no segment is shown pressed, instead of
 * misreporting "Tout" while the server filters on those sources.
 *
 * @param sources - The selected sources (possibly empty).
 * @returns "all" when empty, the source when exactly one, else "multiple".
 */
export function sourceToChipValue(
  sources: readonly TaskSourceId[],
): TaskSourceChipId | "multiple" {
  const [first] = sources
  if (first === undefined) return "all"
  return sources.length === 1 ? first : "multiple"
}

/**
 * Dedupes a source list and puts it in canonical order, so equivalent
 * selections always serialize (and cache) identically.
 *
 * @param sources - Any list of source ids, possibly with duplicates.
 * @returns The distinct sources in canonical order.
 */
export function normalizeSources(
  sources: readonly TaskSourceId[],
): TaskSourceId[] {
  return TASK_SOURCE_IDS.filter((id) => sources.includes(id))
}

/**
 * Trims, drops empty entries, dedupes and sorts a label id list, so equivalent
 * selections always serialize (and cache) identically.
 *
 * @param ids - Any list of label ids, possibly with blanks and duplicates.
 * @returns The distinct non-blank ids, sorted.
 */
export function normalizeLabelIds(ids: readonly string[]): string[] {
  const cleaned = ids.map((id) => id.trim()).filter(Boolean)
  return [...new Set(cleaned)].toSorted()
}

/**
 * Reads the Tasks page filters from the query string. Invalid or unknown
 * values silently fall back to their defaults; this never throws.
 *
 * @param search - The current search params (`status`, `source`, `sort`, `order`).
 * @returns The parsed filters, with defaults filled in.
 */
export function parseTasksFilters(search: SearchParamsReader): TasksUrlFilters {
  const rawStatus = search.get("status")
  const rawSort = search.get("sort")
  const rawOrder = search.get("order")
  const rawSources = (search.get("source") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part): part is TaskSourceId =>
      TASK_SOURCE_IDS.some((id) => id === part),
    )
  const sort = isSortId(rawSort) ? rawSort : null
  return {
    status: isStatusChip(rawStatus) ? rawStatus : DEFAULT_TASK_STATUS_CHIP,
    sources: normalizeSources(rawSources),
    labelIds: normalizeLabelIds(parseIdListParam(search, "labelIds")),
    sort,
    order:
      sort && isSortOrder(rawOrder) ? rawOrder : DEFAULT_TASK_SORT_ORDER,
  }
}

/**
 * Writes the Tasks page filters as query params. Defaults are omitted so the
 * default URL stays clean; `order` is only written alongside a `sort`.
 *
 * @param filters - The filters to write.
 * @returns A new `URLSearchParams` holding only the non-default values.
 */
export function serializeTasksFilters(
  filters: TasksUrlFilters,
): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.status !== DEFAULT_TASK_STATUS_CHIP)
    params.set("status", filters.status)
  const sources = normalizeSources(filters.sources)
  if (sources.length > 0) params.set("source", sources.join(","))
  const labelIds = normalizeLabelIds(filters.labelIds)
  if (labelIds.length > 0) params.set("labelIds", labelIds.join(","))
  if (filters.sort) {
    params.set("sort", filters.sort)
    if (filters.order !== DEFAULT_TASK_SORT_ORDER)
      params.set("order", filters.order)
  }
  return params
}

/** Everything on the Tasks page that can narrow or reorder the list. */
export interface TaskFilterActivity {
  searchTerm: string
  status: TaskStatusChipId
  sources: readonly TaskSourceId[]
  clientIds: readonly string[]
  projectIds: readonly string[]
  labelIds: readonly string[]
  sort: TaskSortId | null
}

/**
 * Tells whether any filter or sort differs from the page's pristine state.
 *
 * @param activity - Current search text, status chip, sources, client, project and label selection, and sort.
 * @returns True when at least one of them is active; whitespace-only search and the default status chip do not count.
 */
export function hasActiveTaskFilters(activity: TaskFilterActivity): boolean {
  return (
    activity.searchTerm.trim() !== "" ||
    activity.status !== DEFAULT_TASK_STATUS_CHIP ||
    activity.sources.length > 0 ||
    activity.clientIds.length > 0 ||
    activity.projectIds.length > 0 ||
    activity.labelIds.length > 0 ||
    activity.sort !== null
  )
}

/**
 * Maps a status chip to the API params that implement it.
 *
 * @param chip - The selected status chip.
 * @returns The `status` / `billable` / `invoiced` params to send to the API.
 */
export function statusChipToApi(chip: TaskStatusChipId): TaskChipApiParams {
  switch (chip) {
    case "pending":
      return { status: ["PENDING_INVOICE"] }
    case "done":
      return { status: ["DONE"] }
    case "in_progress":
      return { status: ["IN_PROGRESS"] }
    case "non_billable":
      return { status: [...WORKING_STATUSES], billable: false }
    case "invoiced":
      return { invoiced: true }
    case "all":
      return { status: [...WORKING_STATUSES] }
  }
}
