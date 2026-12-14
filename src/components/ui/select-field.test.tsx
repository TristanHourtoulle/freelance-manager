import { useState } from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { SelectField, type SelectFieldOption } from "./select-field"

const OPTIONS: SelectFieldOption[] = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Bravo" },
  { id: "c", label: "Charlie" },
]

interface HarnessProps {
  options?: readonly SelectFieldOption[]
  initial?: string
  searchable?: boolean
  disabled?: boolean
  invalid?: boolean
  onChangeSpy?: (id: string) => void
}

function Harness({
  options = OPTIONS,
  initial = "",
  searchable,
  disabled,
  invalid,
  onChangeSpy,
}: HarnessProps) {
  const [value, setValue] = useState(initial)
  return (
    <div>
      <button type="button">outside</button>
      <SelectField
        label="Lettre"
        options={options}
        value={value}
        placeholder="Choisir une lettre…"
        searchable={searchable}
        searchPlaceholder="Rechercher une lettre…"
        emptyLabel="Aucune lettre"
        disabled={disabled}
        invalid={invalid}
        onChange={(id) => {
          onChangeSpy?.(id)
          setValue(id)
        }}
      />
    </div>
  )
}

function trigger() {
  return screen.getByRole("combobox", { name: "Lettre" })
}

function activeOptionId() {
  return screen.getByRole("listbox").getAttribute("aria-activedescendant")
}

describe("SelectField", () => {
  it("should show the placeholder when no option is selected", () => {
    render(<Harness />)

    expect(trigger()).toHaveTextContent("Choisir une lettre…")
    expect(trigger()).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByRole("listbox")).toBeNull()
  })

  it("should show the selected label and flag it in the open list", async () => {
    const user = userEvent.setup()
    render(<Harness initial="b" />)

    expect(trigger()).toHaveTextContent("Bravo")
    await user.click(trigger())

    expect(screen.getByRole("option", { name: "Bravo" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(screen.getByRole("option", { name: "Alpha" })).toHaveAttribute(
      "aria-selected",
      "false",
    )
  })

  it("should call onChange and close when an option is clicked", async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    render(<Harness onChangeSpy={spy} />)

    await user.click(trigger())
    await user.click(screen.getByRole("option", { name: "Charlie" }))

    expect(spy).toHaveBeenCalledWith("c")
    expect(trigger()).toHaveTextContent("Charlie")
    expect(screen.queryByRole("listbox")).toBeNull()
    expect(trigger()).toHaveFocus()
  })

  it("should open on ArrowDown and ArrowUp from the trigger", async () => {
    const user = userEvent.setup()
    render(<Harness />)

    trigger().focus()
    await user.keyboard("{ArrowDown}")
    expect(screen.getByRole("listbox")).toBeInTheDocument()

    await user.keyboard("{Escape}")
    expect(screen.queryByRole("listbox")).toBeNull()

    await user.keyboard("{ArrowUp}")
    expect(screen.getByRole("listbox")).toBeInTheDocument()
  })

  it("should move the highlight with ArrowDown and ArrowUp and stop at the bounds", async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(trigger())
    const options = screen.getAllByRole("option")

    expect(activeOptionId()).toBe(options[0]?.id)
    await user.keyboard("{ArrowUp}")
    expect(activeOptionId()).toBe(options[0]?.id)

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}")
    expect(activeOptionId()).toBe(options[2]?.id)

    await user.keyboard("{ArrowUp}")
    expect(activeOptionId()).toBe(options[1]?.id)
  })

  it("should jump to the first and last options with Home and End", async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(trigger())
    const options = screen.getAllByRole("option")

    await user.keyboard("{End}")
    expect(activeOptionId()).toBe(options[2]?.id)

    await user.keyboard("{Home}")
    expect(activeOptionId()).toBe(options[0]?.id)
  })

  it("should pick the highlighted option with Enter and with Space", async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    render(<Harness onChangeSpy={spy} />)

    await user.click(trigger())
    await user.keyboard("{ArrowDown}{Enter}")
    expect(spy).toHaveBeenLastCalledWith("b")

    await user.click(trigger())
    await user.keyboard("{End} ")
    expect(spy).toHaveBeenLastCalledWith("c")
  })

  it("should close without changing the value when Tab is pressed", async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    render(<Harness initial="a" onChangeSpy={spy} />)

    await user.click(trigger())
    await user.keyboard("{ArrowDown}{Tab}")

    expect(screen.queryByRole("listbox")).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })

  it("should close without changing the value when Escape is pressed", async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    render(<Harness onChangeSpy={spy} />)

    await user.click(trigger())
    await user.keyboard("{Escape}")

    expect(screen.queryByRole("listbox")).toBeNull()
    expect(spy).not.toHaveBeenCalled()
    expect(trigger()).toHaveFocus()
  })

  it("should close on an outside mouse down or touch start without changing the value", async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    render(<Harness onChangeSpy={spy} />)

    await user.click(trigger())
    fireEvent.mouseDown(screen.getByRole("button", { name: "outside" }))
    expect(screen.queryByRole("listbox")).toBeNull()

    await user.click(trigger())
    fireEvent.touchStart(screen.getByRole("button", { name: "outside" }))
    expect(screen.queryByRole("listbox")).toBeNull()

    expect(spy).not.toHaveBeenCalled()
  })

  it("should stay open when pressing inside the popover", async () => {
    const user = userEvent.setup()
    render(<Harness searchable />)

    await user.click(trigger())
    fireEvent.mouseDown(screen.getByPlaceholderText("Rechercher une lettre…"))

    expect(screen.getByRole("listbox")).toBeInTheDocument()
  })

  it("should toggle the menu when the trigger is clicked twice", async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(trigger())
    expect(screen.getByRole("listbox")).toBeInTheDocument()
    await user.click(trigger())
    expect(screen.queryByRole("listbox")).toBeNull()
  })

  it("should filter options when searching and ignore accents and case", async () => {
    const user = userEvent.setup()
    render(
      <Harness
        searchable
        options={[
          { id: "e", label: "Étude" },
          { id: "o", label: "Open source" },
        ]}
      />,
    )

    await user.click(trigger())
    await user.type(screen.getByPlaceholderText("Rechercher une lettre…"), "ETUDE")

    expect(screen.getAllByRole("option")).toHaveLength(1)
    expect(screen.getByRole("option", { name: "Étude" })).toBeInTheDocument()
  })

  it("should show emptyLabel and ignore Enter when the search has no result", async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    render(<Harness searchable onChangeSpy={spy} />)

    await user.click(trigger())
    await user.type(screen.getByPlaceholderText("Rechercher une lettre…"), "zzz")

    expect(screen.getByText("Aucune lettre")).toBeVisible()
    expect(screen.queryAllByRole("option")).toHaveLength(0)
    expect(screen.getByRole("combobox", { name: "Rechercher une lettre…" }))
      .not.toHaveAttribute("aria-activedescendant")

    await user.keyboard("{Enter}")
    expect(spy).not.toHaveBeenCalled()
  })

  it("should pick the first match with Enter after searching", async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    render(<Harness searchable onChangeSpy={spy} />)

    await user.click(trigger())
    await user.type(screen.getByPlaceholderText("Rechercher une lettre…"), "char")
    await user.keyboard("{Enter}")

    expect(spy).toHaveBeenCalledWith("c")
  })

  it("should not open when disabled", async () => {
    const user = userEvent.setup()
    render(<Harness disabled />)

    expect(trigger()).toBeDisabled()
    await user.click(trigger())
    fireEvent.keyDown(trigger(), { key: "ArrowDown" })

    expect(screen.queryByRole("listbox")).toBeNull()
  })

  it("should expose aria-invalid only when invalid", () => {
    const { rerender } = render(<Harness invalid />)
    expect(trigger()).toHaveAttribute("aria-invalid", "true")

    rerender(<Harness />)
    expect(trigger()).not.toHaveAttribute("aria-invalid")
  })

  it("should clamp the highlight when the options shrink while the menu is open", async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    const { rerender } = render(<Harness onChangeSpy={spy} />)
    await user.click(trigger())
    await user.keyboard("{ArrowDown}{ArrowDown}")

    rerender(<Harness onChangeSpy={spy} options={[OPTIONS[0]!]} />)

    const only = screen.getByRole("option", { name: "Alpha" })
    expect(activeOptionId()).toBe(only.id)
    expect(only).toHaveClass("active")
    await user.keyboard("{Enter}")
    expect(spy).toHaveBeenCalledWith("a")
  })

  it("should not select anything on Enter when the options become empty", async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    const { rerender } = render(<Harness onChangeSpy={spy} />)
    await user.click(trigger())
    await user.keyboard("{ArrowDown}")

    rerender(<Harness onChangeSpy={spy} options={[]} />)

    expect(screen.getByText("Aucune lettre")).toBeVisible()
    expect(screen.getByRole("listbox")).not.toHaveAttribute(
      "aria-activedescendant",
    )
    await user.keyboard("{Enter}")
    expect(spy).not.toHaveBeenCalled()
  })
})
