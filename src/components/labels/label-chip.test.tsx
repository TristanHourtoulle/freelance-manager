import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import type { TaskLabelDTO } from "@/domain/labels/types"
import { LabelChip, LabelChipList } from "./label-chip"

const URGENT: TaskLabelDTO = { id: "l1", name: "Urgent", color: "#ef4444" }
const LONG: TaskLabelDTO = {
  id: "l2",
  name: "Une étiquette au nom vraiment très long pour la troncature",
  color: "#3b82f6",
}

function makeLabels(count: number): TaskLabelDTO[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `l${i}`,
    name: `Label ${i}`,
    color: "#22c55e",
  }))
}

describe("LabelChip", () => {
  it("should render the name with the md size class when size is md", () => {
    const { container } = render(<LabelChip label={URGENT} size="md" />)
    expect(screen.getByText("Urgent")).toBeInTheDocument()
    expect(container.firstChild).toHaveClass("label-chip", "label-chip-md")
  })

  it("should default to the sm size when no size is given", () => {
    const { container } = render(<LabelChip label={URGENT} />)
    expect(container.firstChild).toHaveClass("label-chip-sm")
  })

  it("should expose the full name in a title when the name is long", () => {
    render(<LabelChip label={LONG} />)
    expect(screen.getByText(LONG.name)).toHaveAttribute("title", LONG.name)
  })

  it("should not render a remove button when onRemove is absent", () => {
    render(<LabelChip label={URGENT} />)
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("should call onRemove through a named button when it is clicked", () => {
    const onRemove = vi.fn()
    render(<LabelChip label={URGENT} onRemove={onRemove} />)
    fireEvent.click(
      screen.getByRole("button", { name: "Retirer l'étiquette Urgent" }),
    )
    expect(onRemove).toHaveBeenCalledTimes(1)
  })
})

describe("LabelChipList", () => {
  it("should render nothing when there are no labels", () => {
    const { container } = render(<LabelChipList labels={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("should render every label when max is not given", () => {
    render(<LabelChipList labels={makeLabels(4)} />)
    expect(screen.getAllByText(/^Label \d$/)).toHaveLength(4)
    expect(screen.queryByText(/^\+/)).not.toBeInTheDocument()
  })

  it("should show +N for the hidden labels when max is exceeded", () => {
    render(<LabelChipList labels={makeLabels(5)} max={2} />)
    expect(screen.getAllByText(/^Label \d$/)).toHaveLength(2)
    expect(screen.getByText("+3")).toHaveAttribute(
      "title",
      "Label 2, Label 3, Label 4",
    )
  })

  it("should show no +N when the count equals max", () => {
    render(<LabelChipList labels={makeLabels(2)} max={2} />)
    expect(screen.queryByText(/^\+/)).not.toBeInTheDocument()
  })

  it("should only show +N when max is 0 or negative", () => {
    render(<LabelChipList labels={makeLabels(3)} max={-1} />)
    expect(screen.queryByText(/^Label/)).not.toBeInTheDocument()
    expect(screen.getByText("+3")).toBeInTheDocument()
  })

  it("should show every label when max is NaN", () => {
    render(<LabelChipList labels={makeLabels(3)} max={Number.NaN} />)
    expect(screen.getAllByText(/^Label \d$/)).toHaveLength(3)
  })
})
