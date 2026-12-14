"use client"

import { useEffect, useRef } from "react"

/**
 * Calls `onEscape` when the Escape key is pressed anywhere in the document.
 * The listener only exists while `enabled` is true and is removed on unmount.
 *
 * @param onEscape - Called with the keyboard event.
 * @param enabled - Listen only while true (typically the open state of a popover).
 */
export function useEscapeKey(
  onEscape: (event: KeyboardEvent) => void,
  enabled = true,
): void {
  const handlerRef = useRef(onEscape)
  useEffect(() => {
    handlerRef.current = onEscape
  })

  useEffect(() => {
    if (!enabled) return
    function listener(event: KeyboardEvent) {
      if (event.key === "Escape") handlerRef.current(event)
    }
    document.addEventListener("keydown", listener)
    return () => document.removeEventListener("keydown", listener)
  }, [enabled])
}
