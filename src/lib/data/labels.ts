import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db"
import type { LabelDTO } from "@/domain/labels/types"

/** Thrown when a label name already exists for the user (unique on userId + name). */
export class LabelNameConflictError extends Error {
  constructor() {
    super("A label with this name already exists")
    this.name = "LabelNameConflictError"
  }
}

interface LabelRow {
  id: string
  name: string
  color: string
  createdAt: Date
  _count: { tasks: number }
}

const labelSelect = {
  id: true,
  name: true,
  color: true,
  createdAt: true,
  _count: { select: { tasks: true } },
} as const

/**
 * Converts a label row (with its task count) into the API DTO.
 *
 * @param row - Label row selected with `_count.tasks`.
 * @returns The LabelDTO, with `createdAt` as an ISO string.
 */
export function serializeLabel(row: LabelRow): LabelDTO {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    taskCount: row._count.tasks,
    createdAt: row.createdAt.toISOString(),
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  )
}

/**
 * Lists the user's labels with their task count, sorted by name
 * (case-insensitive) then id.
 *
 * @param userId - Owner of the labels.
 * @returns The labels as DTOs.
 */
export async function listLabels(userId: string): Promise<LabelDTO[]> {
  const rows = await prisma.label.findMany({
    where: { userId },
    select: labelSelect,
  })
  return rows
    .toSorted((a, b) => {
      const byName = a.name.toLowerCase().localeCompare(b.name.toLowerCase())
      if (byName !== 0) return byName
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
    })
    .map(serializeLabel)
}

/**
 * Creates a label for the user.
 *
 * @param userId - Owner of the new label.
 * @param input - Already validated name and color.
 * @returns The created label (taskCount 0).
 * @throws LabelNameConflictError when the user already has a label with this name.
 */
export async function createLabel(
  userId: string,
  input: { name: string; color: string },
): Promise<LabelDTO> {
  try {
    const row = await prisma.label.create({
      data: { userId, name: input.name, color: input.color },
      select: labelSelect,
    })
    return serializeLabel(row)
  } catch (error) {
    if (isUniqueViolation(error)) throw new LabelNameConflictError()
    throw error
  }
}

/**
 * Updates the name and/or color of a label owned by the user.
 *
 * @param userId - Owner of the label; another user's label is treated as missing.
 * @param id - Label id.
 * @param input - Already validated fields to change.
 * @returns The updated label, or null when it does not exist for this user.
 * @throws LabelNameConflictError when another label of the user has this name.
 */
export async function updateLabel(
  userId: string,
  id: string,
  input: { name?: string; color?: string },
): Promise<LabelDTO | null> {
  try {
    const updated = await prisma.label.updateMany({
      where: { id, userId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
      },
    })
    if (updated.count !== 1) return null
    const row = await prisma.label.findFirst({
      where: { id, userId },
      select: labelSelect,
    })
    return row ? serializeLabel(row) : null
  } catch (error) {
    if (isUniqueViolation(error)) throw new LabelNameConflictError()
    throw error
  }
}

/**
 * Deletes a label owned by the user; its task links cascade, tasks are kept.
 *
 * @param userId - Owner of the label; another user's label is treated as missing.
 * @param id - Label id.
 * @returns True when a label was deleted, false when it does not exist for this user.
 */
export async function deleteLabel(
  userId: string,
  id: string,
): Promise<boolean> {
  const deleted = await prisma.label.deleteMany({ where: { id, userId } })
  return deleted.count === 1
}
