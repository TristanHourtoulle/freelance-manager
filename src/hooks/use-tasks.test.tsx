import { renderHook, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useCreateTask, useTaskCounts, useTasks } from "./use-tasks"

const { toastMock, apiGetMock, apiPostMock } = vi.hoisted(() => ({
  toastMock: vi.fn(),
  apiGetMock: vi.fn(),
  apiPostMock: vi.fn(),
}))

vi.mock("@/components/providers/toast-provider", () => ({
  useToast: () => ({ toast: toastMock }),
}))

vi.mock("@/lib/api-client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client")
  return {
    ...actual,
    api: { get: apiGetMock, post: apiPostMock, patch: vi.fn() },
  }
})

const COUNTS = {
  all: 3,
  pending: 1,
  done: 1,
  in_progress: 1,
  invoiced: 0,
  non_billable: 0,
  unestimatedCount: 0,
}

const EMPTY_PAGE = { data: [], nextCursor: null, hasMore: false }

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
  }
  return { queryClient, Wrapper }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("useTaskCounts", () => {
  beforeEach(() => {
    apiGetMock.mockResolvedValue(COUNTS)
  })

  it("sends the selection as comma-separated params", async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(
      () => useTaskCounts({ clientIds: ["c2", "c1"], projectIds: ["p1"] }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledWith(
      "/api/tasks?summary=status&clientIds=c1%2Cc2&projectIds=p1",
    )
  })

  it("shares one cache entry between reordered and duplicated selections", async () => {
    const { queryClient, Wrapper } = createWrapper()
    const first = renderHook(
      () => useTaskCounts({ clientIds: ["b", "a", "a"] }),
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHook(() => useTaskCounts({ clientIds: ["a", "b"] }), {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1)
  })

  it("treats empty arrays as no filter, sharing the unfiltered entry", async () => {
    const { queryClient, Wrapper } = createWrapper()
    const filtered = renderHook(
      () => useTaskCounts({ clientIds: [], projectIds: [] }),
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(filtered.result.current.isSuccess).toBe(true))

    const bare = renderHook(() => useTaskCounts(), { wrapper: Wrapper })
    await waitFor(() => expect(bare.result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledTimes(1)
    expect(apiGetMock).toHaveBeenCalledWith("/api/tasks?summary=status")
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1)
  })

  it("keeps the counts key under the tasks prefix for shared invalidation", async () => {
    const { queryClient, Wrapper } = createWrapper()
    const { result } = renderHook(() => useTaskCounts({ clientIds: ["c1"] }), {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    const keys = queryClient
      .getQueryCache()
      .getAll()
      .map((q) => q.queryKey)
    expect(keys).toEqual([["tasks", "counts", { clientIds: ["c1"] }]])
  })
})

describe("useTasks", () => {
  beforeEach(() => {
    apiGetMock.mockResolvedValue(EMPTY_PAGE)
  })

  it("sends the selection as comma-separated params", async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(
      () => useTasks({ clientIds: ["c2", "c1"], projectIds: ["p2", "p1"] }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledWith(
      "/api/tasks?clientIds=c1%2Cc2&projectIds=p1%2Cp2&limit=50",
    )
  })

  it("shares one cache entry between reordered selections", async () => {
    const { queryClient, Wrapper } = createWrapper()
    const first = renderHook(() => useTasks({ clientIds: ["b", "a"] }), {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHook(() => useTasks({ clientIds: ["a", "b", "b"] }), {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1)
  })

  it("treats empty arrays as no filter, sharing the unfiltered entry", async () => {
    const { queryClient, Wrapper } = createWrapper()
    const filtered = renderHook(
      () => useTasks({ clientIds: [], projectIds: [] }),
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(filtered.result.current.isSuccess).toBe(true))

    const bare = renderHook(() => useTasks(), { wrapper: Wrapper })
    await waitFor(() => expect(bare.result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledTimes(1)
    expect(apiGetMock).toHaveBeenCalledWith("/api/tasks?limit=50")
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1)
  })

  it("keeps the previous page as placeholder data while a changed selection refetches", async () => {
    const firstPage = {
      data: [{ id: "task-1", title: "Kept task" }],
      nextCursor: null,
      hasMore: false,
    }
    apiGetMock.mockResolvedValueOnce(firstPage)
    const { Wrapper } = createWrapper()

    const { result, rerender } = renderHook(
      ({ clientIds }: { clientIds: string[] }) => useTasks({ clientIds }),
      { wrapper: Wrapper, initialProps: { clientIds: ["a"] } },
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    apiGetMock.mockReturnValueOnce(new Promise(() => {}))
    rerender({ clientIds: ["b"] })

    expect(result.current.isPending).toBe(false)
    expect(result.current.isPlaceholderData).toBe(true)
    expect(result.current.data).toEqual(firstPage.data)
  })
})

describe("useTaskCounts placeholder", () => {
  it("keeps the previous counts while a changed selection refetches", async () => {
    apiGetMock.mockResolvedValueOnce(COUNTS)
    const { Wrapper } = createWrapper()

    const { result, rerender } = renderHook(
      ({ clientIds }: { clientIds: string[] }) => useTaskCounts({ clientIds }),
      { wrapper: Wrapper, initialProps: { clientIds: ["a"] } },
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    apiGetMock.mockReturnValueOnce(new Promise(() => {}))
    rerender({ clientIds: ["b"] })

    expect(result.current.isPending).toBe(false)
    expect(result.current.isPlaceholderData).toBe(true)
    expect(result.current.data).toEqual(COUNTS)
  })
})

describe("useCreateTask", () => {
  const CREATED = { id: "t1", title: "Écrire le brief" }
  const PAYLOAD = { projectId: "p1", title: "Écrire le brief" }

  it("should POST the payload to /api/tasks when mutated", async () => {
    apiPostMock.mockResolvedValue(CREATED)
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useCreateTask(), { wrapper: Wrapper })

    await result.current.mutateAsync(PAYLOAD)

    expect(apiPostMock).toHaveBeenCalledWith("/api/tasks", PAYLOAD)
  })

  it("should invalidate every task-count consumer when the task is created", async () => {
    apiPostMock.mockResolvedValue(CREATED)
    const { queryClient, Wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    const { result } = renderHook(() => useCreateTask(), { wrapper: Wrapper })

    await result.current.mutateAsync(PAYLOAD)

    const keys = invalidate.mock.calls.map((c) => c[0]?.queryKey)
    expect(keys).toEqual(
      expect.arrayContaining([
        ["tasks"],
        ["projects"],
        ["project"],
        ["client"],
        ["clients"],
        ["dashboard"],
        ["analytics"],
      ]),
    )
  })

  it("should show a success toast when the task is created", async () => {
    apiPostMock.mockResolvedValue(CREATED)
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useCreateTask(), { wrapper: Wrapper })

    await result.current.mutateAsync(PAYLOAD)

    expect(toastMock).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", title: "Tâche créée" }),
    )
  })

  it("should not invalidate nor toast when the API rejects", async () => {
    apiPostMock.mockRejectedValue(new Error("Projet introuvable"))
    const { queryClient, Wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    const { result } = renderHook(() => useCreateTask(), { wrapper: Wrapper })

    await expect(result.current.mutateAsync(PAYLOAD)).rejects.toThrow(
      "Projet introuvable",
    )

    expect(invalidate).not.toHaveBeenCalled()
    expect(toastMock).not.toHaveBeenCalled()
  })
})
