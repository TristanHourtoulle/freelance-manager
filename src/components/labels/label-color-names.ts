import { LABEL_COLORS } from "@/domain/labels/types"

/** French names of the palette colors, indexed like `LABEL_COLORS`. */
const NAMES = [
  "Rouge",
  "Orange",
  "Jaune",
  "Vert",
  "Turquoise",
  "Bleu",
  "Indigo",
  "Violet",
  "Rose",
  "Gris ardoise",
] as const

/**
 * Returns the French name of a palette color, for screen readers.
 *
 * @param hex - A lowercase `#rrggbb` color.
 * @returns The French color name, or the hex itself when it is not in the palette.
 */
export function getLabelColorName(hex: string): string {
  const index = LABEL_COLORS.findIndex((c) => c === hex)
  return NAMES[index] ?? hex
}
