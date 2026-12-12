import "server-only"

/**
 * Whether an error is Prisma's unique-constraint violation (P2002).
 *
 * Idempotent create tools look the row up by `externalRef` first; this
 * catches the race where two identical calls both miss and then collide on
 * the unique index, so the loser can return the winner's row.
 *
 * @param error - Anything thrown by a Prisma call.
 * @returns True for a P2002 error.
 */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  )
}

/**
 * Run an idempotent create keyed by an external reference.
 *
 * Looks the row up first; on a miss runs `create`; if `create` loses a race
 * on the unique index, looks the row up again and returns it.
 *
 * @param find - Lookup by the caller's external reference.
 * @param create - Creation of the row; must hit the same unique index.
 * @returns The row and whether this call created it.
 * @throws Whatever `create` throws when it is not a unique violation, or the
 *   violation itself when the row still cannot be found afterwards.
 */
export async function findOrCreateByExternalRef<T>(
  find: () => Promise<T | null>,
  create: () => Promise<T>,
): Promise<{ row: T; created: boolean }> {
  const existing = await find()
  if (existing) return { row: existing, created: false }
  try {
    return { row: await create(), created: true }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    const winner = await find()
    if (!winner) throw error
    return { row: winner, created: false }
  }
}
