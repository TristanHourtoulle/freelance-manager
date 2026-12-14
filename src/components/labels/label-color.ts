const HEX_PATTERN = /^#[0-9a-f]{6}$/

/** Neutral grey used whenever a label color is not a lowercase `#rrggbb`. */
export const NEUTRAL_LABEL_COLOR = "#64748b"

/** Approximate dark surface labels sit on; contrast is computed against it. */
export const SURFACE_RGB: Rgb = [24, 28, 33]
const BACKGROUND_ALPHA = 0.16
const MIN_CONTRAST = 4.5

export type Rgb = readonly [number, number, number]

/** Derived colors for rendering a label chip. */
export interface LabelColors {
  /** Tinted translucent background. */
  background: string
  /** Text color readable on the tinted background. */
  text: string
  /** Soft border matching the color. */
  border: string
}

/**
 * Parses a `#rrggbb` string into its channels without validating it.
 *
 * @param hex - A `#rrggbb` color; other shapes yield `NaN` channels.
 * @returns The `[r, g, b]` tuple (0-255).
 */
export function parseHex(hex: string): Rgb {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`
}

function linearize(channel: number): number {
  const s = channel / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminance([r, g, b]: Rgb): number {
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

/**
 * Computes the WCAG contrast ratio between two colors.
 *
 * @param a - First color as an `[r, g, b]` tuple (0-255).
 * @param b - Second color as an `[r, g, b]` tuple (0-255).
 * @returns The contrast ratio, between 1 and 21.
 */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

function mix(from: Rgb, to: Rgb, t: number): Rgb {
  return [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t,
    from[2] + (to[2] - from[2]) * t,
  ]
}

/**
 * Derives the tinted background, border and a readable text color of a label
 * from its hex color; the text is lightened until it reaches a 4.5 contrast on
 * the dark surface.
 *
 * @param hex - Label color as lowercase `#rrggbb`; anything else falls back to a neutral grey.
 * @returns The `background`, `text` and `border` CSS colors.
 */
export function getLabelColors(hex: string): LabelColors {
  const safe = typeof hex === "string" && HEX_PATTERN.test(hex)
  const base = parseHex(safe ? hex : NEUTRAL_LABEL_COLOR)
  const [r, g, b] = base
  const tinted = mix(SURFACE_RGB, base, BACKGROUND_ALPHA)

  let text = base
  // Checked against both the bare surface and the tinted fill so the text stays
  // readable whichever of the two is lighter.
  const worstContrast = (c: Rgb) =>
    Math.min(contrastRatio(c, tinted), contrastRatio(c, SURFACE_RGB))
  for (let t = 0; t < 1 && worstContrast(text) < MIN_CONTRAST; ) {
    t = Math.min(1, t + 0.05)
    text = mix(base, [255, 255, 255], t)
  }

  return {
    background: `rgba(${r}, ${g}, ${b}, ${BACKGROUND_ALPHA})`,
    text: toHex(text),
    border: `rgba(${r}, ${g}, ${b}, 0.32)`,
  }
}
