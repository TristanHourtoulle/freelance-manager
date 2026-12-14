"use client"

import { useRef, type KeyboardEvent } from "react"
import { Icon } from "@/components/ui/icon"
import { LABEL_COLORS } from "@/domain/labels/types"
import { getLabelColorName } from "./label-color-names"

/**
 * Props of {@link LabelColorPicker}.
 */
export interface LabelColorPickerProps {
  value: string
  onChange: (hex: string) => void
}

const COLUMNS = 5

/**
 * Palette of label colors as an accessible radiogroup with a roving tabindex.
 * Arrow keys move and select (left/right step by one, up/down by a row, both
 * wrapping around). When `value` is not in the palette, the first swatch is
 * the tab stop.
 *
 * @param props - Controlled `value` (hex) and `onChange` receiving the picked hex.
 * @returns The swatch grid.
 */
export function LabelColorPicker({ value, onChange }: LabelColorPickerProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const total = LABEL_COLORS.length
  const selectedIndex = LABEL_COLORS.findIndex((c) => c === value)
  const tabStop = selectedIndex === -1 ? 0 : selectedIndex

  function move(from: number, delta: number) {
    const next = (from + delta + total) % total
    const color = LABEL_COLORS[next]
    if (!color) return
    refs.current[next]?.focus()
    onChange(color)
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const deltas: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: COLUMNS,
      ArrowUp: -COLUMNS,
    }
    const delta = deltas[e.key]
    if (delta === undefined) return
    e.preventDefault()
    move(index, delta)
  }

  return (
    <div className="label-color-picker" role="radiogroup" aria-label="Couleur">
      {LABEL_COLORS.map((color, i) => {
        const checked = color === value
        return (
          <button
            key={color}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={getLabelColorName(color)}
            tabIndex={i === tabStop ? 0 : -1}
            className={"label-color-swatch" + (checked ? " is-selected" : "")}
            style={{ background: color }}
            onClick={() => onChange(color)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {checked && <Icon name="check" size={12} />}
          </button>
        )
      })}
    </div>
  )
}
