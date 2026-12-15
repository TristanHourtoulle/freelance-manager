import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ToastProvider } from "@/components/providers/toast-provider"
import { CreateTaskDialog } from "./create-task-dialog"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

function makeProject(
  id: string,
  name: string,
  company: string,
  billable: boolean,
) {
  return {
    id,
    clientId: `c-${id}`,
    client: {
      id: `c-${id}`,
      firstName: "Jean",
      lastName: "Dupont",
      company,
      color: null,
    },
    name,
    key: id.toUpperCase(),
    billing: { billable },
  }
}

const PROJECTS = [
  makeProject("p1", "Refonte site", "Acme", true),
  makeProject("p2", "Open source", "Perso", false),
]

interface FetchCall {
  url: string
  init?: RequestInit
}

let calls: FetchCall[]
let postResponse: () => Response

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

function makeLabel(index: number) {
  const name = `Tag ${String(index).padStart(2, "0")}`
  return {
    id: `l${index}`,
    name,
    color: "#3b82f6",
    taskCount: 0,
    createdAt: "2026-12-14T10:00:00.000Z",
  }
}

const LABELS = [makeLabel(1), makeLabel(2)]

function installFetch(projects: unknown[], labels: unknown[] = LABELS) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      if (init?.method === "POST") return postResponse()
      if (url.startsWith("/api/labels")) return jsonResponse({ data: labels })
      return jsonResponse({ data: projects, nextCursor: null, hasMore: false })
    }),
  )
}

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

function renderDialog(props: {
  onOpenChange?: (open: boolean) => void
  defaultProjectId?: string
  open?: boolean
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const onOpenChange = props.onOpenChange ?? vi.fn()
  const tree = (open: boolean) => (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <CreateTaskDialog
          open={open}
          onOpenChange={onOpenChange}
          defaultProjectId={props.defaultProjectId}
        />
      </ToastProvider>
    </QueryClientProvider>
  )
  const view = render(tree(props.open ?? true))
  return { onOpenChange, setOpen: (open: boolean) => view.rerender(tree(open)) }
}

function postedBody() {
  const post = calls.find((c) => c.init?.method === "POST")
  return post ? JSON.parse(String(post.init?.body)) : null
}

type User = ReturnType<typeof userEvent.setup>

function projectTrigger() {
  return screen.getByRole("combobox", { name: /Projet/ })
}

function statusTrigger() {
  return screen.getByRole("combobox", { name: /Statut/ })
}

async function pickOption(user: User, trigger: HTMLElement, name: string) {
  await user.click(trigger)
  await user.click(await screen.findByRole("option", { name }))
}

async function pickProject(user: User, name: string) {
  await pickOption(user, projectTrigger(), name)
}

async function waitForProjects() {
  const user = userEvent.setup()
  await user.click(projectTrigger())
  await screen.findByRole("option", { name: /Refonte site/ })
  await user.keyboard("{Escape}")
}

beforeEach(() => {
  calls = []
  postResponse = () => jsonResponse({ id: "t1", title: "x" }, 201)
  stubMatchMedia(false)
  installFetch(PROJECTS)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("CreateTaskDialog", () => {
  it("should render nothing when closed", () => {
    renderDialog({ open: false })

    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("should not render any native select", async () => {
    renderDialog({})
    await waitForProjects()

    expect(document.querySelector("select")).toBeNull()
  })

  it("should show the placeholder until a project is chosen", async () => {
    renderDialog({})
    await waitForProjects()

    expect(projectTrigger()).toHaveTextContent("Choisir un projet…")
  })

  it("should list projects with their client name", async () => {
    const user = userEvent.setup()
    renderDialog({})

    await user.click(projectTrigger())

    expect(
      await screen.findByRole("option", { name: "Acme · Refonte site" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("option", { name: "Perso · Open source" }),
    ).toBeInTheDocument()
  })

  it("should preselect the default project when provided", async () => {
    renderDialog({ defaultProjectId: "p2" })

    await waitFor(() =>
      expect(projectTrigger()).toHaveTextContent("Perso · Open source"),
    )
  })

  it("should filter projects when typing in the search field", async () => {
    const user = userEvent.setup()
    renderDialog({})
    await waitForProjects()

    await user.click(projectTrigger())
    await user.type(
      screen.getByPlaceholderText("Rechercher un projet…"),
      "open",
    )

    expect(screen.getAllByRole("option")).toHaveLength(1)
    expect(
      screen.getByRole("option", { name: "Perso · Open source" }),
    ).toBeInTheDocument()
  })

  it("should pick a project with the keyboard", async () => {
    const user = userEvent.setup()
    renderDialog({})
    await waitForProjects()

    await user.click(projectTrigger())
    await user.keyboard("{ArrowDown}{Enter}")

    expect(projectTrigger()).toHaveTextContent("Perso · Open source")
  })

  it("should close the menu on Escape without closing the dialog", async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderDialog({})
    await waitForProjects()

    await user.click(projectTrigger())
    await user.keyboard("{Escape}")

    expect(screen.queryByRole("listbox")).toBeNull()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it("should mark the project field invalid then clear the error once chosen", async () => {
    const user = userEvent.setup()
    renderDialog({})
    await waitForProjects()

    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))
    expect(await screen.findByText("Choisis un projet.")).toBeVisible()
    expect(projectTrigger()).toHaveAttribute("aria-invalid", "true")

    await pickProject(user, "Acme · Refonte site")

    await waitFor(() =>
      expect(screen.queryByText("Choisis un projet.")).toBeNull(),
    )
    expect(projectTrigger()).not.toHaveAttribute("aria-invalid")
  })

  it("should offer the three statuses with Backlog preselected", async () => {
    const user = userEvent.setup()
    renderDialog({})
    await waitForProjects()

    expect(statusTrigger()).toHaveTextContent("Backlog")
    await user.click(statusTrigger())

    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Backlog",
      "En cours",
      "À facturer",
    ])
  })

  it("should show an empty state when there is no project", async () => {
    installFetch([])
    renderDialog({})

    expect(await screen.findByText(/Aucun projet disponible/)).toBeVisible()
    expect(
      screen.getByRole("button", { name: "Créer la tâche" }),
    ).toBeDisabled()
  })

  it("should require a project and a title when submitting an empty form", async () => {
    const user = userEvent.setup()
    renderDialog({})
    await waitForProjects()

    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    expect(await screen.findByText("Choisis un projet.")).toBeVisible()
    expect(screen.getByText("Le titre est requis.")).toBeVisible()
    expect(postedBody()).toBeNull()
  })

  it("should reject a whitespace-only title", async () => {
    const user = userEvent.setup()
    renderDialog({ defaultProjectId: "p1" })
    await waitForProjects()

    await user.type(screen.getByLabelText(/Titre/), "     ")
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    expect(await screen.findByText("Le titre est requis.")).toBeVisible()
    expect(postedBody()).toBeNull()
  })

  it("should reject a title longer than 300 characters", async () => {
    const user = userEvent.setup()
    renderDialog({ defaultProjectId: "p1" })
    await waitForProjects()

    await user.click(screen.getByLabelText(/Titre/))
    await user.paste("a".repeat(301))
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    expect(
      await screen.findByText("Le titre ne peut pas dépasser 300 caractères."),
    ).toBeVisible()
    expect(postedBody()).toBeNull()
  })

  it.each([
    ["abc", "L’estimation doit être un nombre."],
    ["NaN", "L’estimation doit être un nombre."],
    ["Infinity", "L’estimation doit être un nombre."],
    ["-1", "L’estimation doit être comprise entre 0 et 9999,99 jours."],
    ["10000", "L’estimation doit être comprise entre 0 et 9999,99 jours."],
    ["1.255", "L’estimation ne peut pas avoir plus de 2 décimales."],
    ["0.001", "L’estimation ne peut pas avoir plus de 2 décimales."],
    ["1,255", "L’estimation ne peut pas avoir plus de 2 décimales."],
  ])("should reject the estimate %s", async (value, message) => {
    const user = userEvent.setup()
    renderDialog({ defaultProjectId: "p1" })
    await waitForProjects()

    await user.type(screen.getByLabelText(/Titre/), "Tâche")
    await user.type(screen.getByLabelText(/Estimation/), value)
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    expect(await screen.findByText(message)).toBeVisible()
    expect(postedBody()).toBeNull()
  })

  it("should follow the selected project's billable flag until touched", async () => {
    const user = userEvent.setup()
    renderDialog({})
    await waitForProjects()
    const toggle = screen.getByRole("switch", { name: "Facturable" })

    await pickProject(user, "Perso · Open source")
    expect(toggle).not.toBeChecked()

    await pickProject(user, "Acme · Refonte site")
    expect(toggle).toBeChecked()

    await user.click(toggle)
    expect(toggle).not.toBeChecked()

    await pickProject(user, "Acme · Refonte site")
    await pickProject(user, "Perso · Open source")
    await pickProject(user, "Acme · Refonte site")
    expect(toggle).not.toBeChecked()
  })

  it("should submit the trimmed payload, then close, reset and toast", async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderDialog({ defaultProjectId: "p2" })
    await waitForProjects()

    await user.type(screen.getByLabelText(/Titre/), "  Écrire le brief  ")
    await user.type(screen.getByLabelText("Description"), "Détails")
    await pickOption(user, statusTrigger(), "En cours")
    await user.type(screen.getByLabelText(/Estimation/), "1.5")
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(postedBody()).toEqual({
      projectId: "p2",
      title: "Écrire le brief",
      description: "Détails",
      status: "IN_PROGRESS",
      estimateDays: 1.5,
      billable: false,
    })
    expect(await screen.findByText("Tâche créée")).toBeVisible()
  })

  it("should omit empty optional fields and default to Backlog", async () => {
    const user = userEvent.setup()
    renderDialog({ defaultProjectId: "p1" })
    await waitForProjects()

    await user.type(screen.getByLabelText(/Titre/), "Tâche")
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    await waitFor(() => expect(postedBody()).not.toBeNull())
    expect(postedBody()).toEqual({
      projectId: "p1",
      title: "Tâche",
      status: "BACKLOG",
      billable: true,
    })
  })

  it("should send the chosen labelIds in the payload", async () => {
    const user = userEvent.setup()
    renderDialog({ defaultProjectId: "p1" })
    await waitForProjects()

    await user.type(screen.getByLabelText(/Titre/), "Tâche")
    await user.click(await screen.findByRole("button", { name: /^Étiquettes/ }))
    await user.click(await screen.findByRole("option", { name: /Tag 02/ }))
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    await waitFor(() => expect(postedBody()).not.toBeNull())
    expect(postedBody().labelIds).toEqual(["l2"])
  })

  it("should not send labelIds when no label is chosen", async () => {
    const user = userEvent.setup()
    renderDialog({ defaultProjectId: "p1" })
    await waitForProjects()

    await user.type(screen.getByLabelText(/Titre/), "Tâche")
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    await waitFor(() => expect(postedBody()).not.toBeNull())
    expect(postedBody()).not.toHaveProperty("labelIds")
  })

  it("should reset the chosen labels after the dialog is closed and reopened", async () => {
    const user = userEvent.setup()
    const { setOpen } = renderDialog({ defaultProjectId: "p1" })
    await user.click(await screen.findByRole("button", { name: /^Étiquettes/ }))
    await user.click(await screen.findByRole("option", { name: /Tag 01/ }))
    await waitFor(() =>
      expect(document.querySelector(".label-chip-list")).not.toBeNull(),
    )

    setOpen(false)
    setOpen(true)

    await screen.findByRole("button", { name: /^Étiquettes/ })
    expect(document.querySelector(".label-chip-list")).toBeNull()
  })

  it("should reject more than 20 labels", async () => {
    const many = Array.from({ length: 21 }, (_, i) => makeLabel(i + 1))
    installFetch(PROJECTS, many)
    const user = userEvent.setup()
    renderDialog({ defaultProjectId: "p1" })
    await waitForProjects()

    await user.type(screen.getByLabelText(/Titre/), "Tâche")
    await user.click(await screen.findByRole("button", { name: /^Étiquettes/ }))
    // Query the options once: every ByRole lookup recomputes styles and
    // accessible names in jsdom, and 21 document-wide lookups made this the
    // slowest test of the suite, timing out under load.
    const listbox = await screen.findByRole("listbox")
    await within(listbox).findByRole("option", { name: /Tag 21/ })
    const options = within(listbox).getAllByRole("option")
    for (const label of many) {
      const option = options.find((o) => o.textContent?.includes(label.name))
      if (!option) throw new Error(`missing option ${label.name}`)
      await user.click(option)
    }
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    expect(
      await screen.findByText(
        "Une tâche ne peut pas avoir plus de 20 étiquettes.",
      ),
    ).toBeVisible()
    expect(postedBody()).toBeNull()
  })

  it("should accept an estimate with two decimals", async () => {
    const user = userEvent.setup()
    renderDialog({ defaultProjectId: "p1" })
    await waitForProjects()

    await user.type(screen.getByLabelText(/Titre/), "Tâche")
    await user.type(screen.getByLabelText(/Estimation/), "1.25")
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    await waitFor(() => expect(postedBody()?.estimateDays).toBe(1.25))
  })

  it("should accept an estimate of zero", async () => {
    const user = userEvent.setup()
    renderDialog({ defaultProjectId: "p1" })
    await waitForProjects()

    await user.type(screen.getByLabelText(/Titre/), "Tâche")
    await user.type(screen.getByLabelText(/Estimation/), "0")
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    await waitFor(() => expect(postedBody()?.estimateDays).toBe(0))
  })

  it("should keep the dialog open and show the message when the API fails", async () => {
    postResponse = () => jsonResponse({ error: "Projet introuvable" }, 404)
    const user = userEvent.setup()
    const { onOpenChange } = renderDialog({ defaultProjectId: "p1" })
    await waitForProjects()

    await user.type(screen.getByLabelText(/Titre/), "Tâche")
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Projet introuvable",
    )
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/Titre/)).toHaveValue("Tâche")
    expect(screen.getByRole("button", { name: "Créer la tâche" })).toBeEnabled()
  })

  it("should disable submit while the request is pending", async () => {
    let release: (r: Response) => void = () => {}
    postResponse = () => {
      throw new Error("unused")
    }
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init })
        if (init?.method === "POST")
          return new Promise<Response>((resolve) => {
            release = resolve
          })
        return jsonResponse({
          data: PROJECTS,
          nextCursor: null,
          hasMore: false,
        })
      }),
    )
    const user = userEvent.setup()
    renderDialog({ defaultProjectId: "p1" })
    await waitForProjects()

    await user.type(screen.getByLabelText(/Titre/), "Tâche")
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }))

    expect(await screen.findByRole("button", { name: "…" })).toBeDisabled()
    release(jsonResponse({ id: "t1" }, 201))
  })

  it("should close without posting when cancelled", async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderDialog({})
    await waitForProjects()

    await user.click(screen.getByRole("button", { name: "Annuler" }))

    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(postedBody()).toBeNull()
  })

  it("should render as a bottom sheet on mobile", async () => {
    stubMatchMedia(true)
    renderDialog({})
    await waitForProjects()

    expect(document.querySelector(".sheet")).not.toBeNull()
    expect(document.querySelector(".modal")).toBeNull()
  })
})
