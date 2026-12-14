import { beforeEach, describe, expect, it, vi } from "vitest"

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    task: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    label: { count: vi.fn() },
    taskLabel: { deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}))
vi.mock("@/lib/db", () => ({ prisma: prismaMock }))

const { assertLabelsOwned, LabelNotFoundError, setTaskLabels } = await import(
  "./task-labels"
)

describe("assertLabelsOwned", () => {
  beforeEach(() => vi.clearAllMocks())

  it("should not query anything when there are no ids", async () => {
    await assertLabelsOwned("u1", [])

    expect(prismaMock.label.count).not.toHaveBeenCalled()
  })

  it("should resolve when every id belongs to the user", async () => {
    prismaMock.label.count.mockResolvedValue(2)

    await expect(assertLabelsOwned("u1", ["a", "b"])).resolves.toBeUndefined()
    expect(prismaMock.label.count).toHaveBeenCalledWith({
      where: { userId: "u1", id: { in: ["a", "b"] } },
    })
  })

  it("should throw LabelNotFoundError when one id is unknown or foreign", async () => {
    prismaMock.label.count.mockResolvedValue(1)

    await expect(assertLabelsOwned("u1", ["a", "b"])).rejects.toBeInstanceOf(
      LabelNotFoundError,
    )
  })
})

describe("setTaskLabels", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.$transaction.mockResolvedValue([])
  })

  it("should return null without writing when the task is not the user's", async () => {
    prismaMock.task.findFirst.mockResolvedValue(null)

    expect(await setTaskLabels("u1", "t1", ["a"])).toBeNull()
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })

  it("should write only the join table, never the task row", async () => {
    prismaMock.task.findFirst.mockResolvedValue({ id: "t1" })
    prismaMock.label.count.mockResolvedValue(1)

    await setTaskLabels("u1", "t1", ["a"])

    expect(prismaMock.taskLabel.deleteMany).toHaveBeenCalledTimes(1)
    expect(prismaMock.taskLabel.createMany).toHaveBeenCalledTimes(1)
    expect(prismaMock.task.update).not.toHaveBeenCalled()
    expect(prismaMock.task.updateMany).not.toHaveBeenCalled()
  })

  it("should not write anything when a label is foreign", async () => {
    prismaMock.task.findFirst.mockResolvedValue({ id: "t1" })
    prismaMock.label.count.mockResolvedValue(0)

    await expect(setTaskLabels("u1", "t1", ["a"])).rejects.toBeInstanceOf(
      LabelNotFoundError,
    )
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })
})
