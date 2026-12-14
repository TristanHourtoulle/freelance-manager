import { renderHook, act } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useTasksFilters } from "./use-tasks-filters"

const { replaceMock, searchState } = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  searchState: { value: "" },
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock }),
  usePathname: () => "/tasks",
  useSearchParams: () => new URLSearchParams(searchState.value),
}))

const PROJECTS = [
  { id: "p1", clientId: "c1" },
  { id: "p2", clientId: "c2" },
]

function lastUrl(): URL {
  const call = replaceMock.mock.calls.at(-1)
  expect(call?.[1]).toEqual({ scroll: false })
  return new URL(String(call?.[0]), "http://localhost")
}

beforeEach(() => {
  replaceMock.mockClear()
  searchState.value = ""
})

describe("useTasksFilters", () => {
  it("should expose defaults for an empty URL", () => {
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    expect(result.current.status).toBe("pending")
    expect(result.current.sources).toEqual([])
    expect(result.current.sort).toBeNull()
    expect(result.current.order).toBe("desc")
    expect(result.current.clientIds).toEqual([])
    expect(result.current.projectIds).toEqual([])
  })

  it("should read every filter from the URL, including legacy params", () => {
    searchState.value =
      "status=done&source=MANUAL&sort=estimate&order=asc&clientId=c1&projectIds=p1"
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    expect(result.current).toMatchObject({
      status: "done",
      sources: ["MANUAL"],
      sort: "estimate",
      order: "asc",
      clientIds: ["c1"],
      projectIds: ["p1"],
    })
  })

  it("should write the status and keep unrelated params", () => {
    searchState.value = "q=abc&source=LINEAR"
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    act(() => result.current.setStatus("all"))
    const url = lastUrl()
    expect(url.pathname).toBe("/tasks")
    expect(url.searchParams.get("status")).toBe("all")
    expect(url.searchParams.get("q")).toBe("abc")
    expect(url.searchParams.get("source")).toBe("LINEAR")
  })

  it("should drop the status param when set back to the default", () => {
    searchState.value = "status=done"
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    act(() => result.current.setStatus("pending"))
    expect(replaceMock).toHaveBeenCalledWith("/tasks", { scroll: false })
  })

  it("should change sources without resetting the other filters", () => {
    searchState.value = "status=done&sort=estimate&order=asc&clientIds=c1"
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    act(() => result.current.setSources(["REGIE", "LINEAR"]))
    const params = lastUrl().searchParams
    expect(params.get("source")).toBe("LINEAR,REGIE")
    expect(params.get("status")).toBe("done")
    expect(params.get("sort")).toBe("estimate")
    expect(params.get("order")).toBe("asc")
    expect(params.get("clientIds")).toBe("c1")
  })

  it("should write and clear the sort", () => {
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    act(() => result.current.setSort("createdAt", "asc"))
    expect(lastUrl().searchParams.get("sort")).toBe("createdAt")
    expect(lastUrl().searchParams.get("order")).toBe("asc")
    act(() => result.current.setSort(null))
    expect(lastUrl().searchParams.has("sort")).toBe(false)
    expect(lastUrl().searchParams.has("order")).toBe(false)
  })

  it("should prune projects of de-selected clients and rewrite legacy params", () => {
    searchState.value = "clientId=c1&projectId=p1&status=all"
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    act(() =>
      result.current.setSelection({ clientIds: ["c2"], projectIds: ["p1", "p2"] }),
    )
    const params = lastUrl().searchParams
    expect(params.get("clientIds")).toBe("c2")
    expect(params.get("projectIds")).toBe("p2")
    expect(params.has("clientId")).toBe(false)
    expect(params.has("projectId")).toBe(false)
    expect(params.get("status")).toBe("all")
  })

  it("should read labelIds from the URL, deduped and sorted", () => {
    searchState.value = "labelIds=l2,l1,l2"
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    expect(result.current.labelIds).toEqual(["l1", "l2"])
  })

  it("should write labelIds sorted and keep the other filters and unrelated params", () => {
    searchState.value = "q=abc&status=done&clientIds=c1"
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    act(() => result.current.setLabelIds(["l2", "l1"]))
    const params = lastUrl().searchParams
    expect(params.get("labelIds")).toBe("l1,l2")
    expect(params.get("status")).toBe("done")
    expect(params.get("clientIds")).toBe("c1")
    expect(params.get("q")).toBe("abc")
  })

  it("should drop the labelIds param when the selection is emptied", () => {
    searchState.value = "labelIds=l1"
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    act(() => result.current.setLabelIds([]))
    expect(replaceMock).toHaveBeenCalledWith("/tasks", { scroll: false })
  })

  it("should keep labelIds when another filter changes", () => {
    searchState.value = "labelIds=l1,l2"
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    act(() => result.current.setStatus("all"))
    expect(lastUrl().searchParams.get("labelIds")).toBe("l1,l2")
  })

  it("should clear labelIds on reset and keep unrelated params", () => {
    searchState.value = "q=abc&labelIds=l1,l2"
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    act(() => result.current.resetFilters())
    expect(replaceMock).toHaveBeenCalledWith("/tasks?q=abc", { scroll: false })
  })

  it("should reset every filter but keep unrelated params", () => {
    searchState.value = "q=abc&status=done&source=MANUAL&sort=estimate&clientIds=c1"
    const { result } = renderHook(() => useTasksFilters(PROJECTS))
    act(() => result.current.resetFilters())
    expect(replaceMock).toHaveBeenCalledWith("/tasks?q=abc", { scroll: false })
  })
})
