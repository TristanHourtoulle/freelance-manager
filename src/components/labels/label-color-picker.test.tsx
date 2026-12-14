import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { LABEL_COLORS } from "@/domain/labels/types"
import {
  LabelColorPicker,
  type LabelColorPickerProps,
} from "./label-color-picker"

function renderPicker(overrides: Partial<LabelColorPickerProps> = {}) {
  const onChange = vi.fn()
  const view = render(
    <LabelColorPicker
      value={LABEL_COLORS[0]}
      onChange={onChange}
      {...overrides}
    />,
  )
  return { onChange, ...view }
}

function radioAt(index: number): HTMLElement {
  const radio = screen.getAllByRole("radio")[index]
  if (!radio) throw new Error(`No radio at index ${index}`)
  return radio
}

describe("LabelColorPicker", () => {
  it("should render one radio per palette color in a radiogroup", () => {
    renderPicker()
    expect(screen.getByRole("radiogroup")).toBeInTheDocument()
    expect(screen.getAllByRole("radio")).toHaveLength(10)
  })

  it("should check only the radio matching the value", () => {
    renderPicker({ value: LABEL_COLORS[3] })
    const checked = screen
      .getAllByRole("radio")
      .filter((r) => r.getAttribute("aria-checked") === "true")
    expect(checked).toHaveLength(1)
    expect(checked[0]).toHaveAttribute("aria-label", LABEL_COLORS[3])
  })

  it("should make only the checked radio tabbable", () => {
    renderPicker({ value: LABEL_COLORS[2] })
    const tabbable = screen
      .getAllByRole("radio")
      .filter((r) => r.getAttribute("tabindex") === "0")
    expect(tabbable).toHaveLength(1)
    expect(tabbable[0]).toHaveAttribute("aria-label", LABEL_COLORS[2])
  })

  it("should make the first radio tabbable when the value is off palette", () => {
    renderPicker({ value: "#123456" })
    expect(radioAt(0)).toHaveAttribute("tabindex", "0")
  })

  it("should call onChange when a swatch is clicked", () => {
    const { onChange } = renderPicker()
    fireEvent.click(radioAt(4))
    expect(onChange).toHaveBeenCalledWith(LABEL_COLORS[4])
  })

  it.each([
    ["ArrowRight", 0, 1],
    ["ArrowLeft", 3, 2],
    ["ArrowDown", 1, 6],
    ["ArrowUp", 7, 2],
    ["ArrowLeft", 0, 9],
    ["ArrowRight", 9, 0],
    ["ArrowDown", 8, 3],
    ["ArrowUp", 2, 7],
  ])(
    "should handle %s from index %i by selecting index %i",
    (key, from, to) => {
      const { onChange } = renderPicker({ value: LABEL_COLORS[from] })
      fireEvent.keyDown(radioAt(from), { key })
      expect(onChange).toHaveBeenCalledWith(LABEL_COLORS[to])
      expect(document.activeElement).toBe(radioAt(to))
    },
  )

  it("should ignore other keys", () => {
    const { onChange } = renderPicker()
    fireEvent.keyDown(radioAt(0), { key: "a" })
    expect(onChange).not.toHaveBeenCalled()
  })
})
