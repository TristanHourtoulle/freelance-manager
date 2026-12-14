import { useState } from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { SortMenu, type SortMenuOption } from "./sort-menu"

type Id = "default" | "recent" | "oldest"

const OPTIONS: SortMenuOption<Id>[] = [
  { id: "default", label: "Défaut" },
  { id: "recent", label: "Récentes d'abord" },
  { id: "oldest", label: "Anciennes d'abord" },
]

function Harness({
  initial = "default",
  onChangeSpy,
}: {
  initial?: Id
  onChangeSpy?: (id: Id) => void
}) {
  const [value, setValue] = useState<Id>(initial)
  return (
    <SortMenu
      label="Trier"
      options={OPTIONS}
      value={value}
      onChange={(id) => {
        onChangeSpy?.(id)
        setValue(id)
      }}
    />
  )
}

function trigger() {
  return screen.getByRole("button", { name: /^Trier/ })
}

describe("SortMenu", () => {
  it("should show the current choice on the closed trigger when rendered", () => {
    render(<Harness initial="recent" />)

    expect(trigger()).toHaveAccessibleName("Trier : Récentes d'abord")
    expect(trigger()).toHaveAttribute("aria-haspopup", "listbox")
    expect(trigger()).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
  })

  it("should open a listbox with the selected option flagged when the trigger is clicked", () => {
    render(<Harness initial="oldest" />)

    fireEvent.click(trigger())

    expect(trigger()).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByRole("listbox", { name: "Trier" })).toBeInTheDocument()
    expect(screen.getAllByRole("option")).toHaveLength(3)
    expect(screen.getByRole("option", { name: "Anciennes d'abord" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(screen.getByRole("option", { name: "Défaut" })).toHaveAttribute(
      "aria-selected",
      "false",
    )
  })

  it("should call onChange and close when an option is clicked", () => {
    const spy = vi.fn()
    render(<Harness onChangeSpy={spy} />)

    fireEvent.click(trigger())
    fireEvent.click(screen.getByRole("option", { name: "Récentes d'abord" }))

    expect(spy).toHaveBeenCalledWith("recent")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    expect(trigger()).toHaveAccessibleName("Trier : Récentes d'abord")
  })

  it("should open on ArrowDown and move focus into the listbox", () => {
    render(<Harness />)

    fireEvent.keyDown(trigger(), { key: "ArrowDown" })

    const list = screen.getByRole("listbox")
    expect(document.activeElement).toBe(list)
    expect(list).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Défaut" }).id,
    )
  })

  it("should pick the highlighted option with ArrowDown then Enter", () => {
    const spy = vi.fn()
    render(<Harness onChangeSpy={spy} />)

    fireEvent.click(trigger())
    const list = screen.getByRole("listbox")
    fireEvent.keyDown(list, { key: "ArrowDown" })
    fireEvent.keyDown(list, { key: "ArrowDown" })
    fireEvent.keyDown(list, { key: "Enter" })

    expect(spy).toHaveBeenCalledWith("oldest")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
  })

  it("should pick the highlighted option with Space", () => {
    const spy = vi.fn()
    render(<Harness onChangeSpy={spy} />)

    fireEvent.click(trigger())
    const list = screen.getByRole("listbox")
    fireEvent.keyDown(list, { key: "ArrowDown" })
    fireEvent.keyDown(list, { key: " " })

    expect(spy).toHaveBeenCalledWith("recent")
  })

  it("should clamp the highlight at both ends and support Home and End", () => {
    const spy = vi.fn()
    render(<Harness onChangeSpy={spy} />)

    fireEvent.click(trigger())
    const list = screen.getByRole("listbox")
    fireEvent.keyDown(list, { key: "ArrowUp" })
    expect(list).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Défaut" }).id,
    )
    fireEvent.keyDown(list, { key: "End" })
    fireEvent.keyDown(list, { key: "ArrowDown" })
    expect(list).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Anciennes d'abord" }).id,
    )
    fireEvent.keyDown(list, { key: "Home" })
    fireEvent.keyDown(list, { key: "Enter" })

    expect(spy).toHaveBeenCalledWith("default")
  })

  it("should close without changing anything and refocus the trigger on Escape", () => {
    const spy = vi.fn()
    render(<Harness onChangeSpy={spy} />)

    fireEvent.click(trigger())
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" })

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(trigger())
  })

  it("should close on an outside click or touch without changing anything", () => {
    const spy = vi.fn()
    render(<Harness onChangeSpy={spy} />)

    fireEvent.click(trigger())
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()

    fireEvent.click(trigger())
    fireEvent.touchStart(document.body)
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
  })

  it("should close when the trigger is clicked again", () => {
    render(<Harness />)

    fireEvent.click(trigger())
    fireEvent.click(trigger())

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
  })

  it("should fall back to the first option when the value matches no option", () => {
    render(
      <SortMenu
        label="Trier"
        options={OPTIONS}
        value={"unknown" as Id}
        onChange={() => undefined}
      />,
    )

    expect(trigger()).toHaveAccessibleName("Trier : Défaut")
  })

  it("should never render a native select", () => {
    const { container } = render(<Harness />)

    fireEvent.click(trigger())

    expect(container.querySelector("select")).toBeNull()
  })
})
