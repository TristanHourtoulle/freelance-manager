import { useState } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { LabelDTO } from "@/domain/labels/types"
import { qk } from "@/hooks/query-keys"
import { LabelPicker } from "./label-picker"

const LABELS: LabelDTO[] = [
  {
    id: "l1",
    name: "Urgent",
    color: "#ef4444",
    taskCount: 2,
    createdAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "l2",
    name: "Bug",
    color: "#3b82f6",
    taskCount: 0,
    createdAt: "2026-12-01T00:00:00.000Z",
  },
]

function renderPicker({
  labels = LABELS as LabelDTO[] | null,
  initial = [] as string[],
  disabled = false,
  spy,
}: {
  labels?: LabelDTO[] | null
  initial?: string[]
  disabled?: boolean
  spy?: (ids: string[]) => void
} = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  if (labels) client.setQueryData(qk.labels(), { data: labels })

  function Harness() {
    const [ids, setIds] = useState<string[]>(initial)
    return (
      <LabelPicker
        selectedIds={ids}
        disabled={disabled}
        onChange={(next) => {
          spy?.(next)
          setIds(next)
        }}
      />
    )
  }
  return render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  )
}

function openPopover() {
  fireEvent.click(screen.getByRole("button", { name: /^Étiquettes/ }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("LabelPicker", () => {
  it("should list the labels as options when opened", () => {
    renderPicker()
    openPopover()
    expect(screen.getAllByRole("option")).toHaveLength(2)
  })

  it("should select a label and show it as a chip", () => {
    const spy = vi.fn()
    renderPicker({ spy })
    openPopover()
    fireEvent.click(screen.getByRole("option", { name: /Urgent/ }))
    expect(spy).toHaveBeenCalledWith(["l1"])
    expect(screen.getByTitle("Urgent")).toBeInTheDocument()
  })

  it("should deselect a label when its option is clicked again", () => {
    const spy = vi.fn()
    renderPicker({ initial: ["l1"], spy })
    openPopover()
    fireEvent.click(screen.getByRole("option", { name: /Urgent/ }))
    expect(spy).toHaveBeenLastCalledWith([])
  })

  it("should remove a label from its chip button", () => {
    const spy = vi.fn()
    renderPicker({ initial: ["l1", "l2"], spy })
    fireEvent.click(
      screen.getByRole("button", { name: "Retirer l'étiquette Bug" }),
    )
    expect(spy).toHaveBeenCalledWith(["l1"])
  })

  it("should toggle the highlighted option with the keyboard", () => {
    const spy = vi.fn()
    renderPicker({ spy })
    openPopover()
    const input = screen.getByRole("combobox")
    fireEvent.keyDown(input, { key: "ArrowDown" })
    fireEvent.keyDown(input, { key: "Enter" })
    expect(spy).toHaveBeenCalledWith(["l2"])
  })

  it("should keep an unknown id in the selection when toggling another label", () => {
    const spy = vi.fn()
    renderPicker({ initial: ["ghost"], spy })
    openPopover()
    fireEvent.click(screen.getByRole("option", { name: /Urgent/ }))
    expect(spy).toHaveBeenCalledWith(["ghost", "l1"])
  })

  it("should keep an unknown id when removing a known chip", () => {
    const spy = vi.fn()
    renderPicker({ initial: ["ghost", "l1"], spy })
    fireEvent.click(
      screen.getByRole("button", { name: "Retirer l'étiquette Urgent" }),
    )
    expect(spy).toHaveBeenCalledWith(["ghost"])
  })

  it("should show the empty message when the user has no label", () => {
    renderPicker({ labels: [] })
    openPopover()
    expect(
      screen.getByText("Aucune étiquette. Crée-en dans les Réglages."),
    ).toBeInTheDocument()
  })

  it("should show a loading message while labels load", () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}))
    renderPicker({ labels: null })
    openPopover()
    expect(screen.getByText("Chargement…")).toBeInTheDocument()
  })

  it("should show a distinct error message when loading labels fails", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response("{}", { status: 500 })),
    )
    renderPicker({ labels: null })
    openPopover()
    expect(
      await screen.findByText(
        "Impossible de charger les étiquettes. Réessaie plus tard.",
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Aucune étiquette/)).not.toBeInTheDocument()
  })

  it("should not open nor allow removal when disabled", () => {
    renderPicker({ initial: ["l1"], disabled: true })
    const trigger = screen.getByRole("button", { name: /^Étiquettes/ })
    expect(trigger).toBeDisabled()
    fireEvent.click(trigger)
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    const chip = screen.getByTitle("Urgent")
    expect(within(chip).queryByRole("button")).not.toBeInTheDocument()
  })
})
