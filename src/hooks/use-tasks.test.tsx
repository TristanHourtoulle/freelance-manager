import { renderHook, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  useCreateTask,
  useSetTaskLabels,
  useTaskCounts,
  useTasks,
} from "./use-tasks"

const { toastMock, apiGetMock, apiPostMock, apiPutMock } = vi.hoisted(() => ({
  toastMock: vi.fn(),
  apiGetMock: vi.fn(),
  apiPostMock: vi.fn(),
  apiPutMock: vi.fn(),
}))

vi.mock("@/components/providers/toast-provider", () => ({
  useToast: () => ({ toast: toastMock }),
}))

vi.mock("@/lib/api-client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client")
  return {
    ...actual,
    api: {
      get: apiGetMock,
      post: apiPostMock,
      put: apiPutMock,
      patch: vi.fn(),
    },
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

  it("sends a deduped, sorted source list and shares the cache entry", async () => {
    const { queryClient, Wrapper } = createWrapper()
    const first = renderHook(
      () => useTaskCounts({ source: ["REGIE", "LINEAR", "REGIE"] }),
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))
    const second = renderHook(
      () => useTaskCounts({ source: ["LINEAR", "REGIE"] }),
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledTimes(1)
    expect(apiGetMock).toHaveBeenCalledWith(
      "/api/tasks?summary=status&source=LINEAR%2CREGIE",
    )
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1)
  })

  it("sends a deduped, sorted labelIds list and shares the cache entry", async () => {
    const { queryClient, Wrapper } = createWrapper()
    const first = renderHook(
      () => useTaskCounts({ labelIds: ["l2", "l1", "l2"] }),
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))
    const second = renderHook(() => useTaskCounts({ labelIds: ["l1", "l2"] }), {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledTimes(1)
    expect(apiGetMock).toHaveBeenCalledWith(
      "/api/tasks?summary=status&labelIds=l1%2Cl2",
    )
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1)
  })

  it("omits labelIds when the list is empty", async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useTaskCounts({ labelIds: [] }), {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledWith("/api/tasks?summary=status")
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

  it("sends source, status list, invoiced, sort and order only when set", async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(
      () =>
        useTasks({
          source: ["REGIE", "LINEAR"],
          status: ["DONE", "PENDING_INVOICE"],
          invoiced: false,
          billable: false,
          sort: "estimate",
          order: "asc",
        }),
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    const url = new URL(String(apiGetMock.mock.calls[0]?.[0]), "http://x")
    expect(url.searchParams.get("source")).toBe("LINEAR,REGIE")
    expect(url.searchParams.get("status")).toBe("DONE,PENDING_INVOICE")
    expect(url.searchParams.get("invoiced")).toBe("false")
    expect(url.searchParams.get("billable")).toBe("false")
    expect(url.searchParams.get("sort")).toBe("estimate")
    expect(url.searchParams.get("order")).toBe("asc")
  })

  it("sends a deduped, sorted labelIds list and shares the cache entry", async () => {
    const { queryClient, Wrapper } = createWrapper()
    const first = renderHook(() => useTasks({ labelIds: ["l2", "l1", "l2"] }), {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))
    const second = renderHook(() => useTasks({ labelIds: ["l1", "l2"] }), {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledTimes(1)
    expect(apiGetMock).toHaveBeenCalledWith(
      "/api/tasks?labelIds=l1%2Cl2&limit=50",
    )
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1)
  })

  it("omits labelIds when the list is empty, sharing the unfiltered entry", async () => {
    const { queryClient, Wrapper } = createWrapper()
    const filtered = renderHook(() => useTasks({ labelIds: [] }), {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(filtered.result.current.isSuccess).toBe(true))
    const bare = renderHook(() => useTasks(), { wrapper: Wrapper })
    await waitFor(() => expect(bare.result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledTimes(1)
    expect(apiGetMock).toHaveBeenCalledWith("/api/tasks?limit=50")
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1)
  })

  it("does not send order without sort", async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useTasks({ order: "asc" }), {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledWith("/api/tasks?limit=50")
  })

  it("shares one cache entry between equivalent source and status selections", async () => {
    const { queryClient, Wrapper } = createWrapper()
    const first = renderHook(
      () =>
        useTasks({
          source: ["MANUAL", "LINEAR"],
          status: ["DONE", "IN_PROGRESS"],
        }),
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHook(
      () =>
        useTasks({
          source: ["LINEAR", "MANUAL", "LINEAR"],
          status: "IN_PROGRESS,DONE",
        }),
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledTimes(1)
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

describe("useSetTaskLabels", () => {
  it("should PUT the full label set and invalidate tasks when it succeeds", async () => {
    apiPutMock.mockResolvedValue({ id: "t1", labels: [] })
    const { queryClient, Wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    const { result } = renderHook(() => useSetTaskLabels(), {
      wrapper: Wrapper,
    })

    await result.current.mutateAsync({ id: "t1", labelIds: ["l1", "l2"] })

    expect(apiPutMock).toHaveBeenCalledWith("/api/tasks/t1/labels", {
      labelIds: ["l1", "l2"],
    })
    const keys = invalidate.mock.calls.map((c) => c[0]?.queryKey)
    expect(keys).toEqual(expect.arrayContaining([["tasks"], ["labels"]]))
    expect(toastMock).not.toHaveBeenCalled()
  })

  it("should send an empty list to remove every label", async () => {
    apiPutMock.mockResolvedValue({ id: "t1", labels: [] })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useSetTaskLabels(), {
      wrapper: Wrapper,
    })

    await result.current.mutateAsync({ id: "t1", labelIds: [] })

    expect(apiPutMock).toHaveBeenCalledWith("/api/tasks/t1/labels", {
      labelIds: [],
    })
  })

  it("should toast and skip invalidation when the API rejects", async () => {
    apiPutMock.mockRejectedValue(new Error("Étiquette introuvable"))
    const { queryClient, Wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    const { result } = renderHook(() => useSetTaskLabels(), {
      wrapper: Wrapper,
    })

    await expect(
      result.current.mutateAsync({ id: "t1", labelIds: ["x"] }),
    ).rejects.toThrow("Étiquette introuvable")

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: "error",
          title: "Étiquettes non enregistrées",
        }),
      ),
    )
    expect(invalidate).not.toHaveBeenCalled()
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
