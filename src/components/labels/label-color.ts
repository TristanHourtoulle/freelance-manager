/** Neutral grey used whenever a label color is not a valid `#rrggbb` hex. */
export const FALLBACK_LABEL_COLOR = "#64748b"

/** Approximation of the app's dark surface (`--bg-1`) that chips sit on. */
const SURFACE_HEX = "#1c2024"
const BACKGROUND_ALPHA = 0.16
const BORDER_ALPHA = 0.32
const MIN_CONTRAST = 4.5
const HEX_PATTERN = /^#[0-9a-f]{6}$/

type Rgb = readonly [number, number, number]

/** Derived chip colors; `surface` is the opaque blend the text is checked against. */
export interface LabelColors {
  background: string
  border: string
  text: string
  surface: string
}

function toRgb(hex: string): Rgb {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b]
    .map((c) => Math.round(c).toString(16).padStart(2, "0"))
    .join("")}`
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  return [
    from[0] + (to[0] - from[0]) * amount,
    from[1] + (to[1] - from[1]) * amount,
    from[2] + (to[2] - from[2]) * amount,
  ]
}

function linearize(channel: number): number {
  const s = channel / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminance([r, g, b]: Rgb): number {
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

/**
 * Normalizes a label color to lowercase `#rrggbb`.
 *
 * @param value - Raw color value, possibly invalid or not a string.
 * @returns The lowercase hex, or the neutral grey when the value is invalid.
 */
export function normalizeLabelHex(value: unknown): string {
  if (typeof value !== "string") return FALLBACK_LABEL_COLOR
  const hex = value.trim().toLowerCase()
  return HEX_PATTERN.test(hex) ? hex : FALLBACK_LABEL_COLOR
}

/**
 * Computes the WCAG contrast ratio between two hex colors.
 *
 * @param a - First color as `#rrggbb`.
 * @param b - Second color as `#rrggbb`.
 * @returns A ratio between 1 (identical) and 21 (black on white).
 */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(toRgb(a))
  const lb = luminance(toRgb(b))
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * Derives the tinted background, border and readable text colors of a label.
 *
 * The text starts at the label color and is lightened until it reaches a 4.5
 * contrast ratio against the tinted background on the dark app surface.
 *
 * @param hex - Label color; invalid values fall back to the neutral grey.
 * @returns CSS colors for the chip plus the opaque `surface` used for contrast.
 */
export function deriveLabelColors(hex: string): LabelColors {
  const base = normalizeLabelHex(hex)
  const [r, g, b] = toRgb(base)
  const surface = toHex(mix(toRgb(SURFACE_HEX), [r, g, b], BACKGROUND_ALPHA))
  let text = base
  for (let step = 1; contrastRatio(text, surface) < MIN_CONTRAST; step += 1) {
    text = toHex(mix([r, g, b], [255, 255, 255], Math.min(step * 0.05, 1)))
    if (step >= 20) break
  }
  return {
    background: `rgba(${r}, ${g}, ${b}, ${BACKGROUND_ALPHA})`,
    border: `rgba(${r}, ${g}, ${b}, ${BORDER_ALPHA})`,
    text,
    surface,
  }
}
