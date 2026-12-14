import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { TasksSelectionFilter } from "./tasks-selection-filter"
import type { ClientDTO } from "@/hooks/use-clients"
import type { ProjectDTO } from "@/hooks/use-projects"

function buildClient(id: string, company: string): ClientDTO {
  return {
    id,
    firstName: "Jean",
    lastName: id,
    company,
  } as ClientDTO
}

function buildProject(id: string, clientId: string, name: string): ProjectDTO {
  return {
    id,
    clientId,
    name,
    key: name.slice(0, 3).toUpperCase(),
    client: {
      id: clientId,
      firstName: "Jean",
      lastName: clientId,
      company: null,
      color: null,
    },
  } as ProjectDTO
}

const clients = [buildClient("c1", "Acme"), buildClient("c2", "Globex")]
const projects = [
  buildProject("p1", "c1", "Refonte"),
  buildProject("p2", "c2", "Migration"),
]

function renderFilter(
  props: { clientIds?: string[]; projectIds?: string[] } = {},
) {
  const onSelectionChange = vi.fn()
  render(
    <TasksSelectionFilter
      clients={clients}
      projects={projects}
      clientIds={props.clientIds ?? []}
      projectIds={props.projectIds ?? []}
      onSelectionChange={onSelectionChange}
    />,
  )
  return onSelectionChange
}

function openList(count: number) {
  fireEvent.click(screen.getByRole("button", { name: `Filtres ${count}` }))
  return within(screen.getByRole("listbox", { name: "Filtres" }))
}

describe("TasksSelectionFilter", () => {
  it("should emit a project id in projectIds when a project is picked", () => {
    const onChange = renderFilter()

    fireEvent.click(openList(0).getByText("Refonte"))

    expect(onChange).toHaveBeenCalledWith({
      clientIds: [],
      projectIds: ["p1"],
    })
  })

  it("should emit a client id in clientIds when a client is picked", () => {
    const onChange = renderFilter()

    fireEvent.click(openList(0).getByText("Globex"))

    expect(onChange).toHaveBeenCalledWith({
      clientIds: ["c2"],
      projectIds: [],
    })
  })

  it("should only offer the projects of the selected clients", () => {
    renderFilter({ clientIds: ["c1"] })

    const list = openList(1)

    expect(list.getByText("Refonte")).toBeInTheDocument()
    expect(list.queryByText("Migration")).not.toBeInTheDocument()
  })

  it("should keep unknown ids in their previous bucket", () => {
    const onChange = renderFilter({ projectIds: ["ghost"] })

    fireEvent.click(openList(1).getByText("Acme"))

    expect(onChange).toHaveBeenCalledWith({
      clientIds: ["c1"],
      projectIds: ["ghost"],
    })
  })
})
