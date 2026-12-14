import { useState } from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { LABEL_COLORS } from "@/domain/labels/types"
import { LabelColorPicker } from "./label-color-picker"

function Harness({
  initial,
  spy,
}: {
  initial: string
  spy?: (hex: string) => void
}) {
  const [value, setValue] = useState(initial)
  return (
    <LabelColorPicker
      value={value}
      onChange={(hex) => {
        spy?.(hex)
        setValue(hex)
      }}
    />
  )
}

describe("LabelColorPicker", () => {
  it("should render a radiogroup with one radio per palette color", () => {
    render(<Harness initial={LABEL_COLORS[0]} />)
    expect(screen.getByRole("radiogroup")).toBeInTheDocument()
    expect(screen.getAllByRole("radio")).toHaveLength(LABEL_COLORS.length)
    expect(screen.getByRole("radio", { name: LABEL_COLORS[0] })).toBeChecked()
  })

  it("should select a color on click", () => {
    const spy = vi.fn()
    render(<Harness initial={LABEL_COLORS[0]} spy={spy} />)
    fireEvent.click(screen.getByRole("radio", { name: LABEL_COLORS[3] }))
    expect(spy).toHaveBeenCalledWith(LABEL_COLORS[3])
    expect(screen.getByRole("radio", { name: LABEL_COLORS[3] })).toBeChecked()
  })

  it("should move the selection with arrow keys and wrap around", () => {
    render(<Harness initial={LABEL_COLORS[0]} />)
    fireEvent.keyDown(screen.getByRole("radio", { name: LABEL_COLORS[0] }), {
      key: "ArrowLeft",
    })
    const last = LABEL_COLORS[LABEL_COLORS.length - 1]
    expect(screen.getByRole("radio", { name: last })).toBeChecked()
    fireEvent.keyDown(screen.getByRole("radio", { name: last }), {
      key: "ArrowRight",
    })
    expect(screen.getByRole("radio", { name: LABEL_COLORS[0] })).toBeChecked()
  })

  it("should move the selection with ArrowDown and ArrowUp", () => {
    render(<Harness initial={LABEL_COLORS[0]} />)
    fireEvent.keyDown(screen.getByRole("radio", { name: LABEL_COLORS[0] }), {
      key: "ArrowDown",
    })
    expect(screen.getByRole("radio", { name: LABEL_COLORS[1] })).toBeChecked()
    fireEvent.keyDown(screen.getByRole("radio", { name: LABEL_COLORS[1] }), {
      key: "ArrowUp",
    })
    expect(screen.getByRole("radio", { name: LABEL_COLORS[0] })).toBeChecked()
  })

  it("should use a roving tabindex on the checked swatch only", () => {
    render(<Harness initial={LABEL_COLORS[1]} />)
    const radios = screen.getAllByRole("radio")
    expect(radios.filter((r) => r.tabIndex === 0)).toHaveLength(1)
    expect(screen.getByRole("radio", { name: LABEL_COLORS[1] }).tabIndex).toBe(
      0,
    )
  })

  it("should show an out-of-palette color as an extra selected swatch", () => {
    render(<Harness initial="#123ABC" />)
    expect(screen.getAllByRole("radio")).toHaveLength(LABEL_COLORS.length + 1)
    expect(screen.getByRole("radio", { name: "#123abc" })).toBeChecked()
  })

  it("should show the neutral fallback as selected when the value is invalid", () => {
    render(<Harness initial="" />)
    expect(
      screen.getAllByRole("radio").filter((r) => r.ariaChecked === "true"),
    ).toHaveLength(1)
  })
})
