import { renderHook, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ApiError } from "@/lib/api-client"
import type { LabelDTO } from "@/domain/labels/types"
import {
  useCreateLabel,
  useDeleteLabel,
  useLabels,
  useUpdateLabel,
} from "./use-labels"

const { toastMock, apiGetMock, apiPostMock, apiPatchMock, apiDeleteMock } =
  vi.hoisted(() => ({
    toastMock: vi.fn(),
    apiGetMock: vi.fn(),
    apiPostMock: vi.fn(),
    apiPatchMock: vi.fn(),
    apiDeleteMock: vi.fn(),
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
      patch: apiPatchMock,
      delete: apiDeleteMock,
    },
  }
})

const LABEL: LabelDTO = {
  id: "l1",
  name: "Urgent",
  color: "#ef4444",
  taskCount: 2,
  createdAt: "2026-12-14T10:00:00.000Z",
}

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

function invalidatedKeys(client: QueryClient) {
  return vi
    .mocked(client.invalidateQueries)
    .mock.calls.map((c) => c[0]?.queryKey)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("useLabels", () => {
  it("should return the label list unwrapped from the data envelope", async () => {
    apiGetMock.mockResolvedValue({ data: [LABEL] })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useLabels(), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(apiGetMock).toHaveBeenCalledWith("/api/labels")
    expect(result.current.data).toEqual([LABEL])
  })

  it("should cache the list under the labels key", async () => {
    apiGetMock.mockResolvedValue({ data: [] })
    const { queryClient, Wrapper } = createWrapper()
    const { result } = renderHook(() => useLabels(), { wrapper: Wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(queryClient.getQueryCache().getAll()[0]?.queryKey).toEqual([
      "labels",
    ])
  })
})

describe("useCreateLabel", () => {
  const PAYLOAD = { name: "Urgent", color: "#ef4444" }

  it("should POST the payload and invalidate labels and tasks when it succeeds", async () => {
    apiPostMock.mockResolvedValue(LABEL)
    const { queryClient, Wrapper } = createWrapper()
    vi.spyOn(queryClient, "invalidateQueries")
    const { result } = renderHook(() => useCreateLabel(), { wrapper: Wrapper })

    await result.current.mutateAsync(PAYLOAD)

    expect(apiPostMock).toHaveBeenCalledWith("/api/labels", PAYLOAD)
    expect(invalidatedKeys(queryClient)).toEqual(
      expect.arrayContaining([["labels"], ["tasks"]]),
    )
    expect(toastMock).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", title: "Étiquette créée" }),
    )
  })

  it("should rethrow a 409 without toasting when the name already exists", async () => {
    apiPostMock.mockRejectedValue(new ApiError("Nom déjà pris", 409))
    const { queryClient, Wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    const { result } = renderHook(() => useCreateLabel(), { wrapper: Wrapper })

    await expect(result.current.mutateAsync(PAYLOAD)).rejects.toMatchObject({
      status: 409,
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(toastMock).not.toHaveBeenCalled()
    expect(invalidate).not.toHaveBeenCalled()
  })

  it("should show an error toast when the API fails with another status", async () => {
    apiPostMock.mockRejectedValue(new ApiError("Erreur serveur", 500))
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useCreateLabel(), { wrapper: Wrapper })

    await expect(result.current.mutateAsync(PAYLOAD)).rejects.toThrow()

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: "error",
          title: "Étiquette non créée",
          description: "Erreur serveur",
        }),
      ),
    )
  })
})

describe("useUpdateLabel", () => {
  it("should PATCH the label without the id in the body when mutated", async () => {
    apiPatchMock.mockResolvedValue(LABEL)
    const { queryClient, Wrapper } = createWrapper()
    vi.spyOn(queryClient, "invalidateQueries")
    const { result } = renderHook(() => useUpdateLabel(), { wrapper: Wrapper })

    await result.current.mutateAsync({ id: "l1", name: "Bloquant" })

    expect(apiPatchMock).toHaveBeenCalledWith("/api/labels/l1", {
      name: "Bloquant",
    })
    expect(invalidatedKeys(queryClient)).toEqual(
      expect.arrayContaining([["labels"], ["tasks"]]),
    )
  })

  it("should not toast when the rename conflicts (409)", async () => {
    apiPatchMock.mockRejectedValue(new ApiError("Nom déjà pris", 409))
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useUpdateLabel(), { wrapper: Wrapper })

    await expect(
      result.current.mutateAsync({ id: "l1", name: "Autre" }),
    ).rejects.toMatchObject({ status: 409 })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(toastMock).not.toHaveBeenCalled()
  })

  it("should toast when the label is not found (404)", async () => {
    apiPatchMock.mockRejectedValue(new ApiError("Introuvable", 404))
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useUpdateLabel(), { wrapper: Wrapper })

    await expect(
      result.current.mutateAsync({ id: "l1", color: "#3b82f6" }),
    ).rejects.toThrow()

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: "error",
          title: "Étiquette non modifiée",
        }),
      ),
    )
  })
})

describe("useDeleteLabel", () => {
  it("should DELETE the label and invalidate labels and tasks when it succeeds", async () => {
    apiDeleteMock.mockResolvedValue(undefined)
    const { queryClient, Wrapper } = createWrapper()
    vi.spyOn(queryClient, "invalidateQueries")
    const { result } = renderHook(() => useDeleteLabel(), { wrapper: Wrapper })

    await result.current.mutateAsync("l1")

    expect(apiDeleteMock).toHaveBeenCalledWith("/api/labels/l1")
    expect(invalidatedKeys(queryClient)).toEqual(
      expect.arrayContaining([["labels"], ["tasks"]]),
    )
    expect(toastMock).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: "success",
        title: "Étiquette supprimée",
      }),
    )
  })

  it("should toast an error and skip invalidation when the API fails", async () => {
    apiDeleteMock.mockRejectedValue(new ApiError("Erreur serveur", 500))
    const { queryClient, Wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    const { result } = renderHook(() => useDeleteLabel(), { wrapper: Wrapper })

    await expect(result.current.mutateAsync("l1")).rejects.toThrow()

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: "error",
          title: "Étiquette non supprimée",
        }),
      ),
    )
    expect(invalidate).not.toHaveBeenCalled()
  })
})
