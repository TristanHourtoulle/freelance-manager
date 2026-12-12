const FALLBACK_REFERENCE_LENGTH = 6

/**
 * Human-readable reference of a task for labels and tables.
 *
 * Linear tasks show their Linear identifier (e.g. "TRI-543"). Tasks created
 * outside Linear always get an identifier at creation, so the id-based
 * fallback only guards rows written before that rule existed.
 *
 * @param task - The task's identifier and id.
 * @returns The identifier, or the last characters of the id upper-cased.
 */
export function taskReference(task: {
  id: string
  linearIdentifier: string | null
}): string {
  if (task.linearIdentifier) return task.linearIdentifier
  return task.id.slice(-FALLBACK_REFERENCE_LENGTH).toUpperCase()
}
