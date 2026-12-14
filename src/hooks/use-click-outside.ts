"use client"

import { useEffect, useRef, type RefObject } from "react"

/** Pointer events that count as an "outside" interaction by default. */
export const DEFAULT_OUTSIDE_EVENTS = ["mousedown", "touchstart"] as const

export type OutsideEventName = "mousedown" | "touchstart" | "pointerdown"

export interface UseClickOutsideOptions {
  /** Listen only while true (typically the open state of a popover). */
  enabled?: boolean
  /** Document events to listen to; mousedown + touchstart by default. */
  events?: readonly OutsideEventName[]
}

/**
 * Calls `onOutside` when a pointer interaction starts outside every given
 * element. Targets that are not DOM nodes, or that were detached from the
 * document by the time the event is handled (e.g. a button that unmounts
 * itself on press), are ignored so they never count as an outside click. Does
 * nothing while none of the refs is mounted. The listeners are removed when
 * `enabled` turns false or the component unmounts.
 *
 * @param refs - Elements considered "inside"; unmounted (null) refs are skipped.
 * @param onOutside - Called with the original event for an outside interaction.
 * @param options - `enabled` flag (default true) and the `events` to listen to.
 */
export function useClickOutside(
  refs: readonly RefObject<HTMLElement | null>[],
  onOutside: (event: Event) => void,
  { enabled = true, events = DEFAULT_OUTSIDE_EVENTS }: UseClickOutsideOptions = {},
): void {
  const refsRef = useRef(refs)
  const handlerRef = useRef(onOutside)
  useEffect(() => {
    refsRef.current = refs
    handlerRef.current = onOutside
  })
  const eventsKey = events.join(",")

  useEffect(() => {
    if (!enabled) return
    const names = eventsKey.split(",") as OutsideEventName[]
    function listener(event: Event) {
      const target = event.target
      if (!(target instanceof Node) || !target.isConnected) return
      const mounted = refsRef.current
        .map((r) => r.current)
        .filter((el): el is HTMLElement => el !== null)
      if (mounted.length === 0) return
      if (mounted.some((el) => el.contains(target))) return
      handlerRef.current(event)
    }
    for (const name of names) document.addEventListener(name, listener)
    return () => {
      for (const name of names) document.removeEventListener(name, listener)
    }
  }, [enabled, eventsKey])
}
