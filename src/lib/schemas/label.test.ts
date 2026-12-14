import { describe, expect, it } from "vitest"
import {
  labelColorSchema,
  labelCreateBodySchema,
  labelNameSchema,
  labelUpdateBodySchema,
  taskLabelIdsSchema,
} from "./label"

describe("labelNameSchema", () => {
  it("should trim surrounding spaces when the name is valid", () => {
    expect(labelNameSchema.parse("  Urgent  ")).toBe("Urgent")
  })

  it("should reject the name when it is empty", () => {
    expect(labelNameSchema.safeParse("").success).toBe(false)
  })

  it("should reject the name when it only contains spaces", () => {
    expect(labelNameSchema.safeParse("   ").success).toBe(false)
  })

  it("should accept a 40-character name and reject a 41-character one", () => {
    expect(labelNameSchema.safeParse("a".repeat(40)).success).toBe(true)
    expect(labelNameSchema.safeParse("a".repeat(41)).success).toBe(false)
  })

  it("should reject the name when it is not a string", () => {
    expect(labelNameSchema.safeParse(null).success).toBe(false)
    expect(labelNameSchema.safeParse(undefined).success).toBe(false)
  })
})

describe("labelColorSchema", () => {
  it("should accept a valid lowercase hex color", () => {
    expect(labelColorSchema.parse("#3b82f6")).toBe("#3b82f6")
  })

  it("should normalize uppercase letters to lowercase", () => {
    expect(labelColorSchema.parse("#3B82F6")).toBe("#3b82f6")
  })

  it.each(["#fff", "3b82f6", "#gggggg", "#3b82f", "#3b82f6a", "", " #3b82f6"])(
    "should reject %j when it is not #rrggbb",
    (value) => {
      expect(labelColorSchema.safeParse(value).success).toBe(false)
    },
  )
})

describe("labelCreateBodySchema", () => {
  it("should parse and normalize a valid body", () => {
    expect(
      labelCreateBodySchema.parse({ name: " Bug ", color: "#EF4444" }),
    ).toEqual({ name: "Bug", color: "#ef4444" })
  })

  it("should reject the body when a field is missing", () => {
    expect(labelCreateBodySchema.safeParse({ name: "Bug" }).success).toBe(false)
    expect(labelCreateBodySchema.safeParse({ color: "#ef4444" }).success).toBe(
      false,
    )
  })

  it("should reject the body when it has unknown keys", () => {
    expect(
      labelCreateBodySchema.safeParse({
        name: "Bug",
        color: "#ef4444",
        extra: 1,
      }).success,
    ).toBe(false)
  })
})

describe("labelUpdateBodySchema", () => {
  it("should reject an empty body", () => {
    expect(labelUpdateBodySchema.safeParse({}).success).toBe(false)
  })

  it("should accept a body with only a name", () => {
    expect(labelUpdateBodySchema.parse({ name: " Bug " })).toEqual({
      name: "Bug",
    })
  })

  it("should accept a body with only a color and normalize it", () => {
    expect(labelUpdateBodySchema.parse({ color: "#EF4444" })).toEqual({
      color: "#ef4444",
    })
  })

  it("should reject the body when a provided field is invalid", () => {
    expect(labelUpdateBodySchema.safeParse({ name: "  " }).success).toBe(false)
    expect(labelUpdateBodySchema.safeParse({ color: "red" }).success).toBe(
      false,
    )
  })
})

describe("taskLabelIdsSchema", () => {
  it("should accept an empty array", () => {
    expect(taskLabelIdsSchema.parse([])).toEqual([])
  })

  it("should deduplicate ids while keeping first-appearance order", () => {
    expect(taskLabelIdsSchema.parse(["b", "a", "b", "a"])).toEqual(["b", "a"])
  })

  it("should accept exactly 20 distinct ids", () => {
    const ids = Array.from({ length: 20 }, (_, i) => `id${i}`)
    expect(taskLabelIdsSchema.parse(ids)).toEqual(ids)
  })

  it("should reject more than 20 distinct ids", () => {
    const ids = Array.from({ length: 21 }, (_, i) => `id${i}`)
    expect(taskLabelIdsSchema.safeParse(ids).success).toBe(false)
  })

  it("should accept 21 entries when duplicates reduce them to 20", () => {
    const ids = Array.from({ length: 20 }, (_, i) => `id${i}`)
    expect(taskLabelIdsSchema.safeParse([...ids, "id0"]).success).toBe(true)
  })

  it("should reject empty-string ids", () => {
    expect(taskLabelIdsSchema.safeParse(["a", ""]).success).toBe(false)
  })

  it("should reject a non-array value", () => {
    expect(taskLabelIdsSchema.safeParse("a").success).toBe(false)
    expect(taskLabelIdsSchema.safeParse(null).success).toBe(false)
  })
})
