import type { CSSProperties } from "react"
import { Icon } from "@/components/ui/icon"
import type { TaskLabelDTO } from "@/domain/labels/types"
import { getLabelColors } from "./label-color"

/**
 * Props of {@link LabelChip}.
 */
export interface LabelChipProps {
  label: TaskLabelDTO
  size?: "sm" | "md"
  onRemove?: () => void
}

/**
 * Props of {@link LabelChipList}.
 */
export interface LabelChipListProps {
  labels: readonly TaskLabelDTO[]
  max?: number
}

/**
 * Colored label pill: tinted background and readable text derived from the
 * label color, truncated name (full name in `title`) and an optional remove
 * button named after the label.
 *
 * @param props - The `label` to show, its `size` (sm by default) and an optional `onRemove` handler.
 * @returns The chip element.
 */
export function LabelChip({ label, size = "sm", onRemove }: LabelChipProps) {
  const colors = getLabelColors(label.color)
  const style: CSSProperties & Record<`--${string}`, string> = {
    "--label-bg": colors.background,
    "--label-fg": colors.text,
    "--label-border": colors.border,
  }
  return (
    <span className={`label-chip label-chip-${size}`} style={style}>
      <span className="label-chip-text" title={label.name}>
        {label.name}
      </span>
      {onRemove && (
        <button
          type="button"
          className="label-chip-remove"
          aria-label={`Retirer l'étiquette ${label.name}`}
          onClick={onRemove}
        >
          <Icon name="x" size={10} />
        </button>
      )}
    </span>
  )
}

/**
 * Row of label chips capped at `max`, with a "+N" counter for the rest.
 *
 * @param props - The `labels` to show and the optional `max` visible chips (unlimited by default).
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
      {visible.map((l) => (
        <LabelChip key={l.id} label={l} />
      ))}
      {hidden > 0 && (
        <span
          className="label-chip-more num"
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
