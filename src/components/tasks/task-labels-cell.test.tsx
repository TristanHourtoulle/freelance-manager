import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ToastProvider } from "@/components/providers/toast-provider"
import type { LabelDTO, TaskLabelDTO } from "@/domain/labels/types"
import { TaskLabelsCell, type TaskLabelsCellProps } from "./task-labels-cell"

const { apiGetMock, apiPutMock } = vi.hoisted(() => ({
  apiGetMock: vi.fn(),
  apiPutMock: vi.fn(),
}))

vi.mock("@/lib/api-client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client")
  return {
    ...actual,
    api: { ...actual.api, get: apiGetMock, put: apiPutMock },
  }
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

const URGENT = makeLabel("l1", "Urgent", "#ef4444")
const DESIGN = makeLabel("l2", "Design", "#3b82f6")
const API = makeLabel("l3", "API", "#22c55e")
const QA = makeLabel("l4", "QA", "#a855f7")
const ALL = [URGENT, DESIGN, API, QA]

function light(l: LabelDTO): TaskLabelDTO {
  return { id: l.id, name: l.name, color: l.color }
}

function stubViewport(mobile: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: mobile,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

function renderCell(
  labels: TaskLabelDTO[] = [],
  props: { mobile?: boolean } = {},
) {
  stubViewport(props.mobile ?? false)
  const onRowClick = vi.fn()
  const task: TaskLabelsCellProps["task"] = {
    id: "t1",
    title: "Refonte accueil",
    labels,
  }
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <div onClick={onRowClick}>
          <TaskLabelsCell task={task} />
        </div>
      </ToastProvider>
    </QueryClientProvider>,
  )
  return { onRowClick, ...view }
}

function openEditor() {
  fireEvent.click(
    screen.getByRole("button", { name: "Étiquettes de Refonte accueil" }),
  )
}

async function openPicker() {
  openEditor()
  const trigger = await screen.findByRole("button", { name: /^Étiquettes( \d+)?$/ })
  fireEvent.click(trigger)
}

describe("TaskLabelsCell", () => {
  beforeEach(() => {
    apiGetMock.mockReset()
    apiPutMock.mockReset()
    apiGetMock.mockResolvedValue({ data: ALL })
    apiPutMock.mockResolvedValue({})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("should show the add button with a text label when the task has no label", () => {
    renderCell([])
    expect(screen.getByText("Étiquettes")).toBeTruthy()
    expect(screen.queryByText("Urgent")).toBeNull()
  })

  it("should show every chip without a counter when there are three labels or fewer", () => {
    renderCell([URGENT, DESIGN, API].map(light))
    expect(screen.getByText("Urgent")).toBeTruthy()
    expect(screen.getByText("API")).toBeTruthy()
    expect(screen.queryByText(/^\+\d/)).toBeNull()
  })

  it("should cap the chips at three with a +N counter on desktop", () => {
    renderCell(ALL.map(light))
    expect(screen.getByText("+1")).toBeTruthy()
    expect(screen.queryByText("QA")).toBeNull()
  })

  it("should cap the chips at two on mobile", () => {
    renderCell(ALL.map(light), { mobile: true })
    expect(screen.getByText("+2")).toBeTruthy()
  })

  it("should send the full label set when a label is added", async () => {
    renderCell([light(URGENT)])
    await openPicker()
    fireEvent.click(await screen.findByRole("option", { name: /Design/ }))
    await waitFor(() =>
      expect(apiPutMock).toHaveBeenCalledWith("/api/tasks/t1/labels", {
        labelIds: ["l1", "l2"],
      }),
    )
  })

  it("should send the remaining set when a label is removed", async () => {
    renderCell([light(URGENT), light(DESIGN)])
    await openPicker()
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Retirer l'étiquette Urgent",
      }),
    )
    await waitFor(() =>
      expect(apiPutMock).toHaveBeenCalledWith("/api/tasks/t1/labels", {
        labelIds: ["l2"],
      }),
    )
  })

  it("should send an empty set when the last label is removed", async () => {
    renderCell([light(URGENT)])
    await openPicker()
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Retirer l'étiquette Urgent",
      }),
    )
    await waitFor(() =>
      expect(apiPutMock).toHaveBeenCalledWith("/api/tasks/t1/labels", {
        labelIds: [],
      }),
    )
  })

  it("should disable the edit button while the mutation is pending", async () => {
    apiPutMock.mockReturnValue(new Promise(() => {}))
    renderCell([light(URGENT)])
    await openPicker()
    fireEvent.click(await screen.findByRole("option", { name: /Design/ }))
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Étiquettes de Refonte accueil",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true),
    )
  })

  it("should show an error toast and re-enable the button when the mutation fails", async () => {
    apiPutMock.mockRejectedValue(new Error("boom"))
    renderCell([light(URGENT)])
    await openPicker()
    fireEvent.click(await screen.findByRole("option", { name: /Design/ }))
    expect(await screen.findByText("Étiquettes non enregistrées")).toBeTruthy()
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Étiquettes de Refonte accueil",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    )
  })

  it("should not propagate clicks from the add button, the chips or the popover to the row", async () => {
    const { onRowClick } = renderCell([light(URGENT)])
    fireEvent.click(screen.getByText("Urgent"))
    openEditor()
    const dialog = await screen.findByRole("dialog", { name: "Étiquettes" })
    fireEvent.click(dialog)
    fireEvent.click(screen.getByRole("button", { name: /^Étiquettes( \d+)?$/ }))
    fireEvent.click(await screen.findByRole("option", { name: /Design/ }))
    expect(onRowClick).not.toHaveBeenCalled()
  })

  it("should close the popover on a pointerdown outside and keep it open inside", async () => {
    renderCell([])
    openEditor()
    const dialog = await screen.findByRole("dialog", { name: "Étiquettes" })
    fireEvent.pointerDown(dialog)
    expect(screen.queryByRole("dialog")).not.toBeNull()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("should open the editor in a sheet on mobile", async () => {
    renderCell([], { mobile: true })
    openEditor()
    const dialog = await screen.findByRole("dialog")
    expect(dialog.className).toContain("sheet")
  })

  it("should close the popover on Escape", async () => {
    renderCell([])
    openEditor()
    await screen.findByRole("dialog", { name: "Étiquettes" })
    fireEvent.keyDown(document, { key: "Escape" })
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})
