"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api-client"
import { qk, STALE_TIME } from "@/hooks/query-keys"
import type { LabelDTO } from "@/domain/labels/types"

/**
 * Loads the user's labels, sorted by name by the API.
 *
 * @returns A query resolving to the label list.
 */
export function useLabels() {
  return useQuery({
    queryKey: qk.labels(),
    queryFn: () => api.get<{ data: LabelDTO[] }>("/api/labels"),
    select: (res) => res.data,
    staleTime: STALE_TIME.list,
  })
}
