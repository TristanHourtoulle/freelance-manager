import "server-only"
import { prisma } from "@/lib/db"
import { TASK_DTO_SELECT, type TaskDtoRow } from "@/lib/data/task-dto"

/** Thrown when a label id is unknown or belongs to another user. */
export class LabelNotFoundError extends Error {
  constructor() {
    super("Label not found")
    this.name = "LabelNotFoundError"
  }
}

/**
 * Check that every label id belongs to the user.
 *
 * @param userId - The expected owner of the labels.
 * @param labelIds - Label ids, already deduplicated.
 * @throws LabelNotFoundError when one id is unknown or owned by someone else.
 */
export async function assertLabelsOwned(
  userId: string,
  labelIds: readonly string[],
): Promise<void> {
  if (labelIds.length === 0) return
  const owned = await prisma.label.count({
    where: { userId, id: { in: [...labelIds] } },
  })
  if (owned !== labelIds.length) throw new LabelNotFoundError()
}

/**
 * Replace the whole label set of a task, for any task source.
 *
 * Only the `task_labels` join table is written; the `Task` row (including a
 * Linear-mirrored one) is never updated.
 *
 * @param userId - The owner; the task and every label must belong to them.
 * @param taskId - The task to relabel.
 * @param labelIds - The complete new set, deduplicated; `[]` removes all labels.
 * @returns The task row with its labels, or null when the task is unknown or foreign.
 * @throws LabelNotFoundError when a label id is unknown or foreign.
 */
export async function setTaskLabels(
  userId: string,
  taskId: string,
  labelIds: readonly string[],
): Promise<TaskDtoRow | null> {
  const owned = await prisma.task.findFirst({
    where: { id: taskId, userId },
    select: { id: true },
  })
  if (!owned) return null
  await assertLabelsOwned(userId, labelIds)

  await prisma.$transaction([
    prisma.taskLabel.deleteMany({
      where: { taskId, labelId: { notIn: [...labelIds] } },
    }),
    prisma.taskLabel.createMany({
      data: labelIds.map((labelId) => ({ taskId, labelId })),
      skipDuplicates: true,
    }),
  ])

  return prisma.task.findFirst({
    where: { id: taskId, userId },
    select: TASK_DTO_SELECT,
  })
}
