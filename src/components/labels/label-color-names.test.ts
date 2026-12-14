import { describe, expect, it } from "vitest"
import { LABEL_COLORS } from "@/domain/labels/types"
import { getLabelColorName } from "./label-color-names"

describe("getLabelColorName", () => {
  it("should return a French name for every palette color", () => {
    const names = LABEL_COLORS.map(getLabelColorName)
    expect(names.every((n) => !n.startsWith("#"))).toBe(true)
    expect(new Set(names).size).toBe(LABEL_COLORS.length)
    expect(getLabelColorName("#ef4444")).toBe("Rouge")
  })

  it("should return the hex itself when the color is not in the palette", () => {
    expect(getLabelColorName("#123456")).toBe("#123456")
    expect(getLabelColorName("")).toBe("")
  })
})
