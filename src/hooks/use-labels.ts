"use client"

import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import { api, isApiErrorWithStatus } from "@/lib/api-client"
import { qk, STALE_TIME } from "@/hooks/query-keys"
import { useToast } from "@/components/providers/toast-provider"
import type { LabelDTO } from "@/domain/labels/types"

export type { LabelDTO, TaskLabelDTO } from "@/domain/labels/types"

export interface CreateLabelPayload {
  name: string
  color: string
}

export interface UpdateLabelPayload {
  id: string
  name?: string
  color?: string
}

/**
 * All of the user's labels, sorted by name by the API.
 *
 * @returns A query resolving to the {@link LabelDTO} list.
 */
export function useLabels() {
  return useQuery({
    queryKey: qk.labels(),
    queryFn: () => api.get<{ data: LabelDTO[] }>("/api/labels"),
    select: (res) => res.data,
    staleTime: STALE_TIME.list,
  })
}

function invalidateLabelGraph(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: qk.labels() })
  qc.invalidateQueries({ queryKey: qk.tasks.all() })
}

/**
 * Shared toast wiring for the label mutations. `onError` leaves a 409
 * (duplicate name) to the caller's form to display inline and raises a French
 * error toast for anything else.
 */
function useLabelToasts(errorTitle: string) {
  const { toast } = useToast()
  const onError = (e: unknown) => {
    if (isApiErrorWithStatus(e, 409)) return
    toast({
      variant: "error",
      title: errorTitle,
      description: e instanceof Error ? e.message : String(e),
    })
  }
  return { toast, onError }
}

/** Create a label. A 409 rejection is rethrown to the caller without a toast. */
export function useCreateLabel() {
  const qc = useQueryClient()
  const { toast, onError } = useLabelToasts("Étiquette non créée")
  return useMutation({
    mutationFn: (input: CreateLabelPayload) =>
      api.post<LabelDTO>("/api/labels", input),
    onSuccess: () => {
      invalidateLabelGraph(qc)
      toast({ variant: "success", title: "Étiquette créée" })
    },
    onError,
  })
}

/** Rename and/or recolor a label. A 409 rejection is left to the caller. */
export function useUpdateLabel() {
  const qc = useQueryClient()
  const { toast, onError } = useLabelToasts("Étiquette non modifiée")
  return useMutation({
    mutationFn: ({ id, ...input }: UpdateLabelPayload) =>
      api.patch<LabelDTO>(`/api/labels/${id}`, input),
    onSuccess: () => {
      invalidateLabelGraph(qc)
      toast({ variant: "success", title: "Étiquette modifiée" })
    },
    onError,
  })
}

/** Delete a label; the tasks that carried it are kept. */
export function useDeleteLabel() {
  const qc = useQueryClient()
  const { toast, onError } = useLabelToasts("Étiquette non supprimée")
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/api/labels/${id}`),
    onSuccess: () => {
      invalidateLabelGraph(qc)
      toast({ variant: "success", title: "Étiquette supprimée" })
    },
    onError,
  })
}
