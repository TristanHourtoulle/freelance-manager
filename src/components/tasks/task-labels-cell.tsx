"use client"

import { useEffect, useRef, useState, type CSSProperties } from "react"
import { LabelChipList } from "@/components/labels/label-chip"
import { LabelPicker } from "@/components/labels/label-picker"
import { MobileSheet } from "@/components/mobile/mobile-sheet"
import { Icon } from "@/components/ui/icon"
import { useIsMobile } from "@/hooks/use-is-mobile"
import { useSetTaskLabels, type TaskDTO } from "@/hooks/use-tasks"

export const TASK_LABELS_DESKTOP_MAX = 3
export const TASK_LABELS_MOBILE_MAX = 2
const POPOVER_WIDTH = 280
const POPOVER_GAP = 6

/**
 * Props of {@link TaskLabelsCell}.
 */
export interface TaskLabelsCellProps {
  task: Pick<TaskDTO, "id" | "title" | "labels">
}

/**
 * Labels of a task row with an inline editor: chips (capped, "+N" beyond) and
 * a discreet button opening the label picker in a popover on desktop or a
 * bottom sheet on mobile. Every change sends the full label set; the picker is
 * disabled while the mutation runs. Clicks never reach the row (selection) or
 * a surrounding link. Works for every task source since only the join table
 * changes.
 *
 * @param props - The `task` whose labels are shown and edited.
 * @returns The labels cell.
 */
export function TaskLabelsCell({ task }: TaskLabelsCellProps) {
  const isMobile = useIsMobile()
  const setLabels = useSetTaskLabels()
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<CSSProperties | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const labels = task.labels
  const selectedIds = labels.map((l) => l.id)
  const hasLabels = labels.length > 0

  useEffect(() => {
    if (!open || isMobile) return
    function onPointerDown(e: PointerEvent) {
      const target = e.target
      if (!(target instanceof Node)) return
      if (panelRef.current?.contains(target)) return
      if (buttonRef.current?.contains(target)) return
      setOpen(false)
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open, isMobile])

  function toggle() {
    if (open) {
      setOpen(false)
      return
    }
    const rect = buttonRef.current?.getBoundingClientRect()
    if (rect) {
      const left = Math.max(
        8,
        Math.min(rect.left, window.innerWidth - POPOVER_WIDTH - 8),
      )
      setAnchor({ top: rect.bottom + POPOVER_GAP, left })
    }
    setOpen(true)
  }

  function onChange(ids: string[]) {
    setLabels.mutate({ id: task.id, labelIds: ids })
  }

  const picker = (
    <LabelPicker
      selectedIds={selectedIds}
      onChange={onChange}
      disabled={setLabels.isPending}
    />
  )

  return (
    <div
      className="task-labels-cell"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {hasLabels && (
        <LabelChipList
          labels={labels}
          max={isMobile ? TASK_LABELS_MOBILE_MAX : TASK_LABELS_DESKTOP_MAX}
        />
      )}
      <button
        ref={buttonRef}
        type="button"
        className="task-labels-btn"
        aria-label={`Étiquettes de ${task.title}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Étiquettes"
        disabled={setLabels.isPending}
        onClick={toggle}
      >
        <Icon name="plus" size={11} />
        {!hasLabels && <span>Étiquettes</span>}
      </button>
      {open && isMobile && (
        <MobileSheet title="Étiquettes" onClose={() => setOpen(false)}>
          {picker}
        </MobileSheet>
      )}
      {open && !isMobile && (
        <div
          ref={panelRef}
          className="task-labels-popover"
          role="dialog"
          aria-label="Étiquettes"
          style={{ ...anchor, width: POPOVER_WIDTH }}
        >
          {picker}
        </div>
      )}
    </div>
  )
}
