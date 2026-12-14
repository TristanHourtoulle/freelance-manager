import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import {
  TasksFilterBar,
  type TasksFilterBarProps,
} from "./tasks-filter-bar"
import {
  fromSortOptionId,
  toSortOptionId,
} from "./tasks-sort-options"

function renderBar(overrides: Partial<TasksFilterBarProps> = {}) {
  const props: TasksFilterBarProps = {
    searchTerm: "",
    onSearchTermChange: vi.fn(),
    statusFilter: "pending",
    onStatusFilterChange: vi.fn(),
    sources: [],
    onSourcesChange: vi.fn(),
    sort: null,
    order: "desc",
    onSortChange: vi.fn(),
    counts: undefined,
    clients: [],
    projects: [],
    clientIds: [],
    projectIds: [],
    onSelectionChange: vi.fn(),
    labels: [
      { id: "l1", name: "Urgent", color: "#ef4444", taskCount: 2, createdAt: "" },
    ],
    labelIds: [],
    onLabelIdsChange: vi.fn(),
    hasActiveFilters: false,
    onReset: vi.fn(),
    ...overrides,
  }
  render(<TasksFilterBar {...props} />)
  return props
}

/** "Tout" exists in both the status and source groups: scope to the source one. */
function sourceButton(name: string) {
  return within(
    screen.getByRole("group", { name: "Filtrer par source" }),
  ).getByRole("button", { name })
}

describe("TasksFilterBar reset button", () => {
  it("should hide the reset button when no filter is active", () => {
    renderBar({ hasActiveFilters: false })

    expect(
      screen.queryByRole("button", { name: "Réinitialiser les filtres" }),
    ).not.toBeInTheDocument()
  })

  it("should call onReset when the reset button is clicked", () => {
    const props = renderBar({ hasActiveFilters: true })

    fireEvent.click(
      screen.getByRole("button", { name: "Réinitialiser les filtres" }),
    )

    expect(props.onReset).toHaveBeenCalledTimes(1)
  })

  it("should place the reset button next to the search in the first row when a filter is active", () => {
    renderBar({ hasActiveFilters: true })

    const searchRow = screen.getByTestId("tasks-filter-row-search")
    expect(
      within(searchRow).getByPlaceholderText("Rechercher par ID ou titre…"),
    ).toBeInTheDocument()
    expect(
      within(searchRow).getByRole("button", {
        name: "Réinitialiser les filtres",
      }),
    ).toBeInTheDocument()
  })

  it.each([false, true])(
    "should keep the controls in the second row when hasActiveFilters is %s",
    (hasActiveFilters) => {
      renderBar({ hasActiveFilters })

      const controls = screen.getByTestId("tasks-filter-row-controls")
      expect(
        within(controls).getByRole("group", { name: "Filtrer par statut" }),
      ).toBeInTheDocument()
      expect(
        within(controls).getByRole("group", { name: "Filtrer par source" }),
      ).toBeInTheDocument()
      expect(
        within(controls).getByRole("button", { name: /^Trier/ }),
      ).toBeInTheDocument()
      expect(
        within(controls).queryByRole("button", {
          name: "Réinitialiser les filtres",
        }),
      ).not.toBeInTheDocument()
    },
  )
})

describe("TasksFilterBar", () => {
  it("should render the four source options with Tout selected when no source is set", () => {
    renderBar()

    const group = screen.getByRole("group", { name: "Filtrer par source" })
    expect(group).toHaveTextContent("ToutLinearRégieManuelle")
    expect(sourceButton("Tout")).toHaveAttribute("aria-pressed", "true")
  })

  it("should call the source setter with one source when a source is chosen", () => {
    const props = renderBar()

    fireEvent.click(screen.getByRole("button", { name: "Linear" }))

    expect(props.onSourcesChange).toHaveBeenCalledWith(["LINEAR"])
  })

  it("should call the source setter with an empty list when Tout is chosen", () => {
    const props = renderBar({ sources: ["MANUAL"] })

    fireEvent.click(sourceButton("Tout"))

    expect(props.onSourcesChange).toHaveBeenCalledWith([])
  })

  it("should render the URL-initialised source and sort as selected", () => {
    renderBar({ sources: ["REGIE"], sort: "estimate", order: "asc" })

    expect(screen.getByRole("button", { name: "Régie" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(sourceButton("Tout")).toHaveAttribute("aria-pressed", "false")
    expect(
      screen.getByRole("button", { name: "Trier : Estimation · croissante" }),
    ).toBeInTheDocument()
  })

  it("should press no source segment when several sources are active", () => {
    renderBar({ sources: ["LINEAR", "REGIE"] })

    for (const name of ["Tout", "Linear", "Régie", "Manuelle"]) {
      expect(sourceButton(name)).toHaveAttribute("aria-pressed", "false")
    }
  })

  it("should replace several active sources by one when a segment is chosen", () => {
    const props = renderBar({ sources: ["LINEAR", "REGIE"] })

    fireEvent.click(sourceButton("Manuelle"))

    expect(props.onSourcesChange).toHaveBeenCalledWith(["MANUAL"])
  })

  it("should clear several active sources when Tout is chosen", () => {
    const props = renderBar({ sources: ["LINEAR", "REGIE"] })

    fireEvent.click(sourceButton("Tout"))

    expect(props.onSourcesChange).toHaveBeenCalledWith([])
  })

  it("should offer the five sort choices in a styled listbox, never a native select", () => {
    renderBar()

    fireEvent.click(screen.getByRole("button", { name: /^Trier/ }))

    expect(
      screen.getAllByRole("option").map((o) => o.textContent),
    ).toEqual([
      "Défaut",
      "Date · récentes d'abord",
      "Date · anciennes d'abord",
      "Estimation · décroissante",
      "Estimation · croissante",
    ])
    expect(document.querySelector("select")).toBeNull()
  })

  it("should call the sort setter with column and direction when a sort is chosen", () => {
    const props = renderBar()

    fireEvent.click(screen.getByRole("button", { name: /^Trier/ }))
    fireEvent.click(
      screen.getByRole("option", { name: "Estimation · décroissante" }),
    )

    expect(props.onSortChange).toHaveBeenCalledWith("estimate", "desc")
  })

  it("should call the sort setter with null when Défaut is chosen", () => {
    const props = renderBar({ sort: "createdAt", order: "asc" })

    fireEvent.click(screen.getByRole("button", { name: /^Trier/ }))
    fireEvent.click(screen.getByRole("option", { name: "Défaut" }))

    expect(props.onSortChange).toHaveBeenCalledWith(null, "desc")
  })

  it("should call only the status setter when a status chip is chosen", () => {
    const props = renderBar({ sources: ["LINEAR"], sort: "estimate" })

    fireEvent.click(screen.getByRole("button", { name: /^Done/ }))

    expect(props.onStatusFilterChange).toHaveBeenCalledWith("done")
    expect(props.onSourcesChange).not.toHaveBeenCalled()
    expect(props.onSortChange).not.toHaveBeenCalled()
  })

  it("should display every filter at once when status, source and sort are combined", () => {
    renderBar({
      statusFilter: "done",
      sources: ["MANUAL"],
      sort: "createdAt",
      order: "desc",
    })

    expect(screen.getByRole("button", { name: /^Done/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(screen.getByRole("button", { name: "Manuelle" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(
      screen.getByRole("button", { name: "Trier : Date · récentes d'abord" }),
    ).toBeInTheDocument()
  })
})

describe("TasksFilterBar label filter", () => {
  it("should render an Étiquettes combobox in the controls row", () => {
    renderBar()

    const controls = screen.getByTestId("tasks-filter-row-controls")
    expect(
      within(controls).getByRole("button", { name: "Étiquettes 0" }),
    ).toBeInTheDocument()
  })

  it("should call onLabelIdsChange when a label is picked", () => {
    const props = renderBar()

    fireEvent.click(screen.getByRole("button", { name: "Étiquettes 0" }))
    fireEvent.click(screen.getByRole("option", { name: "Urgent" }))

    expect(props.onLabelIdsChange).toHaveBeenCalledWith(["l1"])
  })

  it("should show the URL-selected label count on the trigger", () => {
    renderBar({ labelIds: ["l1", "ghost"] })

    expect(
      screen.getByRole("button", { name: "Étiquettes 2" }),
    ).toBeInTheDocument()
  })
})

describe("tasks sort options", () => {
  it("should round-trip every sort state through its menu id", () => {
    const states = [
      { sort: null, order: "desc" },
      { sort: "createdAt", order: "desc" },
      { sort: "createdAt", order: "asc" },
      { sort: "estimate", order: "desc" },
      { sort: "estimate", order: "asc" },
    ] as const
    for (const state of states) {
      expect(fromSortOptionId(toSortOptionId(state.sort, state.order))).toEqual(
        state,
      )
    }
  })

  it("should map no sort to the default option whatever the order", () => {
    expect(toSortOptionId(null, "asc")).toBe("default")
  })
})
