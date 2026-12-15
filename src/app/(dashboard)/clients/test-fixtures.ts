import { vi } from "vitest"
import type { ClientDTO } from "@/hooks/use-clients"

/** Build a client DTO with sensible defaults, overridable per test. */
export function buildClient(overrides: Partial<ClientDTO> = {}): ClientDTO {
  return {
    id: "client-1",
    firstName: "Henri",
    lastName: "Mistral",
    company: "Mistral SAS",
    email: null,
    phone: null,
    website: null,
    address: null,
    notes: null,
    billingMode: "DAILY",
    rate: 600,
    fixedPrice: null,
    deposit: null,
    paymentTerms: null,
    category: "FREELANCE",
    stage: "ACTIVE",
    color: null,
    starred: false,
    archived: false,
    archivedAt: null,
    createdAt: "2026-07-01T00:00:00.000Z",
    ...overrides,
  }
}

/** Build the shape returned by the paginated `useClients` hook. */
export function clientsResult(
  partial: {
    data?: ClientDTO[]
    isPending?: boolean
  } = {},
) {
  return {
    data: partial.data ?? [],
    isPending: partial.isPending ?? false,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
  }
}

/** Build the shape returned by the `useClientsBillable` hook. */
export function billableResult(
  byClient: Record<string, { count: number; value: number }> = {},
) {
  const entries = Object.values(byClient)
  return {
    data: {
      byClient,
      totalCount: entries.reduce((n, e) => n + e.count, 0),
      totalValue: entries.reduce((n, e) => n + e.value, 0),
    },
  }
}
