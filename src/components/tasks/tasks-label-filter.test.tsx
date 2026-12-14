import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { TasksLabelFilter } from "./tasks-label-filter"
import type { LabelDTO } from "@/domain/labels/types"

function buildLabel(id: string, name: string, color: string): LabelDTO {
  return { id, name, color, taskCount: 0, createdAt: "2026-01-01T00:00:00Z" }
}

const labels = [
  buildLabel("l1", "Urgent", "#ef4444"),
  buildLabel("l2", "Design", "#3b82f6"),
]

function renderFilter(labelIds: string[] = []) {
  const onLabelIdsChange = vi.fn()
  render(
    <TasksLabelFilter
      labels={labels}
      labelIds={labelIds}
      onLabelIdsChange={onLabelIdsChange}
    />,
  )
  return onLabelIdsChange
}

describe("TasksLabelFilter", () => {
  it("should list every label in a styled listbox when opened", () => {
    renderFilter()

    fireEvent.click(screen.getByRole("button", { name: /^Étiquettes/ }))

    const list = within(screen.getByRole("listbox", { name: "Étiquettes" }))
    expect(list.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Urgent",
      "Design",
    ])
    expect(document.querySelector("select")).toBeNull()
  })

  it("should emit the picked label id when a label is chosen", () => {
    const onChange = renderFilter()

    fireEvent.click(screen.getByRole("button", { name: /^Étiquettes/ }))
    fireEvent.click(screen.getByRole("option", { name: "Design" }))

    expect(onChange).toHaveBeenCalledWith(["l2"])
  })

  it("should emit several ids when a second label is added", () => {
    const onChange = renderFilter(["l1"])

    fireEvent.click(screen.getByRole("button", { name: "Étiquettes 1" }))
    fireEvent.click(screen.getByRole("option", { name: "Design" }))

    expect(onChange).toHaveBeenCalledWith(["l1", "l2"])
  })

  it("should keep an id absent from the loaded labels when another is toggled", () => {
    const onChange = renderFilter(["ghost"])

    fireEvent.click(screen.getByRole("button", { name: "Étiquettes 1" }))
    fireEvent.click(screen.getByRole("option", { name: "Urgent" }))

    expect(onChange).toHaveBeenCalledWith(
      expect.arrayContaining(["ghost", "l1"]),
    )
  })
})
