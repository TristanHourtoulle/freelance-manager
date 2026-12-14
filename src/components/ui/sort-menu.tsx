"use client"

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react"
import { Icon } from "@/components/ui/icon"

/**
 * One choice of the SortMenu.
 */
export interface SortMenuOption<T extends string> {
  id: T
  label: string
}

/**
 * Props of the shared SortMenu component.
 */
export interface SortMenuProps<T extends string> {
  /** Accessible name of the control, also shown before the current choice. */
  label: string
  options: readonly SortMenuOption<T>[]
  value: T
  onChange: (id: T) => void
}

/**
 * Single-choice dropdown menu, a fully styled replacement for a native
 * `<select>`: a trigger button opens a popover listbox that reuses the
 * FilterCombobox look (`filter-pop` / `filter-option`).
 *
 * Follows the WAI-ARIA collapsible listbox pattern. The trigger opens on
 * click, Enter, Space or ArrowDown/ArrowUp; focus then moves to the listbox,
 * whose highlight travels through `aria-activedescendant`. ArrowUp/ArrowDown/
 * Home/End move the highlight, Enter or Space picks it, Escape closes and
 * returns focus to the trigger, and a click or touch outside closes without
 * changing anything. Options are plain tap targets (no hover dependency) with
 * a taller hit area on touch screens.
 *
 * @param props - Accessible `label`, `options`, controlled `value` and
 * `onChange` called with the chosen option id.
 * @returns The trigger button plus its anchored popover.
 */
export function SortMenu<T extends string>({
  label,
  options,
  value,
  onChange,
}: SortMenuProps<T>) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const baseId = useId()
  const listId = `${baseId}-list`
  const optionId = (index: number) => `${baseId}-opt-${index}`

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.id === value),
  )
  const selectedOption = options[selectedIndex]

  useEffect(() => {
    if (!open) return
    listRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: MouseEvent | TouchEvent) {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("touchstart", onPointerDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("touchstart", onPointerDown)
    }
  }, [open])

  function openMenu() {
    setActiveIndex(selectedIndex)
    setOpen(true)
  }

  function close() {
    setOpen(false)
    triggerRef.current?.focus()
  }

  function choose(index: number) {
    const option = options[index]
    if (option) onChange(option.id)
    close()
  }

  function onTriggerKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      if (!open) openMenu()
    }
  }

  function onListKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const last = options.length - 1
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault()
        setActiveIndex((a) => Math.min(a + 1, last))
        break
      case "ArrowUp":
        e.preventDefault()
        setActiveIndex((a) => Math.max(a - 1, 0))
        break
      case "Home":
        e.preventDefault()
        setActiveIndex(0)
        break
      case "End":
        e.preventDefault()
        setActiveIndex(last)
        break
      case "Enter":
      case " ":
        e.preventDefault()
        choose(activeIndex)
        break
      case "Escape":
        e.preventDefault()
        e.stopPropagation()
        close()
        break
      case "Tab":
        setOpen(false)
        break
    }
  }

  return (
    <div ref={wrapperRef} className="filter-combobox sort-menu">
      <button
        ref={triggerRef}
        type="button"
        className="btn btn-secondary"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label} : ${selectedOption?.label ?? ""}`}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onTriggerKeyDown}
      >
        <Icon name="arrow-up" size={14} aria-hidden="true" />
        <span className="muted">{label}</span>
        <span>{selectedOption?.label}</span>
        <Icon
          name="chevron-down"
          size={12}
          aria-hidden="true"
          focusable="false"
          className={"muted filter-combobox-chevron" + (open ? " is-open" : "")}
        />
      </button>
      {open && (
        <div className="filter-pop sort-menu-pop">
          <div
            ref={listRef}
            id={listId}
            className="filter-pop-list"
            role="listbox"
            tabIndex={-1}
            aria-label={label}
            aria-activedescendant={optionId(activeIndex)}
            onKeyDown={onListKeyDown}
          >
            {options.map((o, index) => {
              const isSelected = index === selectedIndex
              return (
                <div
                  key={o.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={isSelected}
                  className={
                    "filter-option sort-menu-option" +
                    (index === activeIndex ? " active" : "")
                  }
                  onClick={() => choose(index)}
                  onMouseEnter={() => setActiveIndex(index)}
                >
                  <span className="filter-option-label">{o.label}</span>
                  {isSelected && (
                    <Icon
                      name="check"
                      size={13}
                      aria-hidden="true"
                      className="sort-menu-check"
                    />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
