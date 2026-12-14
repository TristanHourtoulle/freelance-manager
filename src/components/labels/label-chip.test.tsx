import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import type { TaskLabelDTO } from "@/domain/labels/types"
import { LabelChip, LabelChipList } from "./label-chip"

const URGENT: TaskLabelDTO = { id: "l1", name: "Urgent", color: "#EF4444" }
const BUG: TaskLabelDTO = { id: "l2", name: "Bug", color: "#3b82f6" }
const FRONT: TaskLabelDTO = { id: "l3", name: "Front", color: "#22c55e" }

describe("LabelChip", () => {
  it("should render the name with a title and tinted colors", () => {
    render(<LabelChip label={URGENT} />)
    const chip = screen.getByTitle("Urgent")
    expect(chip).toHaveTextContent("Urgent")
    expect(chip).toHaveClass("label-chip-md")
    expect(chip.style.background).toContain("rgba(239, 68, 68")
  })

  it("should apply the small size when size is sm", () => {
    render(<LabelChip label={URGENT} size="sm" />)
    expect(screen.getByTitle("Urgent")).toHaveClass("label-chip-sm")
  })

  it("should not render a remove button without onRemove", () => {
    render(<LabelChip label={URGENT} />)
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("should call onRemove from an accessible button when provided", () => {
    const onRemove = vi.fn()
    render(<LabelChip label={URGENT} onRemove={onRemove} />)
    fireEvent.click(
      screen.getByRole("button", { name: "Retirer l'étiquette Urgent" }),
    )
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it("should fall back to a neutral color when the color is invalid", () => {
    render(<LabelChip label={{ ...URGENT, color: "" }} />)
    expect(screen.getByTitle("Urgent").style.background).toContain(
      "rgba(100, 116, 139",
    )
  })
})

describe("LabelChipList", () => {
  it("should render nothing when there are no labels", () => {
    const { container } = render(<LabelChipList labels={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("should render every label when max is not set", () => {
    render(<LabelChipList labels={[URGENT, BUG, FRONT]} />)
    expect(screen.getByText("Urgent")).toBeInTheDocument()
    expect(screen.getByText("Front")).toBeInTheDocument()
    expect(screen.queryByText(/^\+/)).not.toBeInTheDocument()
  })

  it("should collapse the overflow into +N when over max", () => {
    render(<LabelChipList labels={[URGENT, BUG, FRONT]} max={1} />)
    expect(screen.getByText("Urgent")).toBeInTheDocument()
    expect(screen.queryByText("Bug")).not.toBeInTheDocument()
    expect(screen.getByText("+2")).toHaveAttribute("title", "Bug, Front")
  })

  it("should show only +N when max is 0", () => {
    render(<LabelChipList labels={[URGENT, BUG]} max={0} />)
    expect(screen.getByText("+2")).toBeInTheDocument()
  })

  it("should ignore a non-finite max", () => {
    render(<LabelChipList labels={[URGENT, BUG]} max={Number.NaN} />)
    expect(screen.getByText("Bug")).toBeInTheDocument()
  })
})
