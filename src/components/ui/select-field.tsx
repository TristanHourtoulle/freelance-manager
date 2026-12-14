"use client"

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react"
import { Icon } from "@/components/ui/icon"
import { fuzzyScore, normalizeSearchText } from "@/lib/fuzzy-score"

/**
 * One choice of the SelectField.
 */
export interface SelectFieldOption {
  id: string
  label: string
}

/**
 * Props of the shared SelectField component.
 */
export interface SelectFieldProps {
  /** Id of the trigger button, so a `<label htmlFor>` can target it. */
  id?: string
  /** Id of the visible label element, used to name the trigger and listbox. */
  labelId?: string
  /** Accessible name used when no visible label is wired through `labelId`. */
  label?: string
  options: readonly SelectFieldOption[]
  /** Selected option id, or an empty string when nothing is selected. */
  value: string
  onChange: (id: string) => void
  /** Text shown on the trigger while no option is selected. */
  placeholder?: string
  /** Adds an accent-insensitive search field above the options. */
  searchable?: boolean
  searchPlaceholder?: string
  emptyLabel?: string
  invalid?: boolean
  disabled?: boolean
}

/**
 * Form-field single-choice select, a fully styled replacement for a native
 * `<select>`: a `.select`-looking trigger opens a popover listbox that reuses
 * the FilterCombobox look (`filter-pop` / `filter-option`).
 *
 * Follows the WAI-ARIA select-only combobox pattern (the trigger button has
 * `role="combobox"` so `aria-invalid` is a supported attribute). The trigger opens on
 * click or ArrowDown/ArrowUp; focus then moves to the search field (when
 * `searchable`) or the listbox, whose highlight travels through
 * `aria-activedescendant`. ArrowUp/ArrowDown/Home/End move the highlight,
 * Enter picks it, Escape closes and refocuses the trigger, and a click or
 * touch outside closes without changing anything. The popover spans the
 * field width and is scrolled into view on open so it stays reachable inside
 * a scrolling modal or bottom sheet.
 *
 * @param props - Trigger `id`/`labelId`/`label`, `options`, controlled
 * `value`/`onChange` (called with the chosen option id), `placeholder`, and
 * optional `searchable`, `invalid` and `disabled` flags.
 * @returns The trigger button plus its anchored popover.
 */
export function SelectField({
  id,
  labelId,
  label,
  options,
  value,
  onChange,
  placeholder = "Choisir…",
  searchable = false,
  searchPlaceholder = "Rechercher…",
  emptyLabel = "Aucun résultat",
  invalid,
  disabled,
}: SelectFieldProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [rawActiveIndex, setActiveIndex] = useState(0)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const baseId = useId()
  const triggerId = id ?? `${baseId}-trigger`
  const listId = `${baseId}-list`
  const optionId = useCallback(
    (index: number) => `${baseId}-opt-${index}`,
    [baseId],
  )

  const selectedOption = options.find((o) => o.id === value)

  const visibleOptions = useMemo(() => {
    const q = normalizeSearchText(query.trim())
    if (!q) return [...options]
    return options.filter((o) => fuzzyScore(normalizeSearchText(o.label), q) > 0)
  }, [options, query])

  // The option list can shrink while the menu is open (projects still loading,
  // search typed), so the highlight is clamped at read time.
  const activeIndex = Math.min(
    rawActiveIndex,
    Math.max(visibleOptions.length - 1, 0),
  )

  useEffect(() => {
    if (!open) return
    if (searchable) inputRef.current?.focus()
    else listRef.current?.focus()
    popRef.current?.scrollIntoView?.({ block: "nearest" })
  }, [open, searchable])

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

  useEffect(() => {
    if (!open) return
    const el = listRef.current?.querySelector<HTMLElement>(
      `#${CSS.escape(optionId(activeIndex))}`,
    )
    el?.scrollIntoView?.({ block: "nearest" })
  }, [activeIndex, open, optionId])

  function openMenu() {
    if (disabled) return
    setQuery("")
    const index = visibleOptions.findIndex((o) => o.id === value)
    setActiveIndex(Math.max(0, index))
    setOpen(true)
  }

  function close() {
    setOpen(false)
    triggerRef.current?.focus()
  }

  function choose(index: number) {
    const option = visibleOptions[index]
    if (option) onChange(option.id)
    close()
  }

  function onTriggerKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      if (!open) openMenu()
    }
  }

  function onPopKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const last = visibleOptions.length - 1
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
        if (searchable) break
        e.preventDefault()
        setActiveIndex(0)
        break
      case "End":
        if (searchable) break
        e.preventDefault()
        setActiveIndex(Math.max(last, 0))
        break
      case "Enter":
        e.preventDefault()
        choose(activeIndex)
        break
      case " ":
        if (searchable) break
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

  const activeId =
    visibleOptions.length > 0 ? optionId(activeIndex) : undefined
  const listName = label ?? placeholder

  return (
    <div ref={wrapperRef} className="select-field">
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        className="select select-field-trigger"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-invalid={invalid ? true : undefined}
        aria-labelledby={labelId ? `${labelId} ${triggerId}` : undefined}
        aria-label={labelId ? undefined : label}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onTriggerKeyDown}
      >
        <span
          className={
            "select-field-value" + (selectedOption ? "" : " is-placeholder")
          }
        >
          {selectedOption?.label ?? placeholder}
        </span>
        <Icon
          name="chevron-down"
          size={12}
          aria-hidden="true"
          focusable="false"
          className={"muted filter-combobox-chevron" + (open ? " is-open" : "")}
        />
      </button>
      {open && (
        <div
          ref={popRef}
          className="filter-pop select-field-pop"
          onKeyDown={onPopKeyDown}
        >
          {searchable && (
            <div className="filter-pop-search">
              <Icon name="search" size={13} className="muted" />
              <input
                ref={inputRef}
                className="input"
                type="text"
                role="combobox"
                aria-expanded={open}
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={activeId}
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder}
                autoComplete="off"
                spellCheck={false}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setActiveIndex(0)
                }}
              />
            </div>
          )}
          <div
            ref={listRef}
            id={listId}
            className="filter-pop-list"
            role="listbox"
            tabIndex={searchable ? undefined : -1}
            aria-label={listName}
            aria-activedescendant={searchable ? undefined : activeId}
          >
            {visibleOptions.length === 0 && (
              <div className="filter-pop-empty">{emptyLabel}</div>
            )}
            {visibleOptions.map((o, index) => {
              const isSelected = o.id === value
              return (
                <div
                  key={o.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={isSelected}
                  className={
                    "filter-option select-field-option" +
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
