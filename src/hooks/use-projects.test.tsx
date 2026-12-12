import { renderHook, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"
import { useAllProjects } from "./use-projects"

const { apiGetMock } = vi.hoisted(() => ({ apiGetMock: vi.fn() }))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
vi.mock("@/lib/api-client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client")
  return { ...actual, api: { get: apiGetMock, delete: vi.fn() } }
})

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
  }
}

describe("useAllProjects", () => {
  it("should follow every page so projects past the first 50 are known", async () => {
    apiGetMock.mockImplementation(async (url: string) =>
      url.includes("cursor=p2")
        ? { data: [{ id: "p3" }], nextCursor: null, hasMore: false }
        : url.includes("cursor=p1")
          ? { data: [{ id: "p2" }], nextCursor: "p2", hasMore: true }
          : { data: [{ id: "p1" }], nextCursor: "p1", hasMore: true },
    )

    const { result } = renderHook(() => useAllProjects(), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current.isComplete).toBe(true))
    expect(result.current.data.map((p) => p.id)).toEqual(["p1", "p2", "p3"])
    expect(apiGetMock).toHaveBeenCalledTimes(3)
  })

  it("should report incomplete while pages are still loading", () => {
    apiGetMock.mockImplementation(() => new Promise(() => {}))

    const { result } = renderHook(() => useAllProjects(), {
      wrapper: makeWrapper(),
    })

    expect(result.current.isComplete).toBe(false)
    expect(result.current.data).toEqual([])
  })
})
