"use client"

import { useId, useState } from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { LabelColorPicker } from "@/components/labels/label-color-picker"
import { Modal } from "@/components/ui/modal"
import {
  LABEL_COLORS,
  LABEL_NAME_MAX_LENGTH,
  type LabelDTO,
} from "@/domain/labels/types"
import { useCreateLabel, useUpdateLabel } from "@/hooks/use-labels"
import { isApiErrorWithStatus } from "@/lib/api-client"
import {
  labelCreateBodySchema,
  type LabelCreateInput,
} from "@/lib/schemas/label"

export const LABEL_DUPLICATE_NAME_MESSAGE = "Une étiquette porte déjà ce nom."
const EMPTY_NAME_MESSAGE = "Le nom est obligatoire."
const TOO_LONG_NAME_MESSAGE = `Le nom ne peut pas dépasser ${LABEL_NAME_MAX_LENGTH} caractères.`
const DEFAULT_COLOR = LABEL_COLORS[5]

export interface LabelFormDialogProps {
  /** Label being edited; omit to create a new one. */
  label?: LabelDTO
  onClose: () => void
}

/**
 * Create / edit modal for a label: name field with a length counter and the
 * shared color palette. A duplicate name (409) is shown inline on the field.
 *
 * @param props - The label to edit (none = creation) and the close handler.
 */
export function LabelFormDialog({ label, onClose }: LabelFormDialogProps) {
  const formId = useId()
  const create = useCreateLabel()
  const update = useUpdateLabel()
  const [duplicate, setDuplicate] = useState(false)
  const isEdit = label !== undefined

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<LabelCreateInput>({
    resolver: zodResolver(labelCreateBodySchema),
    defaultValues: {
      name: label?.name ?? "",
      color: label?.color ?? DEFAULT_COLOR,
    },
  })

  const name = useWatch({ control, name: "name" })
  const color = useWatch({ control, name: "color" })
  const isPending = create.isPending || update.isPending

  const callbacks = {
    onSuccess: onClose,
    onError: (e: unknown) => {
      if (isApiErrorWithStatus(e, 409)) setDuplicate(true)
    },
  }

  const onSubmit = handleSubmit((values) => {
    setDuplicate(false)
    if (label) {
      const unchanged =
        values.name.trim() === label.name &&
        values.color.toLowerCase() === label.color
      if (unchanged) return onClose()
      update.mutate({ id: label.id, ...values }, callbacks)
      return
    }
    create.mutate(values, callbacks)
  })

  const nameId = `${formId}-name`
  const errorMessage = duplicate
    ? LABEL_DUPLICATE_NAME_MESSAGE
    : errors.name
      ? name.trim().length === 0
        ? EMPTY_NAME_MESSAGE
        : TOO_LONG_NAME_MESSAGE
      : null

  return (
    <Modal
      title={isEdit ? "Modifier l'étiquette" : "Nouvelle étiquette"}
      onClose={onClose}
      width={460}
      footer={
        <>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            disabled={isPending}
          >
            Annuler
          </button>
          <button
            type="submit"
            form={formId}
            className="btn btn-primary"
            disabled={isPending}
          >
            {isPending ? "Enregistrement…" : isEdit ? "Enregistrer" : "Créer"}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="col gap-12">
        <div className="field">
          <label className="field-label" htmlFor={nameId}>
            Nom<span className="req">*</span>
          </label>
          <input
            id={nameId}
            className="input"
            placeholder="Ex. Urgent"
            autoComplete="off"
            autoFocus
            aria-invalid={errorMessage ? true : undefined}
            {...register("name", { onChange: () => setDuplicate(false) })}
          />
          <div
            className="row xs"
            style={{ justifyContent: "space-between", gap: 8 }}
          >
            <span role="alert" style={{ color: "var(--danger)" }}>
              {errorMessage}
            </span>
            <span className="muted num" aria-label="Compteur de caractères">
              {name.length}/{LABEL_NAME_MAX_LENGTH}
            </span>
          </div>
        </div>

        <div className="field">
          <span className="field-label">Couleur</span>
          <LabelColorPicker
            value={color}
            onChange={(hex) =>
              setValue("color", hex, { shouldDirty: true, shouldValidate: true })
            }
          />
        </div>
      </form>
    </Modal>
  )
}
