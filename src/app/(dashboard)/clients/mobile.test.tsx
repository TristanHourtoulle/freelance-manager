import { render, screen, fireEvent } from "@testing-library/react"
import { describe, expect, it, vi, beforeEach } from "vitest"
import { MobileClientsPage } from "./mobile"
import { billableResult, buildClient, clientsResult } from "./test-fixtures"

const { useClientsMock } = vi.hoisted(() => ({ useClientsMock: vi.fn() }))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock("next/dynamic", () => ({
  default: () => () => null,
}))

vi.mock("@/components/mobile/mobile-topbar", () => ({
  MobileTopbar: () => null,
}))

vi.mock("@/hooks/use-clients", () => ({
  useClients: () => useClientsMock(),
  useClientsBillable: () => billableResult(),
  useClientsRecency: () => ({ data: { byClient: {} } }),
}))

vi.mock("@/hooks/use-invoices", () => ({
  useInvoices: () => ({ data: [] }),
}))

vi.mock("@/hooks/use-projects", () => ({
  useProjects: () => ({ data: [] }),
}))

describe("MobileClientsPage", () => {
  const COUNTER = /^\d+ clients?$/

  beforeEach(() => {
    useClientsMock.mockReset()
    useClientsMock.mockReturnValue(
      clientsResult({
        data: [
          buildClient({ id: "c1", billingMode: "DAILY" }),
          buildClient({ id: "c2", billingMode: "FIXED" }),
          buildClient({ id: "c3", billingMode: "FIXED", archived: true }),
        ],
      }),
    )
  })

  it("should show the count of non-archived clients when no filter is applied", () => {
    render(<MobileClientsPage />)

    expect(screen.getByText(COUNTER)).toHaveTextContent("2 clients")
    expect(screen.getByText(COUNTER)).toHaveAttribute("aria-live", "polite")
  })

  it("should show the singular when a filter leaves one client", () => {
    render(<MobileClientsPage />)
    fireEvent.click(screen.getByRole("button", { name: "TJM" }))

    expect(screen.getByText(COUNTER)).toHaveTextContent(/^1 client$/)
  })

  it("should show 0 client when a search matches nothing", () => {
    render(<MobileClientsPage />)
    fireEvent.change(screen.getByPlaceholderText("Rechercher un client"), {
      target: { value: "zzz" },
    })

    expect(screen.getByText(COUNTER)).toHaveTextContent(/^0 client$/)
  })
})
