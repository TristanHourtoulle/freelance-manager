import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { LabelDTO } from "@/domain/labels/types"
import { LabelPicker, type LabelPickerProps } from "./label-picker"

const { apiGetMock } = vi.hoisted(() => ({ apiGetMock: vi.fn() }))

vi.mock("@/lib/api-client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client")
  return { ...actual, api: { ...actual.api, get: apiGetMock } }
})

function makeLabel(id: string, name: string, color: string): LabelDTO {
  return {
    id,
    name,
    color,
    taskCount: 0,
    createdAt: "2026-12-14T10:00:00.000Z",
  }
}

const LABELS = [
  makeLabel("l1", "Urgent", "#ef4444"),
  makeLabel("l2", "Design", "#3b82f6"),
]

function renderPicker(overrides: Partial<LabelPickerProps> = {}) {
  const onChange = vi.fn()
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <LabelPicker selectedIds={[]} onChange={onChange} {...overrides} />
    </QueryClientProvider>,
  )
  return { onChange, ...view }
}

async function openPopover() {
  const trigger = await screen.findByRole("button", { name: /^Étiquettes/ })
  fireEvent.click(trigger)
}

describe("LabelPicker", () => {
  beforeEach(() => {
    apiGetMock.mockReset()
    apiGetMock.mockResolvedValue({ data: LABELS })
  })

  it("should call onChange with the toggled id when an option is clicked", async () => {
    const { onChange } = renderPicker()
    await openPopover()
    fireEvent.click(await screen.findByRole("option", { name: /Urgent/ }))
    expect(onChange).toHaveBeenCalledWith(["l1"])
  })

  it("should render a color swatch on each option", async () => {
    const { container } = renderPicker()
    await openPopover()
    await screen.findByRole("option", { name: /Urgent/ })
    expect(container.querySelectorAll(".filter-option-swatch")).toHaveLength(2)
  })

  it("should show selected labels as chips and remove one on click", async () => {
    const { onChange } = renderPicker({ selectedIds: ["l1", "l2"] })
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Retirer l'étiquette Urgent",
      }),
    )
    expect(onChange).toHaveBeenCalledWith(["l2"])
  })

  it("should keep an unknown id when selecting another label", async () => {
    const { onChange } = renderPicker({ selectedIds: ["ghost"] })
    await openPopover()
    fireEvent.click(await screen.findByRole("option", { name: /Design/ }))
    expect(onChange).toHaveBeenCalledWith(["ghost", "l2"])
  })

  it("should keep an unknown id without chip when removing a label", async () => {
    const { onChange, container } = renderPicker({
      selectedIds: ["ghost", "l1"],
    })
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Retirer l'étiquette Urgent",
      }),
    )
    expect(onChange).toHaveBeenCalledWith(["ghost"])
    expect(container.querySelectorAll(".label-chip")).toHaveLength(1)
  })

  it("should show the error message when labels fail to load", async () => {
    apiGetMock.mockRejectedValue(new Error("boom"))
    renderPicker()
    expect(
      await screen.findByText(
        "Impossible de charger les étiquettes. Réessaie plus tard.",
      ),
    ).toBeInTheDocument()
  })

  it("should show the empty message when there are no labels", async () => {
    apiGetMock.mockResolvedValue({ data: [] })
    renderPicker()
    expect(
      await screen.findByText("Aucune étiquette. Crée-en dans les Réglages."),
    ).toBeInTheDocument()
  })

  it("should disable the trigger and hide chip removal when disabled", async () => {
    renderPicker({ selectedIds: ["l1"], disabled: true })
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /^Étiquettes/ }),
      ).toBeDisabled(),
    )
    expect(screen.queryByRole("button", { name: /Retirer/ })).toBeNull()
  })

  it("should render no native select", async () => {
    const { container } = renderPicker()
    await openPopover()
    expect(container.querySelector("select")).toBeNull()
  })
})
