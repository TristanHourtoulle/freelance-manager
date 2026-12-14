import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { LabelDTO } from "@/domain/labels/types"
import { LabelsCard } from "./labels-card"

const mocks = vi.hoisted(() => ({
  labelsState: {
    data: undefined as unknown,
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  },
  updateMutate: vi.fn(),
  deleteMutate: vi.fn(),
}))

vi.mock("@/hooks/use-labels", () => ({
  useLabels: () => mocks.labelsState,
  useCreateLabel: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateLabel: () => ({ mutate: mocks.updateMutate, isPending: false }),
  useDeleteLabel: () => ({ mutate: mocks.deleteMutate, isPending: false }),
}))

vi.mock("@/hooks/use-is-mobile", () => ({ useIsMobile: () => false }))

function label(id: string, name: string, taskCount: number): LabelDTO {
  return {
    id,
    name,
    color: "#ef4444",
    taskCount,
    createdAt: "2026-12-01T00:00:00.000Z",
  }
}

function setLabels(data: LabelDTO[]) {
  mocks.labelsState.data = data
  mocks.labelsState.isPending = false
  mocks.labelsState.isError = false
}

describe("LabelsCard", () => {
  beforeEach(() => {
    mocks.updateMutate.mockReset()
    mocks.deleteMutate.mockReset()
    setLabels([label("l1", "Urgent", 3), label("l2", "Design", 1)])
  })

  it("should list labels with their task counts", () => {
    render(<LabelsCard />)

    expect(screen.getByText("Urgent")).toBeVisible()
    expect(screen.getByText("3 tâches")).toBeVisible()
    expect(screen.getByText("1 tâche")).toBeVisible()
  })

  it("should show the empty state when there is no label", () => {
    setLabels([])
    render(<LabelsCard />)

    expect(screen.getByText(/Aucune étiquette pour le moment/)).toBeVisible()
  })

  it("should show a loading placeholder while labels load", () => {
    mocks.labelsState.isPending = true
    render(<LabelsCard />)

    expect(screen.getByLabelText("Chargement des étiquettes")).toBeVisible()
  })

  it("should show an error with a retry button when loading fails", () => {
    mocks.labelsState.isPending = false
    mocks.labelsState.isError = true
    render(<LabelsCard />)

    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }))
    expect(mocks.labelsState.refetch).toHaveBeenCalled()
  })

  it("should open the creation dialog from the new label button", () => {
    render(<LabelsCard />)

    fireEvent.click(screen.getByRole("button", { name: /Nouvelle étiquette/ }))
    expect(
      screen.getByRole("dialog", { name: "Nouvelle étiquette" }),
    ).toBeVisible()
  })

  it("should open the edit dialog prefilled when renaming", () => {
    render(<LabelsCard />)

    fireEvent.click(
      screen.getByRole("button", { name: "Renommer l'étiquette Urgent" }),
    )
    expect(screen.getByLabelText(/Nom/)).toHaveValue("Urgent")
  })

  it("should update the color inline when another swatch is picked", () => {
    render(<LabelsCard />)

    fireEvent.click(
      screen.getByRole("button", {
        name: "Changer la couleur de l'étiquette Urgent",
      }),
    )
    fireEvent.click(screen.getByRole("radio", { name: /Violet/i }))

    expect(mocks.updateMutate).toHaveBeenCalledWith({
      id: "l1",
      color: "#a855f7",
    })
  })

  it("should ask for confirmation with the task count then delete", () => {
    render(<LabelsCard />)

    fireEvent.click(
      screen.getByRole("button", { name: "Supprimer l'étiquette Urgent" }),
    )
    expect(
      screen.getByText(
        "Elle sera retirée de 3 tâches. Les tâches ne sont pas supprimées.",
      ),
    ).toBeVisible()
    expect(mocks.deleteMutate).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: /^Supprimer$/ }))
    expect(mocks.deleteMutate.mock.calls[0]?.[0]).toBe("l1")
  })

  it("should use the singular when a single task is affected", () => {
    render(<LabelsCard />)

    fireEvent.click(
      screen.getByRole("button", { name: "Supprimer l'étiquette Design" }),
    )
    expect(screen.getByText(/Elle sera retirée de 1 tâche\./)).toBeVisible()
  })

  it("should not delete when the confirmation is cancelled", () => {
    render(<LabelsCard />)

    fireEvent.click(
      screen.getByRole("button", { name: "Supprimer l'étiquette Urgent" }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }))

    expect(mocks.deleteMutate).not.toHaveBeenCalled()
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})
