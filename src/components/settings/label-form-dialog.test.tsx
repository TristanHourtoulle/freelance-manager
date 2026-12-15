import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ApiError } from "@/lib/api-client"
import type { LabelDTO } from "@/domain/labels/types"
import { LabelFormDialog } from "./label-form-dialog"

const { createMutate, updateMutate } = vi.hoisted(() => ({
  createMutate: vi.fn(),
  updateMutate: vi.fn(),
}))

vi.mock("@/hooks/use-labels", () => ({
  useCreateLabel: () => ({ mutate: createMutate, isPending: false }),
  useUpdateLabel: () => ({ mutate: updateMutate, isPending: false }),
}))

const existing: LabelDTO = {
  id: "l1",
  name: "Urgent",
  color: "#ef4444",
  taskCount: 2,
  createdAt: "2026-12-01T00:00:00.000Z",
}

function renderCreate(onClose = vi.fn()) {
  render(<LabelFormDialog onClose={onClose} />)
  return onClose
}

function typeName(value: string) {
  fireEvent.change(screen.getByLabelText(/Nom/), { target: { value } })
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: /Créer|Enregistrer/ }))
}

describe("LabelFormDialog", () => {
  beforeEach(() => {
    createMutate.mockReset()
    updateMutate.mockReset()
  })

  it("should create a label with the trimmed name and the picked color when the form is valid", async () => {
    const onClose = renderCreate()
    createMutate.mockImplementation((_v, opts) => opts.onSuccess())

    typeName("  Design  ")
    fireEvent.click(screen.getByRole("radio", { name: /Violet/i }))
    submit()

    await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1))
    expect(createMutate.mock.calls[0]?.[0]).toEqual({
      name: "Design",
      color: "#a855f7",
    })
    expect(onClose).toHaveBeenCalled()
  })

  it("should show an error and not call the API when the name is empty", async () => {
    renderCreate()
    typeName("   ")
    submit()

    expect(await screen.findByText("Le nom est obligatoire.")).toBeVisible()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it("should show an error when the name exceeds 40 characters", async () => {
    renderCreate()
    typeName("a".repeat(41))
    expect(screen.getByText("41/40")).toBeVisible()
    submit()

    expect(
      await screen.findByText("Le nom ne peut pas dépasser 40 caractères."),
    ).toBeVisible()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it("should show the duplicate name error inline when the API answers 409", async () => {
    const onClose = renderCreate()
    createMutate.mockImplementation((_v, opts) =>
      opts.onError(new ApiError("conflict", 409)),
    )

    typeName("Urgent")
    submit()

    expect(
      await screen.findByText("Une étiquette porte déjà ce nom."),
    ).toBeVisible()
    expect(onClose).not.toHaveBeenCalled()
  })

  it("should rename a label by sending its id and the new name", async () => {
    render(<LabelFormDialog label={existing} onClose={vi.fn()} />)

    typeName("Critique")
    submit()

    await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1))
    expect(updateMutate.mock.calls[0]?.[0]).toEqual({
      id: "l1",
      name: "Critique",
      color: "#ef4444",
    })
  })

  it("should change the color of a label when another swatch is picked", async () => {
    render(<LabelFormDialog label={existing} onClose={vi.fn()} />)

    fireEvent.click(screen.getByRole("radio", { name: /Violet/i }))
    submit()

    await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1))
    expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ color: "#a855f7" })
  })

  it("should render the 10 palette radios and move the check to the clicked one", async () => {
    render(<LabelFormDialog label={existing} onClose={vi.fn()} />)

    const radios = screen.getAllByRole("radio")
    expect(radios).toHaveLength(10)
    expect(screen.getByRole("radio", { name: /Rouge/i })).toBeChecked()

    fireEvent.click(screen.getByRole("radio", { name: /Violet/i }))

    await waitFor(() =>
      expect(screen.getByRole("radio", { name: /Violet/i })).toBeChecked(),
    )
    expect(screen.getByRole("radio", { name: /Rouge/i })).not.toBeChecked()
  })

  it("should close without calling the API when nothing changed", async () => {
    const onClose = vi.fn()
    render(<LabelFormDialog label={existing} onClose={onClose} />)
    submit()

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(updateMutate).not.toHaveBeenCalled()
  })
})
