export const LABEL_NAME_MAX_LENGTH = 40

/** Palette offered by the UI; lowercase hex values. */
export const LABEL_COLORS = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#6366f1",
  "#a855f7",
  "#ec4899",
  "#64748b",
] as const

export const MAX_LABELS_PER_TASK = 20

/** Light label, embedded in each task. */
export interface TaskLabelDTO {
  id: string
  name: string
  /** "#rrggbb" */
  color: string
}

/** Label as returned by /api/labels. */
export interface LabelDTO extends TaskLabelDTO {
  taskCount: number
  createdAt: string
}
