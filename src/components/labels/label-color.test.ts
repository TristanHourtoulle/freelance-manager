import { describe, expect, it } from "vitest"
import { LABEL_COLORS } from "@/domain/labels/types"
import {
  NEUTRAL_LABEL_COLOR,
  contrastRatio,
  getLabelColors,
} from "./label-color"

const SURFACE: [number, number, number] = [24, 28, 33]

function rgbOf(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
}

describe("getLabelColors", () => {
  it("should return a tinted translucent background when the hex is valid", () => {
    const colors = getLabelColors("#ef4444")
    expect(colors.background).toBe("rgba(239, 68, 68, 0.16)")
    expect(colors.border).toBe("rgba(239, 68, 68, 0.32)")
  })

  it.each(LABEL_COLORS)(
    "should give readable text (contrast >= 4.5) when the color is %s",
    (hex) => {
      const { text } = getLabelColors(hex)
      expect(text).toMatch(/^#[0-9a-f]{6}$/)
      expect(contrastRatio(rgbOf(text), SURFACE)).toBeGreaterThanOrEqual(4.5)
    },
  )

  it("should keep the original color as text when it is already readable", () => {
    expect(getLabelColors("#ffffff").text).toBe("#ffffff")
  })

  it("should lighten a very dark color until it is readable", () => {
    const { text } = getLabelColors("#000000")
    expect(contrastRatio(rgbOf(text), SURFACE)).toBeGreaterThanOrEqual(4.5)
  })

  it.each([
    ["uppercase hex", "#EF4444"],
    ["short hex", "#fff"],
    ["too long hex", "#ef44441"],
    ["missing hash", "ef4444"],
    ["non hex digits", "#gggggg"],
    ["empty string", ""],
    ["whitespace", "  "],
  ])("should fall back to neutral grey when the input is %s", (_, input) => {
    expect(getLabelColors(input)).toEqual(getLabelColors(NEUTRAL_LABEL_COLOR))
  })

  it("should fall back to neutral grey when the input is not a string", () => {
    // @ts-expect-error runtime guard for untyped API data
    expect(getLabelColors(undefined)).toEqual(
      getLabelColors(NEUTRAL_LABEL_COLOR),
    )
  })
})
