import { beforeEach, describe, expect, it, vi } from "vitest"
import { Prisma } from "@/generated/prisma/client"

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    label: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}))

vi.mock("@/lib/db", () => ({ prisma: prismaMock }))

import {
  createLabel,
  deleteLabel,
  LabelNameConflictError,
  listLabels,
  serializeLabel,
  updateLabel,
} from "./labels"

const createdAt = new Date("2026-12-01T10:00:00.000Z")

function row(id: string, name: string, tasks = 0) {
  return { id, name, color: "#ef4444", createdAt, _count: { tasks } }
}

function uniqueViolation() {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint", {
    code: "P2002",
    clientVersion: "test",
  })
}

describe("labels data layer", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe("serializeLabel", () => {
    it("should expose taskCount and an ISO createdAt when serializing a row", () => {
      expect(serializeLabel(row("l1", "Bug", 3))).toEqual({
        id: "l1",
        name: "Bug",
        color: "#ef4444",
        taskCount: 3,
        createdAt: "2026-12-01T10:00:00.000Z",
      })
    })
  })

  describe("listLabels", () => {
    it("should filter by user and sort by lowercase name then id when listing", async () => {
      prismaMock.label.findMany.mockResolvedValue([
        row("l3", "bravo"),
        row("l2", "Alpha"),
        row("l5", "Bravo"),
        row("l4", "alpha"),
      ])

      const result = await listLabels("user-1")

      expect(prismaMock.label.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: "user-1" } }),
      )
      expect(result.map((label) => label.id)).toEqual(["l2", "l4", "l3", "l5"])
    })

    it("should return an empty list when the user has no label", async () => {
      prismaMock.label.findMany.mockResolvedValue([])
      expect(await listLabels("user-1")).toEqual([])
    })
  })

  describe("createLabel", () => {
    it("should create the label for the user when the name is free", async () => {
      prismaMock.label.create.mockResolvedValue(row("l1", "Bug"))

      const result = await createLabel("user-1", {
        name: "Bug",
        color: "#ef4444",
      })

      expect(prismaMock.label.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { userId: "user-1", name: "Bug", color: "#ef4444" },
        }),
      )
      expect(result.taskCount).toBe(0)
    })

    it("should throw LabelNameConflictError when Prisma reports P2002", async () => {
      prismaMock.label.create.mockRejectedValue(uniqueViolation())
      await expect(
        createLabel("user-1", { name: "Bug", color: "#ef4444" }),
      ).rejects.toBeInstanceOf(LabelNameConflictError)
    })

    it("should rethrow unrelated errors when creation fails", async () => {
      const failure = new Error("db down")
      prismaMock.label.create.mockRejectedValue(failure)
      await expect(
        createLabel("user-1", { name: "Bug", color: "#ef4444" }),
      ).rejects.toBe(failure)
    })
  })

  describe("updateLabel", () => {
    it("should scope the update to the user and return the fresh label", async () => {
      prismaMock.label.updateMany.mockResolvedValue({ count: 1 })
      prismaMock.label.findFirst.mockResolvedValue(row("l1", "New", 2))

      const result = await updateLabel("user-1", "l1", { name: "New" })

      expect(prismaMock.label.updateMany).toHaveBeenCalledWith({
        where: { id: "l1", userId: "user-1" },
        data: { name: "New" },
      })
      expect(result?.taskCount).toBe(2)
    })

    it("should return null when the label does not belong to the user", async () => {
      prismaMock.label.updateMany.mockResolvedValue({ count: 0 })
      expect(await updateLabel("user-1", "other", { color: "#000000" })).toBe(
        null,
      )
      expect(prismaMock.label.findFirst).not.toHaveBeenCalled()
    })

    it("should throw LabelNameConflictError when Prisma reports P2002", async () => {
      prismaMock.label.updateMany.mockRejectedValue(uniqueViolation())
      await expect(
        updateLabel("user-1", "l1", { name: "Taken" }),
      ).rejects.toBeInstanceOf(LabelNameConflictError)
    })
  })

  describe("deleteLabel", () => {
    it("should return true when a label of the user is deleted", async () => {
      prismaMock.label.deleteMany.mockResolvedValue({ count: 1 })
      expect(await deleteLabel("user-1", "l1")).toBe(true)
      expect(prismaMock.label.deleteMany).toHaveBeenCalledWith({
        where: { id: "l1", userId: "user-1" },
      })
    })

    it("should return false when nothing matches the user and id", async () => {
      prismaMock.label.deleteMany.mockResolvedValue({ count: 0 })
      expect(await deleteLabel("user-1", "other")).toBe(false)
    })
  })
})
