import { render, screen, fireEvent } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi, beforeEach } from "vitest"
import ClientsPage from "./page"
import { billableResult, buildClient, clientsResult } from "./test-fixtures"

const {
  useClientsMock,
  useClientsBillableMock,
  useClientsRecencyMock,
  pushMock,
} = vi.hoisted(() => ({
  useClientsMock: vi.fn(),
  useClientsBillableMock: vi.fn(),
  useClientsRecencyMock: vi.fn(),
  pushMock: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}))

vi.mock("next/dynamic", () => ({
  default: () => () => null,
}))

vi.mock("@/hooks/use-is-mobile", () => ({
  useIsMobile: () => false,
}))

vi.mock("@/hooks/use-clients", () => ({
  useClients: (options?: { archived?: boolean }) => useClientsMock(options),
  useClientsBillable: () => useClientsBillableMock(),
  useClientsRecency: () => useClientsRecencyMock(),
}))

vi.mock("@/hooks/use-invoices", () => ({
  useInvoices: () => ({ data: [] }),
}))

vi.mock("@/hooks/use-projects", () => ({
  useProjects: () => ({ data: [] }),
}))


describe("ClientsPage (desktop)", () => {
  beforeEach(() => {
    useClientsMock.mockReset()
    useClientsBillableMock.mockReset()
    useClientsRecencyMock.mockReset()
    useClientsRecencyMock.mockReturnValue({ data: { byClient: {} } })
    pushMock.mockReset()
    useClientsBillableMock.mockReturnValue(billableResult())
  })

  it("renders skeletons while loading, not the empty state", () => {
    useClientsMock.mockReturnValue(clientsResult({ isPending: true }))

    const { container } = render(<ClientsPage />)

    expect(container.querySelectorAll(".skeleton").length).toBeGreaterThan(0)
    expect(screen.queryByText("Aucun client")).not.toBeInTheDocument()
  })

  it("shows the empty-state CTA only once the query resolves empty", () => {
    useClientsMock.mockReturnValue(clientsResult({ data: [] }))

    render(<ClientsPage />)

    expect(screen.getByText("Aucun client")).toBeInTheDocument()
    expect(
      screen.getAllByRole("button", { name: /Nouveau client/i }),
    ).toHaveLength(2)
  })

  it("reads the 'à facturer' metric from the server-side aggregate", () => {
    useClientsMock.mockReturnValue(clientsResult({ data: [buildClient()] }))
    useClientsBillableMock.mockReturnValue(
      billableResult({ "client-1": { count: 2, value: 1000 } }),
    )

    const { container } = render(<ClientsPage />)

    const card = container.querySelector(".client-card")
    expect(card?.textContent).toMatch(/2\s*à facturer/)
  })

  it("badges a silent client from the server-side recency aggregate", () => {
    useClientsMock.mockReturnValue(clientsResult({ data: [buildClient()] }))
    useClientsRecencyMock.mockReturnValue({
      data: {
        byClient: {
          "client-1": {
            lastContactAt: "2026-01-01T00:00:00.000Z",
            silentDays: 62,
            isSilent: true,
          },
        },
      },
    })

    render(<ClientsPage />)

    expect(
      screen.getAllByText("Silencieux depuis 62 j").length,
    ).toBeGreaterThan(0)
  })

  it("shows no silence badge for a recently contacted client", () => {
    useClientsMock.mockReturnValue(clientsResult({ data: [buildClient()] }))
    useClientsRecencyMock.mockReturnValue({
      data: {
        byClient: {
          "client-1": {
            lastContactAt: "2026-03-01T00:00:00.000Z",
            silentDays: 3,
            isSilent: false,
          },
        },
      },
    })

    render(<ClientsPage />)

    expect(screen.queryByText(/Silencieux depuis/)).not.toBeInTheDocument()
  })

  it("shows a billable count larger than one task page", () => {
    useClientsMock.mockReturnValue(clientsResult({ data: [buildClient()] }))
    useClientsBillableMock.mockReturnValue(
      billableResult({ "client-1": { count: 120, value: 60000 } }),
    )

    const { container } = render(<ClientsPage />)

    expect(container.querySelector(".client-card")?.textContent).toMatch(
      /120\s*à facturer/,
    )
  })

  it("shows zero rather than a stale count for a client absent from the aggregate", () => {
    useClientsMock.mockReturnValue(clientsResult({ data: [buildClient()] }))
    useClientsBillableMock.mockReturnValue(
      billableResult({ "client-other": { count: 9, value: 4500 } }),
    )

    const { container } = render(<ClientsPage />)

    expect(container.querySelector(".client-card")?.textContent).toMatch(
      /0\s*à facturer/,
    )
  })

  it("distinguishes a filter/search miss from a truly empty list", () => {
    useClientsMock.mockReturnValue(
      clientsResult({ data: [buildClient({ billingMode: "DAILY" })] }),
    )

    render(<ClientsPage />)

    fireEvent.click(screen.getByRole("button", { name: /Forfait/i }))

    expect(screen.getByText("Aucun résultat")).toBeInTheDocument()
    expect(screen.queryByText("Aucun client")).not.toBeInTheDocument()
  })

  it("renders the Prospects and Dormants chips with their counts", () => {
    useClientsMock.mockReturnValue(
      clientsResult({
        data: [
          buildClient({ id: "client-1", stage: "LEAD" }),
          buildClient({ id: "client-2", stage: "ACTIVE" }),
          buildClient({ id: "client-3", stage: "DORMANT" }),
        ],
      }),
    )

    render(<ClientsPage />)

    expect(
      screen.getByRole("button", { name: /Prospects\s*1/ }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: /Dormants\s*1/ }),
    ).toBeInTheDocument()
  })

  it("filters the list to LEAD rows when Prospects is selected", () => {
    useClientsMock.mockReturnValue(
      clientsResult({
        data: [
          buildClient({
            id: "client-1",
            stage: "LEAD",
            company: "Lead SAS",
          }),
          buildClient({
            id: "client-2",
            stage: "ACTIVE",
            company: "Active SAS",
          }),
        ],
      }),
    )

    const { container } = render(<ClientsPage />)
    fireEvent.click(screen.getByRole("button", { name: /Prospects/ }))

    const cards = container.querySelectorAll(".client-card")
    expect(cards).toHaveLength(1)
    expect(cards[0]!.textContent).toContain("Lead SAS")
  })

  it("badges a LEAD row and leaves an ACTIVE row unbadged", () => {
    useClientsMock.mockReturnValue(
      clientsResult({ data: [buildClient({ stage: "LEAD" })] }),
    )
    const lead = render(<ClientsPage />)
    expect(screen.getByText("Prospect")).toBeInTheDocument()
    lead.unmount()

    useClientsMock.mockReturnValue(
      clientsResult({ data: [buildClient({ stage: "ACTIVE" })] }),
    )
    render(<ClientsPage />)
    expect(screen.queryByText("Prospect")).not.toBeInTheDocument()
    expect(screen.queryByText("Dormant")).not.toBeInTheDocument()
  })

  it("requests archived clients when the archived chip is toggled", () => {
    useClientsMock.mockReturnValue(clientsResult({ data: [buildClient()] }))

    render(<ClientsPage />)

    fireEvent.click(screen.getByRole("button", { name: /Archivés/i }))

    expect(useClientsMock).toHaveBeenCalledWith({ archived: true })
  })

  it("exposes each grid card as a real button", () => {
    useClientsMock.mockReturnValue(clientsResult({ data: [buildClient()] }))

    const { container } = render(<ClientsPage />)

    const card = container.querySelector(".client-card")
    expect(card?.tagName).toBe("BUTTON")
    expect(card).toHaveAttribute("type", "button")
  })

  it("reaches and activates a grid card with the keyboard only", async () => {
    const user = userEvent.setup()
    useClientsMock.mockReturnValue(clientsResult({ data: [buildClient()] }))

    const { container } = render(<ClientsPage />)
    const card = container.querySelector(".client-card") as HTMLElement

    for (let i = 0; i < 30 && document.activeElement !== card; i++) {
      await user.tab()
    }

    expect(document.activeElement).toBe(card)

    await user.keyboard("{Enter}")

    expect(pushMock).toHaveBeenCalledWith("/clients/client-1")
  })

  describe("visible clients counter", () => {
    const COUNTER = /^\d+ clients?$/
    const threeClients = () =>
      clientsResult({
        data: [
          buildClient({ id: "c1", firstName: "Henri", billingMode: "DAILY" }),
          buildClient({ id: "c2", firstName: "Alice", billingMode: "FIXED" }),
          buildClient({ id: "c3", firstName: "Bob", billingMode: "FIXED" }),
        ],
      })

    it("should show the total when no filter is applied", () => {
      useClientsMock.mockReturnValue(threeClients())

      render(<ClientsPage />)

      expect(screen.getByText(COUNTER)).toHaveTextContent("3 clients")
      expect(screen.getByText(COUNTER)).toHaveAttribute("aria-live", "polite")
    })

    it("should decrease when a search is typed", async () => {
      const user = userEvent.setup()
      useClientsMock.mockReturnValue(threeClients())

      render(<ClientsPage />)
      await user.type(screen.getByPlaceholderText(/Rechercher/), "alice")

      expect(screen.getByText(COUNTER)).toHaveTextContent("1 client")
      expect(screen.getByText(COUNTER).textContent).not.toContain("clients")
    })

    it("should decrease when a filter chip is clicked", () => {
      useClientsMock.mockReturnValue(threeClients())

      render(<ClientsPage />)
      fireEvent.click(screen.getByRole("button", { name: /^TJM\s*\d/ }))

      expect(screen.getByText(COUNTER)).toHaveTextContent("1 client")
    })

    it("should show 0 client when nothing matches", () => {
      useClientsMock.mockReturnValue(threeClients())

      render(<ClientsPage />)
      fireEvent.click(screen.getByRole("button", { name: /Horaire/ }))

      expect(screen.getByText(COUNTER)).toHaveTextContent(/^0 client$/)
    })

    it("should count the archived clients when the archived mode is on", () => {
      useClientsMock.mockReturnValue(
        clientsResult({ data: [buildClient({ archived: true })] }),
      )

      render(<ClientsPage />)
      fireEvent.click(screen.getByRole("button", { name: /Archivés/i }))

      expect(screen.getByText(COUNTER)).toHaveTextContent(/^1 client$/)
    })

    it("should not show the counter while loading", () => {
      useClientsMock.mockReturnValue(clientsResult({ isPending: true }))

      render(<ClientsPage />)

      expect(screen.queryByText(COUNTER)).not.toBeInTheDocument()
    })
  })

  it("labels the pending column exactly as the design reference", () => {
    useClientsMock.mockReturnValue(clientsResult({ data: [buildClient()] }))

    render(<ClientsPage />)

    fireEvent.click(screen.getByRole("button", { name: "Vue liste" }))

    expect(screen.getByRole("columnheader", { name: "Pending" })).toBeVisible()
    expect(
      screen.queryByRole("columnheader", { name: "À facturer" }),
    ).not.toBeInTheDocument()
  })
})
