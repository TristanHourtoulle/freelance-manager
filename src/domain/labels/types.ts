export const LABEL_NAME_MAX_LENGTH = 40
export const LABEL_COLORS = [
  // palette proposed by the UI, lowercase hex values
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
  color: string // "#rrggbb"
}

/** Label as returned by /api/labels. */
export interface LabelDTO extends TaskLabelDTO {
  taskCount: number
  createdAt: string
}
