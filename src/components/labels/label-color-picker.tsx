"use client"

import { useRef, type KeyboardEvent } from "react"
import { LABEL_COLORS } from "@/domain/labels/types"
import { normalizeLabelHex } from "./label-color"

/**
 * Props of the {@link LabelColorPicker} component.
 */
export interface LabelColorPickerProps {
  value: string
  onChange: (hex: string) => void
}

/**
 * Radio-group grid of the label palette. A current color outside the palette
 * is appended as an extra selected swatch so it is never silently lost.
 *
 * Arrow keys move the selection (roving tabindex, wrapping around).
 *
 * @param props - The current `value` (hex) and the `onChange` callback.
 * @returns The swatch grid.
 */
export function LabelColorPicker({ value, onChange }: LabelColorPickerProps) {
  const current = normalizeLabelHex(value)
  const palette: readonly string[] = LABEL_COLORS
  const colors = palette.includes(current) ? palette : [...palette, current]
  const refs = useRef(new Map<string, HTMLButtonElement>())

  function move(index: number, delta: number) {
    const next = colors[(index + delta + colors.length) % colors.length]
    if (next === undefined) return
    onChange(next)
    refs.current.get(next)?.focus()
  }

  function onKeyDown(e: KeyboardEvent, index: number) {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault()
      move(index, 1)
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault()
      move(index, -1)
    }
  }

  return (
    <div
      className="label-color-picker"
      role="radiogroup"
      aria-label="Couleur de l'étiquette"
    >
      {colors.map((hex, index) => {
        const checked = hex === current
        return (
          <button
            key={hex}
            ref={(el) => {
              if (el) refs.current.set(hex, el)
              else refs.current.delete(hex)
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={hex}
            tabIndex={checked ? 0 : -1}
            className="label-swatch"
            style={{ background: hex }}
            onClick={() => onChange(hex)}
            onKeyDown={(e) => onKeyDown(e, index)}
          />
        )
      })}
    </div>
  )
}
