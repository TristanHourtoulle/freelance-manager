import { describe, it, expect } from "vitest"
import {
  fmtEUR,
  fmtEURprecise,
  fmtDate,
  fmtDateShort,
  fmtRelative,
  initials,
  avatarColor,
  fmtSharePct,
  fmtRatio,
  fmtClientCount,
} from "@/lib/format"

describe("fmtClientCount", () => {
  it("should use the singular when the count is 0", () => {
    expect(fmtClientCount(0)).toBe("0 client")
  })

  it("should use the singular when the count is 1", () => {
    expect(fmtClientCount(1)).toBe("1 client")
  })

  it("should use the plural when the count is 2 or more", () => {
    expect(fmtClientCount(2)).toBe("2 clients")
    expect(fmtClientCount(120)).toBe("120 clients")
  })

  it("should fall back to 0 client when the count is NaN, infinite or negative", () => {
    expect(fmtClientCount(Number.NaN)).toBe("0 client")
    expect(fmtClientCount(Number.POSITIVE_INFINITY)).toBe("0 client")
    expect(fmtClientCount(-3)).toBe("0 client")
    expect(fmtClientCount(-0)).toBe("0 client")
  })

  it("should truncate a non-integer count", () => {
    expect(fmtClientCount(1.9)).toBe("1 client")
    expect(fmtClientCount(2.5)).toBe("2 clients")
  })
})

describe("fmtEUR", () => {
  it("formats integers with euro sign", () => {
    const r = fmtEUR(1500)
    expect(r).toContain("1")
    expect(r).toContain("500")
    expect(r).toMatch(/€/)
  })

  it("renders em-dash for null/undefined/NaN", () => {
    expect(fmtEUR(null)).toBe("—")
    expect(fmtEUR(undefined)).toBe("—")
    expect(fmtEUR(Number.NaN)).toBe("—")
  })
})

describe("fmtEURprecise", () => {
  it("always uses 2 decimal digits", () => {
    const r = fmtEURprecise(1500)
    expect(r).toMatch(/1\s?500,00/)
  })
})

describe("fmtDate", () => {
  it("formats ISO date in French long form", () => {
    const r = fmtDate("2026-04-30")
    expect(r).toMatch(/avr\.?/)
    expect(r).toContain("2026")
  })

  it("returns em-dash for falsy input", () => {
    expect(fmtDate("")).toBe("—")
    expect(fmtDate(null)).toBe("—")
  })
})

describe("fmtDateShort", () => {
  it("omits the year", () => {
    const r = fmtDateShort("2026-04-30")
    expect(r).not.toContain("2026")
    expect(r).toMatch(/avr\.?/)
  })
})

describe("fmtRelative", () => {
  it("returns 'aujourd'hui' for today", () => {
    expect(fmtRelative(new Date())).toBe("aujourd'hui")
  })

  it("returns 'hier' for yesterday", () => {
    const d = new Date()
    d.setDate(d.getDate() - 1)
    expect(fmtRelative(d)).toBe("hier")
  })

  it("returns 'il y a Nj' for recent past", () => {
    const d = new Date()
    d.setDate(d.getDate() - 4)
    expect(fmtRelative(d)).toBe("il y a 4j")
  })
})

describe("initials", () => {
  it("returns two uppercase initials", () => {
    expect(initials("Henri Mistral")).toBe("HM")
  })

  it("handles single-word strings", () => {
    expect(initials("Acme")).toBe("A")
  })

  it("collapses extra whitespace", () => {
    expect(initials("  Coralie   Ebring  ")).toBe("CE")
  })
})

describe("avatarColor", () => {
  it("is deterministic for the same seed", () => {
    expect(avatarColor("Henri")).toBe(avatarColor("Henri"))
  })

  it("returns a CSS linear-gradient", () => {
    expect(avatarColor("Henri")).toContain("linear-gradient")
  })
})

describe("fmtSharePct", () => {
  it("rounds a fraction to a glued percentage", () => {
    expect(fmtSharePct(0.423)).toBe("42%")
    expect(fmtSharePct(1)).toBe("100%")
    expect(fmtSharePct(0)).toBe("0%")
  })

  it("returns a dash for null and non-finite input", () => {
    expect(fmtSharePct(null)).toBe("—")
    expect(fmtSharePct(undefined)).toBe("—")
    expect(fmtSharePct(Number.NaN)).toBe("—")
    expect(fmtSharePct(Number.POSITIVE_INFINITY)).toBe("—")
  })
})

describe("fmtRatio", () => {
  it("uses a French decimal comma and a multiplication sign", () => {
    expect(fmtRatio(1.15)).toBe("1,15\u00d7")
    expect(fmtRatio(2)).toBe("2\u00d7")
  })

  it("returns a dash for null and non-finite input", () => {
    expect(fmtRatio(null)).toBe("—")
    expect(fmtRatio(Number.NaN)).toBe("—")
  })
})
