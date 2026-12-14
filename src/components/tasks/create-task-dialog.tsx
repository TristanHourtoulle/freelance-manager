"use client"

import { useId, useMemo, useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { LabelPicker } from "@/components/labels/label-picker"
import { Modal } from "@/components/ui/modal"
import { SelectField } from "@/components/ui/select-field"
import { MobileSheet } from "@/components/mobile/mobile-sheet"
import { useIsMobile } from "@/hooks/use-is-mobile"
import { useAllProjects, type ProjectDTO } from "@/hooks/use-projects"
import { useCreateTask } from "@/hooks/use-tasks"
import {
  CREATE_TASK_STATUS_OPTIONS,
  buildCreateTaskPayload,
  createTaskFormSchema,
  type CreateTaskFormValues,
} from "./create-task-form-schema"

export interface CreateTaskDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultProjectId?: string
}

function projectLabel(project: ProjectDTO): string {
  const { client } = project
  const clientName =
    client.company?.trim() || `${client.firstName} ${client.lastName}`.trim()
  return `${clientName} · ${project.name}`
}

/**
 * Dialog to create a manual task in a project, shown as a centered modal on
 * desktop and as a bottom sheet on mobile.
 *
 * The form lives in an inner component mounted only while open, so every
 * opening starts from a clean state. The "Facturable" switch follows the
 * selected project's billable flag until the user touches it.
 *
 * @param open Whether the dialog is displayed.
 * @param onOpenChange Called with `false` on cancel, backdrop, Escape or success.
 * @param defaultProjectId Project preselected when the dialog opens.
 */
export function CreateTaskDialog({
  open,
  onOpenChange,
  defaultProjectId,
}: CreateTaskDialogProps) {
  if (!open) return null
  return (
    <CreateTaskDialogContent
      onOpenChange={onOpenChange}
      defaultProjectId={defaultProjectId}
    />
  )
}

function CreateTaskDialogContent({
  onOpenChange,
  defaultProjectId,
}: Omit<CreateTaskDialogProps, "open">) {
  const formId = useId()
  const isMobile = useIsMobile()
  const { data: projects, isComplete } = useAllProjects()
  const createTask = useCreateTask()
  const [billableOverride, setBillableOverride] = useState<boolean | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<CreateTaskFormValues>({
    resolver: zodResolver(createTaskFormSchema),
    defaultValues: {
      projectId: defaultProjectId ?? "",
      title: "",
      description: "",
      status: "BACKLOG",
      estimate: "",
      labelIds: [],
    },
  })

  const projectId = useWatch({ control, name: "projectId" })
  const status = useWatch({ control, name: "status" })
  const projectOptions = useMemo(
    () => projects.map((p) => ({ id: p.id, label: projectLabel(p) })),
    [projects],
  )
  const statusOptions = useMemo(
    () => CREATE_TASK_STATUS_OPTIONS.map((o) => ({ id: o.value, label: o.label })),
    [],
  )
  const selectedProject = projects.find((p) => p.id === projectId)
  const billable = billableOverride ?? selectedProject?.billing.billable ?? true
  const noProject = isComplete && projects.length === 0
  const submitDisabled = createTask.isPending || noProject

  const close = () => onOpenChange(false)

  const onSubmit = handleSubmit((values) => {
    setSubmitError(null)
    createTask.mutate(buildCreateTaskPayload(values, billable), {
      onSuccess: close,
      onError: (e) => setSubmitError(e.message),
    })
  })

  const titleId = `${formId}-title`
  const projectFieldId = `${formId}-project`
  const projectLabelId = `${formId}-project-label`
  const statusLabelId = `${formId}-status-label`
  const descriptionId = `${formId}-description`
  const statusId = `${formId}-status`
  const estimateId = `${formId}-estimate`

  const fields = (
    <form id={formId} onSubmit={onSubmit} noValidate className="col gap-12">
      <div className="field">
        <label
          className="field-label"
          id={projectLabelId}
          htmlFor={projectFieldId}
        >
          Projet<span className="req">*</span>
        </label>
        <SelectField
          id={projectFieldId}
          labelId={projectLabelId}
          label="Projet"
          options={projectOptions}
          value={projectId}
          placeholder="Choisir un projet…"
          searchPlaceholder="Rechercher un projet…"
          emptyLabel="Aucun projet"
          searchable
          invalid={Boolean(errors.projectId)}
          onChange={(id) =>
            setValue("projectId", id, {
              shouldValidate: Boolean(errors.projectId),
            })
          }
        />
        {errors.projectId && <FieldError message={errors.projectId.message} />}
        {noProject && (
          <div className="field-hint">
            Aucun projet disponible. Crée d’abord un projet pour y ajouter une
            tâche.
          </div>
        )}
      </div>

      <div className="field">
        <label className="field-label" htmlFor={titleId}>
          Titre<span className="req">*</span>
        </label>
        <input
          id={titleId}
          className="input"
          placeholder="Ex. Intégrer la maquette de la page d’accueil"
          autoComplete="off"
          aria-invalid={errors.title ? true : undefined}
          {...register("title")}
        />
        {errors.title && <FieldError message={errors.title.message} />}
      </div>

      <div className="field">
        <label className="field-label" htmlFor={descriptionId}>
          Description
        </label>
        <textarea
          id={descriptionId}
          className="input"
          rows={3}
          placeholder="Contexte, critères d’acceptation…"
          style={{ resize: "vertical", minHeight: 64 }}
          {...register("description")}
        />
      </div>

      <div className="field-grid-2">
        <div className="field">
          <label className="field-label" id={statusLabelId} htmlFor={statusId}>
            Statut
          </label>
          <SelectField
            id={statusId}
            labelId={statusLabelId}
            label="Statut"
            options={statusOptions}
            value={status}
            onChange={(next) => {
              const option = CREATE_TASK_STATUS_OPTIONS.find(
                (o) => o.value === next,
              )
              if (option) setValue("status", option.value)
            }}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={estimateId}>
            Estimation en jours
          </label>
          <input
            id={estimateId}
            className="input num"
            inputMode="decimal"
            placeholder="0,5"
            autoComplete="off"
            aria-invalid={errors.estimate ? true : undefined}
            {...register("estimate")}
          />
          {errors.estimate && <FieldError message={errors.estimate.message} />}
        </div>
      </div>

      <div className="field">
        <span className="field-label">Étiquettes</span>
        <Controller
          control={control}
          name="labelIds"
          render={({ field }) => (
            <LabelPicker
              selectedIds={field.value}
              onChange={field.onChange}
            />
          )}
        />
        {errors.labelIds && <FieldError message={errors.labelIds.message} />}
      </div>

      <div className="field">
        <label
          className="row gap-8"
          style={{ fontSize: 13, color: "var(--text-0)", cursor: "pointer" }}
        >
          <input
            type="checkbox"
            role="switch"
            checked={billable}
            onChange={(e) => setBillableOverride(e.target.checked)}
            style={{ accentColor: "var(--accent)" }}
          />
          <span>Facturable</span>
        </label>
        <div className="field-hint">
          Les tâches non facturables sont exclues du pipeline de facturation.
        </div>
      </div>

      {submitError && (
        <div className="xs" style={{ color: "var(--danger)" }} role="alert">
          {submitError}
        </div>
      )}
    </form>
  )

  const cancelButton = (
    <button type="button" className="btn btn-ghost" onClick={close}>
      Annuler
    </button>
  )
  const submitButton = (
    <button
      type="submit"
      form={formId}
      className="btn btn-primary"
      disabled={submitDisabled}
    >
      {createTask.isPending ? "…" : "Créer la tâche"}
    </button>
  )

  if (isMobile) {
    return (
      <MobileSheet
        title="Nouvelle tâche"
        description="Ajoute une tâche manuelle à un projet."
        onClose={close}
      >
        <div className="sheet-fields">{fields}</div>
        <div className="row gap-8" style={{ marginTop: 16 }}>
          {cancelButton}
          {submitButton}
        </div>
      </MobileSheet>
    )
  }

  return (
    <Modal
      title="Nouvelle tâche"
      subtitle="Ajoute une tâche manuelle à un projet."
      onClose={close}
      width={520}
      footer={
        <>
          {cancelButton}
          {submitButton}
        </>
      }
    >
      {fields}
    </Modal>
  )
}

function FieldError({ message }: { message: string | undefined }) {
  return (
    <div className="xs" style={{ color: "var(--danger)" }}>
      {message}
    </div>
  )
}
