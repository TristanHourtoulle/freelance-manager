import { fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest"
import { MobileTasksPage } from "./mobile"
import type { TaskDTO, TaskFilters } from "@/hooks/use-tasks"

const {
  useTasksMock,
  useTaskCountsMock,
  updateEffortMock,
  bulkBillabilityMock,
  urlState,
  replaceMock,
} = vi.hoisted(() => ({
  useTasksMock: vi.fn(),
  useTaskCountsMock: vi.fn(),
  updateEffortMock: vi.fn(),
  bulkBillabilityMock: vi.fn(),
  urlState: { query: "" },
  replaceMock: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: replaceMock }),
  usePathname: () => "/tasks",
  useSearchParams: () => new URLSearchParams(urlState.query),
}))

vi.mock("@/hooks/use-tasks", () => ({
  useTasks: (filters: unknown) => useTasksMock(filters),
  useTaskCounts: (filters: unknown) => useTaskCountsMock(filters),
  useSyncLinear: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateTaskEffort: () => ({ mutate: updateEffortMock, isPending: false }),
  useSetTaskLabels: () => ({ mutate: vi.fn(), isPending: false }),
  useBulkSetTaskBillability: () => ({
    mutate: bulkBillabilityMock,
    isPending: false,
  }),
}))

vi.mock("@/hooks/use-linear-sync", () => ({
  useLinearSyncProgress: () => ({
    isRunning: false,
    currentLabel: null,
    countLabel: null,
    buttonLabel: "Synchronisation…",
    doneMappings: 0,
    totalMappings: 0,
  }),
}))

vi.mock("@/hooks/use-clients", () => ({
  useClients: () => ({
    data: [
      {
        id: "client-1",
        firstName: "Henri",
        lastName: "Mistral",
        company: "Mistral SAS",
        billingMode: "DAILY",
        rate: 500,
        color: null,
        category: "FREELANCE",
        archivedAt: null,
      },
    ],
  }),
}))

vi.mock("@/hooks/use-labels", () => ({
  useLabels: () => ({
    data: [
      {
        id: "label-1",
        name: "Urgent",
        color: "#ef4444",
        taskCount: 1,
        createdAt: "2026-01-01T00:00:00Z",
      },
    ],
  }),
}))

vi.mock("@/hooks/use-projects", () => ({
  useAllProjects: () => ({
    data: [
      {
        id: "project-1",
        clientId: "client-1",
        name: "Refonte",
        key: "REF",
        client: {
          id: "client-1",
          firstName: "Henri",
          lastName: "Mistral",
          company: "Mistral SAS",
          color: null,
        },
      },
    ],
    isComplete: true,
  }),
}))

vi.mock("@/components/providers/toast-provider", () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

vi.mock("@/components/suivi/suivi-view", () => ({
  SuiviView: () => null,
}))

vi.mock("@/components/tasks/create-task-dialog", () => ({
  CreateTaskDialog: (props: { open: boolean; defaultProjectId?: string }) =>
    props.open ? (
      <div
        role="dialog"
        aria-label="Nouvelle tâche"
        data-default-project={props.defaultProjectId ?? ""}
      />
    ) : null,
}))

function buildTask(overrides: Partial<TaskDTO> = {}): TaskDTO {
  return {
    id: "task-1",
    linearIssueId: "li-1",
    linearIdentifier: "TRI-1",
    linearUrl: "https://linear.app/x/issue/TRI-1",
    title: "Implementer le dashboard",
    status: "PENDING_INVOICE",
    priority: "NONE",
    estimate: 2,
    actualDays: null,
    completedAt: null,
    invoiceId: null,
    clientId: "client-1",
    projectId: "project-1",
    billable: true,
    nonBillableReason: null,
    nonBillableNote: null,
    labels: [],
    ...overrides,
  }
}

function countsFromTasks(tasks: TaskDTO[]) {
  return {
    all: tasks.filter((t) =>
      ["PENDING_INVOICE", "DONE", "IN_PROGRESS"].includes(t.status),
    ).length,
    pending: tasks.filter((t) => t.status === "PENDING_INVOICE").length,
    done: tasks.filter((t) => t.status === "DONE").length,
    in_progress: tasks.filter((t) => t.status === "IN_PROGRESS").length,
    invoiced: tasks.filter((t) => t.invoiceId != null).length,
    non_billable: tasks.filter((t) => !t.billable).length,
    unestimatedCount: tasks.filter(
      (t) =>
        t.status === "PENDING_INVOICE" &&
        t.billable &&
        t.invoiceId === null &&
        t.estimate === null,
    ).length,
  }
}

/**
 * Stand-in for the server side of `GET /api/tasks`: applies the status,
 * billable and invoiced params the page sends, so a test exercises the
 * contract "the page asks, the server narrows".
 */
function applyServerFilters(data: TaskDTO[], filters: TaskFilters = {}) {
  const statuses =
    typeof filters.status === "string"
      ? filters.status.split(",")
      : filters.status
  return data.filter((t) => {
    if (statuses && !statuses.includes(t.status)) return false
    if (filters.billable !== undefined && t.billable !== filters.billable)
      return false
    if (filters.invoiced === true && t.invoiceId == null) return false
    return true
  })
}

function mockTasks(data: TaskDTO[]) {
  useTasksMock.mockImplementation((filters?: TaskFilters) => ({
    data: applyServerFilters(data, filters),
    isPlaceholderData: false,
  }))
  useTaskCountsMock.mockReturnValue({
    data: countsFromTasks(data),
    isPending: false,
  })
}

beforeEach(() => {
  urlState.query = ""
  replaceMock.mockReset()
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function effortInput() {
  return screen.getByLabelText("Temps réel passé, en jours")
}

describe("MobileTasksPage effort capture", () => {
  beforeEach(() => {
    useTasksMock.mockReset()
    useTaskCountsMock.mockReset()
    updateEffortMock.mockReset()
    mockTasks([buildTask()])
  })

  it("renders the effort input inside the task card, not as a sibling strip", () => {
    const { container } = render(<MobileTasksPage />)

    const card = container.querySelector(".task-item")
    expect(card).not.toBeNull()
    expect(card!.contains(effortInput())).toBe(true)
  })

  it("keeps the effort input out of the selection button", () => {
    render(<MobileTasksPage />)

    expect(effortInput().closest("button")).toBeNull()
  })

  it("does not toggle selection when the effort input is clicked", () => {
    render(<MobileTasksPage />)

    fireEvent.click(effortInput())

    expect(screen.queryByText("Facturer")).not.toBeInTheDocument()
  })

  it("still toggles selection from the card hit area", () => {
    const { container } = render(<MobileTasksPage />)

    fireEvent.click(container.querySelector(".task-item-hit")!)

    expect(screen.getByText("Facturer")).toBeInTheDocument()
  })

  it("commits the captured effort on blur", () => {
    render(<MobileTasksPage />)

    fireEvent.change(effortInput(), { target: { value: "1,5" } })
    fireEvent.blur(effortInput())

    expect(updateEffortMock).toHaveBeenCalledWith({
      id: "task-1",
      actualDays: 1.5,
    })
  })

  it("disables the effort input on an already invoiced task", () => {
    mockTasks([buildTask({ invoiceId: "inv-1", actualDays: 3 })])

    render(<MobileTasksPage />)

    expect(effortInput()).toBeDisabled()
  })

  it("keeps the Linear deep link on the task identifier", () => {
    render(<MobileTasksPage />)

    expect(screen.getByText("TRI-1").closest("a")).toHaveAttribute(
      "href",
      "https://linear.app/x/issue/TRI-1",
    )
  })
})

function normalize(text: string | null | undefined) {
  return (text ?? "").replace(/\s+/g, " ").trim()
}

function selectFirstCard(container: HTMLElement) {
  fireEvent.click(container.querySelector(".task-item-hit")!)
}

describe("MobileTasksPage billability", () => {
  beforeEach(() => {
    useTasksMock.mockReset()
    useTaskCountsMock.mockReset()
    bulkBillabilityMock.mockReset()
    mockTasks([buildTask()])
  })

  it("bulk marking opens the dialog and calls the bulk hook with ids and reason", () => {
    const { container } = render(<MobileTasksPage />)
    selectFirstCard(container)

    fireEvent.click(screen.getByRole("button", { name: "Non facturable" }))
    expect(
      screen.getByRole("dialog", {
        name: "Marquer 1 tâche comme non facturable",
      }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole("radio", { name: "Bug déjà facturé" }))
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }))

    expect(bulkBillabilityMock).toHaveBeenCalledWith(
      {
        taskIds: ["task-1"],
        billable: false,
        nonBillableReason: "BUG_FIX_ALREADY_INVOICED",
        nonBillableNote: null,
      },
      expect.anything(),
    )
  })

  it("keeps confirm disabled for OTHER until a note is provided", () => {
    const { container } = render(<MobileTasksPage />)
    selectFirstCard(container)
    fireEvent.click(screen.getByRole("button", { name: "Non facturable" }))
    fireEvent.click(screen.getByRole("radio", { name: "Autre" }))

    expect(screen.getByRole("button", { name: "Confirmer" })).toBeDisabled()
    expect(
      screen.getByText("Une note est requise pour la raison « Autre »."),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Note/), {
      target: { value: "Geste offert" },
    })

    expect(screen.getByRole("button", { name: "Confirmer" })).toBeEnabled()
  })

  it("renders a non-billable card muted with its reason pill and a 0 € value", () => {
    mockTasks([
      buildTask({
        billable: false,
        nonBillableReason: "COMMERCIAL_GESTURE",
      }),
    ])

    const { container } = render(<MobileTasksPage />)

    const card = container.querySelector(".task-item")
    expect(card).not.toBeNull()
    expect(card).toHaveStyle({ opacity: "0.7" })
    expect(screen.getByText("Geste commercial")).toBeInTheDocument()

    const meta = container.querySelector(".task-meta")
    expect(normalize(meta?.textContent)).toContain("0 €")
  })

  it("filters to non-billable tasks via the Non facturable chip with its count", () => {
    mockTasks([
      buildTask({ title: "Task facturable" }),
      buildTask({
        id: "task-2",
        linearIdentifier: "TRI-2",
        title: "Task offerte",
        billable: false,
        nonBillableReason: "NON_BILLED_WORK",
      }),
    ])
    urlState.query = "status=non_billable"

    render(<MobileTasksPage />)

    expect(
      screen.getByRole("button", { name: "Non facturable 1" }),
    ).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByText("Task offerte")).toBeInTheDocument()
    expect(screen.queryByText("Task facturable")).not.toBeInTheDocument()
  })

  it("surfaces the count of billable pending tasks without estimate", () => {
    mockTasks([
      buildTask({ estimate: null }),
      buildTask({
        id: "task-2",
        linearIdentifier: "TRI-2",
        estimate: null,
        billable: false,
        nonBillableReason: "NON_BILLED_WORK",
      }),
    ])

    render(<MobileTasksPage />)

    expect(
      screen.getByText(/1 tâche à facturer sans estimation/),
    ).toBeInTheDocument()
  })

  it("restores an all-non-billable selection without any dialog", () => {
    mockTasks([
      buildTask({
        billable: false,
        nonBillableReason: "COMMERCIAL_GESTURE",
      }),
    ])

    const { container } = render(<MobileTasksPage />)
    selectFirstCard(container)

    expect(screen.queryByText("Facturer")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Facturable" }))

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(bulkBillabilityMock).toHaveBeenCalledWith(
      {
        taskIds: ["task-1"],
        billable: true,
        nonBillableReason: null,
        nonBillableNote: null,
      },
      expect.anything(),
    )
  })
})

describe("MobileTasksPage default scope", () => {
  beforeEach(() => {
    useTasksMock.mockReset()
    useTaskCountsMock.mockReset()
  })

  it("defaults the filter to À facturer and hides other statuses", () => {
    mockTasks([
      buildTask(),
      buildTask({
        id: "task-2",
        linearIdentifier: "TRI-2",
        title: "Task done",
        status: "DONE",
      }),
    ])

    render(<MobileTasksPage />)

    expect(screen.getByRole("button", { name: /^À facturer/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(screen.getByText("Implementer le dashboard")).toBeInTheDocument()
    expect(screen.queryByText("Task done")).not.toBeInTheDocument()
  })

  it("explains the default status scope instead of blaming filters nobody set", () => {
    mockTasks([buildTask({ status: "BACKLOG" })])

    render(<MobileTasksPage />)

    expect(screen.getByText("Aucune task à facturer")).toBeInTheDocument()
    expect(screen.queryByText("Aucun résultat")).not.toBeInTheDocument()

    fireEvent.click(
      screen.getByRole("button", { name: "Voir toutes les tasks" }),
    )

    expect(replaceMock).toHaveBeenCalledWith("/tasks?status=all", {
      scroll: false,
    })
  })

  it("explains an empty all-statuses scope", () => {
    mockTasks([buildTask({ status: "BACKLOG" })])
    urlState.query = "status=all"

    render(<MobileTasksPage />)

    expect(screen.getByText("Aucune task active")).toBeInTheDocument()
  })

  it("offers a one-tap reset back to the default filter from an empty scope", () => {
    mockTasks([buildTask()])
    urlState.query = "status=done"

    render(<MobileTasksPage />)

    expect(screen.getByText("Aucun résultat")).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole("button", { name: "Réinitialiser le filtre" }),
    )

    expect(replaceMock).toHaveBeenCalledWith("/tasks", { scroll: false })
  })
})

describe("MobileTasksPage URL filters", () => {
  beforeEach(() => {
    useTasksMock.mockReset()
    useTaskCountsMock.mockReset()
    mockTasks([buildTask()])
  })

  function lastTasksFilters() {
    return useTasksMock.mock.calls.at(-1)?.[0] as TaskFilters
  }

  it("should query the default status without sort when the URL is empty", () => {
    render(<MobileTasksPage />)

    expect(lastTasksFilters()).toEqual({
      clientIds: [],
      projectIds: [],
      labelIds: [],
      source: [],
      status: ["PENDING_INVOICE"],
    })
    expect(useTaskCountsMock).toHaveBeenLastCalledWith({
      clientIds: [],
      projectIds: [],
      labelIds: [],
      source: [],
    })
  })

  it("should send URL-initialised filters to the API and reflect them in the controls", () => {
    urlState.query =
      "status=done&source=LINEAR&sort=estimate&order=asc&clientIds=client-1&projectIds=project-1&labelIds=label-1"

    render(<MobileTasksPage />)

    expect(lastTasksFilters()).toEqual({
      clientIds: ["client-1"],
      projectIds: ["project-1"],
      labelIds: ["label-1"],
      source: ["LINEAR"],
      sort: "estimate",
      order: "asc",
      status: ["DONE"],
    })
    expect(useTaskCountsMock).toHaveBeenLastCalledWith({
      clientIds: ["client-1"],
      projectIds: ["project-1"],
      labelIds: ["label-1"],
      source: ["LINEAR"],
    })
    expect(screen.getByRole("button", { name: "Done" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(screen.getByRole("button", { name: "Linear" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(
      screen.getByRole("button", {
        name: "Trier : Estimation · croissante",
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Filtres 2" })).toBeInTheDocument()
  })

  it("should send the mobile-only invoiced chip as the invoiced param", () => {
    urlState.query = "status=invoiced"

    render(<MobileTasksPage />)

    expect(lastTasksFilters()).toMatchObject({ invoiced: true })
    expect(lastTasksFilters().status).toBeUndefined()
  })

  it("should write the status chip to the URL", () => {
    render(<MobileTasksPage />)

    fireEvent.click(screen.getByRole("button", { name: "Done" }))

    expect(replaceMock).toHaveBeenCalledWith("/tasks?status=done", {
      scroll: false,
    })
  })

  it("should write the source to the URL and clear it with Tout", () => {
    const { unmount } = render(<MobileTasksPage />)
    fireEvent.click(screen.getByRole("button", { name: "Régie" }))
    expect(replaceMock).toHaveBeenLastCalledWith("/tasks?source=REGIE", {
      scroll: false,
    })
    unmount()

    urlState.query = "source=REGIE"
    render(<MobileTasksPage />)
    fireEvent.click(screen.getByRole("button", { name: "Tout" }))
    expect(replaceMock).toHaveBeenLastCalledWith("/tasks", { scroll: false })
  })

  it("should show no source segment pressed when several sources are in the URL", () => {
    urlState.query = "source=LINEAR,REGIE"

    render(<MobileTasksPage />)

    for (const name of ["Tout", "Linear", "Régie", "Manuelle"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute(
        "aria-pressed",
        "false",
      )
    }
    expect(lastTasksFilters().source).toEqual(["LINEAR", "REGIE"])
  })

  it("should write the sort to the URL from the styled sort menu", () => {
    render(<MobileTasksPage />)

    fireEvent.click(screen.getByRole("button", { name: "Trier : Défaut" }))
    fireEvent.click(
      within(screen.getByRole("listbox", { name: "Trier" })).getByText(
        "Estimation · décroissante",
      ),
    )

    expect(replaceMock).toHaveBeenCalledWith("/tasks?sort=estimate", {
      scroll: false,
    })
  })

  it("should write an ascending sort and drop it back to the default", () => {
    urlState.query = "sort=createdAt&order=asc"
    render(<MobileTasksPage />)

    fireEvent.click(
      screen.getByRole("button", { name: "Trier : Date · anciennes d'abord" }),
    )
    fireEvent.click(
      within(screen.getByRole("listbox", { name: "Trier" })).getByText(
        "Défaut",
      ),
    )

    expect(replaceMock).toHaveBeenCalledWith("/tasks", { scroll: false })
  })

  it("should write a client selection to the URL from the styled combobox", () => {
    render(<MobileTasksPage />)

    fireEvent.click(screen.getByRole("button", { name: "Filtres 0" }))
    fireEvent.click(
      within(screen.getByRole("listbox", { name: "Filtres" })).getByText(
        "Mistral SAS",
      ),
    )

    expect(replaceMock).toHaveBeenCalledWith("/tasks?clientIds=client-1", {
      scroll: false,
    })
  })

  it("should combine a new filter with the ones already in the URL", () => {
    urlState.query = "status=done&sort=estimate"
    render(<MobileTasksPage />)

    fireEvent.click(screen.getByRole("button", { name: "Linear" }))

    expect(replaceMock).toHaveBeenCalledWith(
      "/tasks?status=done&source=LINEAR&sort=estimate",
      { scroll: false },
    )
  })

  it("should keep the server order when a sort is chosen", () => {
    const first = buildTask({
      id: "a",
      title: "Server first",
      completedAt: "2026-01-01T00:00:00.000Z",
    })
    const second = buildTask({
      id: "b",
      title: "Server second",
      completedAt: "2026-06-01T00:00:00.000Z",
    })
    mockTasks([first, second])
    urlState.query = "sort=estimate"

    const { container } = render(<MobileTasksPage />)

    const titles = [...container.querySelectorAll(".task-title")].map(
      (el) => el.textContent,
    )
    expect(titles).toEqual(["Server first", "Server second"])
  })

  it("should order by most recent completion when no sort is chosen", () => {
    mockTasks([
      buildTask({
        id: "a",
        title: "Older",
        completedAt: "2026-01-01T00:00:00.000Z",
      }),
      buildTask({
        id: "b",
        title: "Newer",
        completedAt: "2026-06-01T00:00:00.000Z",
      }),
    ])

    const { container } = render(<MobileTasksPage />)

    const titles = [...container.querySelectorAll(".task-title")].map(
      (el) => el.textContent,
    )
    expect(titles).toEqual(["Newer", "Older"])
  })

  it("should offer a reset of every filter when narrowing filters empty the list", () => {
    useTasksMock.mockReturnValue({ data: [], isPlaceholderData: false })
    urlState.query = "source=MANUAL&clientIds=client-1&sort=estimate"

    render(<MobileTasksPage />)

    expect(screen.getByText("Aucun résultat")).toBeInTheDocument()
    expect(
      screen.getByText("Aucune task ne correspond aux filtres actuels"),
    ).toBeInTheDocument()
    // The filter row button and the empty-state button share the same label.
    const buttons = screen.getAllByRole("button", {
      name: "Réinitialiser les filtres",
    })
    expect(buttons).toHaveLength(2)
    fireEvent.click(buttons[1]!)

    expect(replaceMock).toHaveBeenCalledWith("/tasks", { scroll: false })
  })

  it("should hide the filter row reset button when no filter or sort is active", () => {
    render(<MobileTasksPage />)

    expect(
      screen.queryByRole("button", { name: "Réinitialiser les filtres" }),
    ).not.toBeInTheDocument()
  })

  it("should show the filter row reset button when only a sort is active", () => {
    urlState.query = "sort=estimate"

    render(<MobileTasksPage />)

    expect(
      screen.getByRole("button", { name: "Réinitialiser les filtres" }),
    ).toBeInTheDocument()
  })

  it("should write a label selection to the URL from the Étiquettes combobox", () => {
    render(<MobileTasksPage />)

    fireEvent.click(screen.getByRole("button", { name: "Étiquettes 0" }))
    fireEvent.click(screen.getByRole("option", { name: "Urgent" }))

    expect(replaceMock).toHaveBeenCalledWith("/tasks?labelIds=label-1", {
      scroll: false,
    })
  })

  it("should show the reset button when only a label is selected", () => {
    urlState.query = "labelIds=label-1"

    render(<MobileTasksPage />)

    expect(
      screen.getByRole("button", { name: "Réinitialiser les filtres" }),
    ).toBeInTheDocument()
  })

  it("should offer the no-result empty state when a label filter empties the list", () => {
    useTasksMock.mockReturnValue({ data: [], isPlaceholderData: false })
    urlState.query = "labelIds=label-1"

    render(<MobileTasksPage />)

    expect(screen.getByText("Aucun résultat")).toBeInTheDocument()
    fireEvent.click(
      screen.getAllByRole("button", { name: "Réinitialiser les filtres" })[1]!,
    )
    expect(replaceMock).toHaveBeenCalledWith("/tasks", { scroll: false })
  })

  it("should clear the URL when the filter row reset button is tapped", () => {
    urlState.query = "status=done&source=LINEAR&clientIds=client-1"

    render(<MobileTasksPage />)
    fireEvent.click(
      screen.getAllByRole("button", { name: "Réinitialiser les filtres" })[0]!,
    )

    expect(replaceMock).toHaveBeenCalledWith("/tasks", { scroll: false })
  })

  it("should not flash an empty state while placeholder data is shown", () => {
    useTasksMock.mockReturnValue({ data: [], isPlaceholderData: true })
    urlState.query = "source=MANUAL"

    render(<MobileTasksPage />)

    expect(screen.queryByText("Aucun résultat")).not.toBeInTheDocument()
  })
})

describe("MobileTasksPage new task", () => {
  beforeEach(() => {
    useTasksMock.mockReset()
    useTaskCountsMock.mockReset()
    mockTasks([buildTask()])
  })

  it("should open the create task dialog when tapping the topbar button", () => {
    render(<MobileTasksPage />)

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Nouvelle tâche" }))

    expect(
      screen.getByRole("dialog", { name: "Nouvelle tâche" }),
    ).toHaveAttribute("data-default-project", "")
  })

  it("should keep the button reachable when tasks are selected", () => {
    render(<MobileTasksPage />)

    fireEvent.click(screen.getByText("Implementer le dashboard"))

    expect(screen.getByText("1 task")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Nouvelle tâche" }),
    ).toBeInTheDocument()
  })
})
