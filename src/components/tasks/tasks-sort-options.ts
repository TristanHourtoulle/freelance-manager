import type {
  TaskSortId,
  TaskSortOrder,
} from "@/components/tasks/tasks-filters"
import type { SortMenuOption } from "@/components/ui/sort-menu"

/** Choices of the Tasks sort menu; `default` means no explicit sort. */
export type TaskSortOptionId =
  | "default"
  | "createdAt:desc"
  | "createdAt:asc"
  | "estimate:desc"
  | "estimate:asc"

/** Sort menu options, in display order (French UI copy). */
export const TASK_SORT_OPTIONS: readonly SortMenuOption<TaskSortOptionId>[] = [
  { id: "default", label: "Défaut" },
  { id: "createdAt:desc", label: "Date · récentes d'abord" },
  { id: "createdAt:asc", label: "Date · anciennes d'abord" },
  { id: "estimate:desc", label: "Estimation · décroissante" },
  { id: "estimate:asc", label: "Estimation · croissante" },
]

/**
 * Converts the URL sort state into the sort menu choice.
 *
 * @param sort - The sorted column, or `null` for the default order.
 * @param order - The sort direction (ignored when `sort` is `null`).
 * @returns The matching menu option id.
 */
export function toSortOptionId(
  sort: TaskSortId | null,
  order: TaskSortOrder,
): TaskSortOptionId {
  if (sort === null) return "default"
  return `${sort}:${order}`
}

/**
 * Converts a sort menu choice back into the URL sort state.
 *
 * @param id - The chosen menu option id.
 * @returns The column (or `null` for the default order) and its direction.
 */
export function fromSortOptionId(id: TaskSortOptionId): {
  sort: TaskSortId | null
  order: TaskSortOrder
} {
  switch (id) {
    case "default":
      return { sort: null, order: "desc" }
    case "createdAt:desc":
      return { sort: "createdAt", order: "desc" }
    case "createdAt:asc":
      return { sort: "createdAt", order: "asc" }
    case "estimate:desc":
      return { sort: "estimate", order: "desc" }
    case "estimate:asc":
      return { sort: "estimate", order: "asc" }
  }
}
