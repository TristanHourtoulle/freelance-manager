import { describe, expect, it } from "vitest"
import { LABEL_COLORS } from "@/domain/labels/types"
import {
  FALLBACK_LABEL_COLOR,
  contrastRatio,
  deriveLabelColors,
  normalizeLabelHex,
} from "./label-color"

describe("normalizeLabelHex", () => {
  it("should lowercase a valid hex when it has uppercase letters", () => {
    expect(normalizeLabelHex("#EF4444")).toBe("#ef4444")
  })

  it.each(["", "   ", "#fff", "#12345", "#1234567", "ef4444", "#gggggg"])(
    "should fall back to the neutral grey when the value is %j",
    (value) => {
      expect(normalizeLabelHex(value)).toBe(FALLBACK_LABEL_COLOR)
    },
  )

  it("should fall back when the value is not a string", () => {
    expect(normalizeLabelHex(undefined)).toBe(FALLBACK_LABEL_COLOR)
    expect(normalizeLabelHex(null)).toBe(FALLBACK_LABEL_COLOR)
  })

  it("should trim surrounding spaces", () => {
    expect(normalizeLabelHex(" #3B82F6 ")).toBe("#3b82f6")
  })
})

describe("contrastRatio", () => {
  it("should return 21 between black and white", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5)
  })

  it("should return 1 for identical colors", () => {
    expect(contrastRatio("#3b82f6", "#3b82f6")).toBeCloseTo(1, 5)
  })
})

describe("deriveLabelColors", () => {
  it("should build a translucent tinted background from the color", () => {
    const { background, border } = deriveLabelColors("#ef4444")
    expect(background).toBe("rgba(239, 68, 68, 0.16)")
    expect(border).toBe("rgba(239, 68, 68, 0.32)")
  })

  it("should give every palette color a readable text (contrast >= 4.5)", () => {
    for (const hex of LABEL_COLORS) {
      const { text, surface } = deriveLabelColors(hex)
      expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("should keep text readable for extreme colors", () => {
    for (const hex of ["#000000", "#ffffff", "#0000ff", "#ffff00"]) {
      const { text, surface } = deriveLabelColors(hex)
      expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("should use the neutral grey when the hex is invalid", () => {
    expect(deriveLabelColors("nope")).toEqual(
      deriveLabelColors(FALLBACK_LABEL_COLOR),
    )
  })

  it("should treat uppercase and lowercase hex identically", () => {
    expect(deriveLabelColors("#A855F7")).toEqual(deriveLabelColors("#a855f7"))
  })
})
