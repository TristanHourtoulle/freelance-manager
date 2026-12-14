import type { CSSProperties } from "react"
import { Icon } from "@/components/ui/icon"
import type { TaskLabelDTO } from "@/domain/labels/types"
import { deriveLabelColors } from "./label-color"

/**
 * Props of the {@link LabelChip} component.
 */
export interface LabelChipProps {
  label: TaskLabelDTO
  size?: "sm" | "md"
  /** When provided, a remove button is rendered inside the chip. */
  onRemove?: () => void
}

/**
 * Props of the {@link LabelChipList} component.
 */
export interface LabelChipListProps {
  labels: readonly TaskLabelDTO[]
  /** Maximum chips shown before collapsing the rest into a "+N" counter. */
  max?: number
}

/**
 * Colored pill for one task label, with a truncated name (full name in the
 * tooltip) and an optional accessible remove button.
 *
 * @param props - The `label` to display, its `size` and an optional `onRemove`.
 * @returns The chip element.
 */
export function LabelChip({ label, size = "md", onRemove }: LabelChipProps) {
  const colors = deriveLabelColors(label.color)
  const style: CSSProperties = {
    background: colors.background,
    color: colors.text,
    borderColor: colors.border,
  }
  return (
    <span
      className={`label-chip label-chip-${size}`}
      style={style}
      title={label.name}
    >
      <span className="label-chip-text">{label.name}</span>
      {onRemove && (
        <button
          type="button"
          className="label-chip-remove"
          aria-label={`Retirer l'étiquette ${label.name}`}
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
        >
          <Icon name="x" size={size === "sm" ? 9 : 10} aria-hidden="true" />
        </button>
      )}
    </span>
  )
}

/**
 * Row of label chips capped at `max`, with a "+N" counter for the overflow.
 *
 * @param props - The `labels` to show and the optional `max` visible count.
 * @returns The chip list, or null when there are no labels.
 */
export function LabelChipList({ labels, max }: LabelChipListProps) {
  if (labels.length === 0) return null
  const limit =
    max === undefined || !Number.isFinite(max)
      ? labels.length
      : Math.max(0, Math.floor(max))
  const visible = labels.slice(0, limit)
  const hidden = labels.length - visible.length
  return (
    <span className="label-chip-list">
      {visible.map((label) => (
        <LabelChip key={label.id} label={label} size="sm" />
      ))}
      {hidden > 0 && (
        <span
          className="label-chip label-chip-sm label-chip-more"
          title={labels
            .slice(limit)
            .map((l) => l.name)
            .join(", ")}
        >
          +{hidden}
        </span>
      )}
    </span>
  )
}
