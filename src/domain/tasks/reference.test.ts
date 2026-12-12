import { describe, expect, it } from "vitest"
import { taskReference } from "@/domain/tasks/reference"

describe("taskReference", () => {
  it("should return the Linear identifier when present", () => {
    expect(taskReference({ id: "cl123abc", linearIdentifier: "TRI-1" })).toBe(
      "TRI-1",
    )
  })

  it("should fall back to the end of the id when the identifier is null", () => {
    expect(
      taskReference({ id: "clxyz0000abcdef", linearIdentifier: null }),
    ).toBe("ABCDEF")
  })

  it("should fall back when the identifier is empty", () => {
    expect(taskReference({ id: "abc", linearIdentifier: "" })).toBe("ABC")
  })
})
