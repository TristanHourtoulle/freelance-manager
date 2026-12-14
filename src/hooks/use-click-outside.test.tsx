import { fireEvent, render, renderHook } from "@testing-library/react"
import { createRef } from "react"
import { describe, expect, it, vi } from "vitest"
import { useClickOutside } from "./use-click-outside"
import { useEscapeKey } from "./use-escape-key"

function setup() {
  const inside = document.createElement("div")
  const outside = document.createElement("div")
  document.body.append(inside, outside)
  const ref = { current: inside }
  return {
    inside,
    outside,
    ref,
    cleanup: () => {
      inside.remove()
      outside.remove()
    },
  }
}

describe("useClickOutside", () => {
  it("should call the handler when a mousedown happens outside", () => {
    const { ref, outside, cleanup } = setup()
    const onOutside = vi.fn()
    renderHook(() => useClickOutside([ref], onOutside))
    fireEvent.mouseDown(outside)
    expect(onOutside).toHaveBeenCalledTimes(1)
    cleanup()
  })

  it("should not call the handler when the event happens inside", () => {
    const { ref, inside, cleanup } = setup()
    const onOutside = vi.fn()
    renderHook(() => useClickOutside([ref], onOutside))
    fireEvent.mouseDown(inside)
    expect(onOutside).not.toHaveBeenCalled()
    cleanup()
  })

  it("should treat every given ref as inside", () => {
    const a = setup()
    const onOutside = vi.fn()
    renderHook(() => useClickOutside([a.ref, { current: a.outside }], onOutside))
    fireEvent.mouseDown(a.outside)
    expect(onOutside).not.toHaveBeenCalled()
    a.cleanup()
  })

  it("should listen to touchstart by default", () => {
    const { ref, outside, cleanup } = setup()
    const onOutside = vi.fn()
    renderHook(() => useClickOutside([ref], onOutside))
    fireEvent.touchStart(outside)
    expect(onOutside).toHaveBeenCalledTimes(1)
    cleanup()
  })

  it("should only listen to the requested events", () => {
    const { ref, outside, cleanup } = setup()
    const onOutside = vi.fn()
    renderHook(() =>
      useClickOutside([ref], onOutside, { events: ["pointerdown"] }),
    )
    fireEvent.mouseDown(outside)
    expect(onOutside).not.toHaveBeenCalled()
    fireEvent.pointerDown(outside)
    expect(onOutside).toHaveBeenCalledTimes(1)
    cleanup()
  })

  it("should ignore events when disabled", () => {
    const { ref, outside, cleanup } = setup()
    const onOutside = vi.fn()
    renderHook(() => useClickOutside([ref], onOutside, { enabled: false }))
    fireEvent.mouseDown(outside)
    expect(onOutside).not.toHaveBeenCalled()
    cleanup()
  })

  it("should ignore events when no ref is mounted", () => {
    const { outside, cleanup } = setup()
    const onOutside = vi.fn()
    renderHook(() => useClickOutside([createRef<HTMLElement>()], onOutside))
    fireEvent.mouseDown(outside)
    expect(onOutside).not.toHaveBeenCalled()
    cleanup()
  })

  it("should ignore an event whose target is null", () => {
    const { ref, cleanup } = setup()
    const onOutside = vi.fn()
    renderHook(() => useClickOutside([ref], onOutside))
    const event = new Event("mousedown")
    Object.defineProperty(event, "target", { value: null })
    document.dispatchEvent(event)
    expect(onOutside).not.toHaveBeenCalled()
    cleanup()
  })

  it("should ignore a target detached from the document", () => {
    const { ref, outside, cleanup } = setup()
    const onOutside = vi.fn()
    outside.addEventListener("mousedown", () => outside.remove())
    renderHook(() => useClickOutside([ref], onOutside))
    fireEvent.mouseDown(outside)
    expect(onOutside).not.toHaveBeenCalled()
    cleanup()
  })

  it("should use the latest handler without re-subscribing", () => {
    const { ref, outside, cleanup } = setup()
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = renderHook(
      ({ cb }) => useClickOutside([ref], cb),
      { initialProps: { cb: first } },
    )
    rerender({ cb: second })
    fireEvent.mouseDown(outside)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
    cleanup()
  })

  it("should remove its listeners on unmount", () => {
    const { ref, outside, cleanup } = setup()
    const onOutside = vi.fn()
    const { unmount } = renderHook(() => useClickOutside([ref], onOutside))
    unmount()
    fireEvent.mouseDown(outside)
    fireEvent.touchStart(outside)
    expect(onOutside).not.toHaveBeenCalled()
    cleanup()
  })
})

describe("useEscapeKey", () => {
  it("should call the handler on Escape only", () => {
    const onEscape = vi.fn()
    renderHook(() => useEscapeKey(onEscape))
    fireEvent.keyDown(document, { key: "Enter" })
    expect(onEscape).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: "Escape" })
    expect(onEscape).toHaveBeenCalledTimes(1)
  })

  it("should ignore Escape when disabled", () => {
    const onEscape = vi.fn()
    renderHook(() => useEscapeKey(onEscape, false))
    fireEvent.keyDown(document, { key: "Escape" })
    expect(onEscape).not.toHaveBeenCalled()
  })

  it("should remove its listener on unmount", () => {
    const onEscape = vi.fn()
    const { unmount } = renderHook(() => useEscapeKey(onEscape))
    unmount()
    fireEvent.keyDown(document, { key: "Escape" })
    expect(onEscape).not.toHaveBeenCalled()
  })

  it("should work inside a rendered component", () => {
    const onEscape = vi.fn()
    function Probe() {
      useEscapeKey(onEscape)
      return null
    }
    render(<Probe />)
    fireEvent.keyDown(document.body, { key: "Escape" })
    expect(onEscape).toHaveBeenCalledTimes(1)
  })
})
