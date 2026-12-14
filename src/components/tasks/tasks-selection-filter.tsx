"use client"

import { useMemo } from "react"
import {
  FilterCombobox,
  type FilterComboboxGroup,
  type FilterComboboxOption,
} from "@/components/ui/filter-combobox"
import type { ClientDTO } from "@/hooks/use-clients"
import type { ProjectDTO } from "@/hooks/use-projects"
import type { TasksSelection } from "@/components/tasks/use-tasks-selection"

const CLIENTS_GROUP_ID = "clients"

/**
 * Props of the client/project multi-select shared by the desktop and mobile
 * Tasks pages.
 */
export interface TasksSelectionFilterProps {
  clients: readonly ClientDTO[]
  projects: readonly ProjectDTO[]
  clientIds: readonly string[]
  projectIds: readonly string[]
  onSelectionChange: (selection: TasksSelection) => void
}

function clientLabel(client: ClientDTO): string {
  return client.company ?? `${client.firstName} ${client.lastName}`
}

/**
 * One client/project multi-select {@link FilterCombobox}.
 *
 * Inside the combobox, clients form the first section and projects are
 * grouped under their client. When clients are selected, project options
 * narrow to those clients' projects, so an impossible client × project
 * combination cannot be built. The combobox emits one flat id array; this
 * component partitions it back into `clientIds` / `projectIds`, keeping ids
 * that are not in the loaded lists in their previous bucket so URL-driven
 * selections survive a partially loaded page.
 *
 * @param props - The clients and projects feeding the options, plus the
 * controlled selection and its change callback.
 * @returns The combobox trigger and its popover.
 */
export function TasksSelectionFilter({
  clients,
  projects,
  clientIds,
  projectIds,
  onSelectionChange,
}: TasksSelectionFilterProps) {
  const visibleProjects = useMemo(
    () =>
      clientIds.length === 0
        ? [...projects]
        : projects.filter((p) => clientIds.includes(p.clientId)),
    [projects, clientIds],
  )

  const groups = useMemo<FilterComboboxGroup[]>(() => {
    const result: FilterComboboxGroup[] = [
      { id: CLIENTS_GROUP_ID, label: "Clients" },
    ]
    const seen = new Set<string>()
    const clientById = new Map(clients.map((c) => [c.id, c]))
    for (const p of visibleProjects) {
      if (seen.has(p.clientId)) continue
      seen.add(p.clientId)
      const owner = clientById.get(p.clientId)
      result.push({
        id: `projects-${p.clientId}`,
        label: `Projets · ${owner ? clientLabel(owner) : (p.client.company ?? `${p.client.firstName} ${p.client.lastName}`)}`,
      })
    }
    return result
  }, [clients, visibleProjects])

  const options = useMemo<FilterComboboxOption[]>(
    () => [
      ...clients.map((c) => ({
        id: c.id,
        label: clientLabel(c),
        groupId: CLIENTS_GROUP_ID,
      })),
      ...visibleProjects.map((p) => ({
        id: p.id,
        label: p.name,
        groupId: `projects-${p.clientId}`,
        hint: p.key,
      })),
    ],
    [clients, visibleProjects],
  )

  function handleChange(ids: string[]) {
    const clientIdSet = new Set(clients.map((c) => c.id))
    const projectIdSet = new Set(projects.map((p) => p.id))
    const nextClients: string[] = []
    const nextProjects: string[] = []
    for (const id of ids) {
      if (clientIdSet.has(id)) nextClients.push(id)
      else if (projectIdSet.has(id)) nextProjects.push(id)
      else if (clientIds.includes(id)) nextClients.push(id)
      else if (projectIds.includes(id)) nextProjects.push(id)
    }
    onSelectionChange({ clientIds: nextClients, projectIds: nextProjects })
  }

  return (
    <FilterCombobox
      label="Filtres"
      options={options}
      groups={groups}
      selected={[...clientIds, ...projectIds]}
      onChange={handleChange}
      placeholder="Rechercher un client ou un projet…"
      emptyLabel="Aucun résultat"
    />
  )
}
