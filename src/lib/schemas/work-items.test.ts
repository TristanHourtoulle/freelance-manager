import { describe, expect, it } from "vitest"
import { deriveProjectKey, projectCreateSchema } from "@/lib/schemas/project"
import { taskCreateSchema } from "@/lib/schemas/task"
import { timeEntryCreateSchema } from "@/lib/schemas/time-entry"

describe("projectCreateSchema", () => {
  const base = {
    clientId: "c1",
    name: "Just Arrived",
    externalRef: "regie:p:1",
  }

  it("should apply defaults for status, billable and source", () => {
    const parsed = projectCreateSchema.parse(base)
    expect(parsed).toMatchObject({
      status: "ACTIVE",
      billable: true,
      source: "MANUAL",
      repoUrl: null,
    })
  })

  it("should upper-case a given key", () => {
    expect(projectCreateSchema.parse({ ...base, key: "ja-web" }).key).toBe(
      "JA-WEB",
    )
  })

  it("should reject a missing or malformed externalRef", () => {
    expect(
      projectCreateSchema.safeParse({ ...base, externalRef: "" }).success,
    ).toBe(false)
    expect(
      projectCreateSchema.safeParse({ ...base, externalRef: "has space" })
        .success,
    ).toBe(false)
  })

  it("should reject a negative rate and a zero hoursPerDay", () => {
    expect(projectCreateSchema.safeParse({ ...base, rate: -1 }).success).toBe(
      false,
    )
    expect(
      projectCreateSchema.safeParse({ ...base, hoursPerDay: 0 }).success,
    ).toBe(false)
  })

  it("should require a rate when overriding with DAILY or HOURLY", () => {
    expect(
      projectCreateSchema.safeParse({ ...base, billingMode: "HOURLY" }).success,
    ).toBe(false)
    expect(
      projectCreateSchema.safeParse({
        ...base,
        billingMode: "HOURLY",
        rate: 90,
      }).success,
    ).toBe(true)
  })

  it("should require a fixed price when overriding with FIXED", () => {
    expect(
      projectCreateSchema.safeParse({ ...base, billingMode: "FIXED" }).success,
    ).toBe(false)
    expect(
      projectCreateSchema.safeParse({
        ...base,
        billingMode: "FIXED",
        fixedPrice: 4000,
      }).success,
    ).toBe(true)
  })

  it("should reject a LINEAR source", () => {
    expect(
      projectCreateSchema.safeParse({ ...base, source: "LINEAR" }).success,
    ).toBe(false)
  })
})

describe("deriveProjectKey", () => {
  it("should take initials of a multi-word name", () => {
    expect(deriveProjectKey("Just Arrived")).toBe("JA")
  })

  it("should take the first letters of a single word, accents removed", () => {
    expect(deriveProjectKey("Régie")).toBe("REGI")
  })

  it("should fall back when the name has no letters or digits", () => {
    expect(deriveProjectKey("—")).toBe("PRJ")
  })
})

describe("taskCreateSchema", () => {
  const base = { projectId: "p1", title: "Login", externalRef: "regie:t:1" }

  it("should default to BACKLOG and leave billable unset to inherit the project", () => {
    const parsed = taskCreateSchema.parse(base)
    expect(parsed.status).toBe("BACKLOG")
    expect(parsed.billable).toBeUndefined()
  })

  it("should not accept a caller-chosen identifier", () => {
    const parsed = taskCreateSchema.parse({ ...base, identifier: "TRI-1" })
    expect(parsed).not.toHaveProperty("identifier")
  })

  it("should refuse DONE, which only the invoice lifecycle sets", () => {
    expect(
      taskCreateSchema.safeParse({ ...base, status: "DONE" }).success,
    ).toBe(false)
  })
})

describe("timeEntryCreateSchema", () => {
  const base = {
    hours: 2,
    note: "Work",
    date: "2026-12-12",
    externalRef: "regie:e:1",
  }

  it("should accept a task named by id or by externalRef", () => {
    expect(
      timeEntryCreateSchema.safeParse({ ...base, taskId: "t1" }).success,
    ).toBe(true)
    expect(
      timeEntryCreateSchema.safeParse({ ...base, taskExternalRef: "regie:t:1" })
        .success,
    ).toBe(true)
  })

  it("should require exactly one way to name the task", () => {
    expect(timeEntryCreateSchema.safeParse(base).success).toBe(false)
    expect(
      timeEntryCreateSchema.safeParse({
        ...base,
        taskId: "t1",
        taskExternalRef: "regie:t:1",
      }).success,
    ).toBe(false)
  })

  it("should reject zero or more than 24 hours and a malformed date", () => {
    expect(
      timeEntryCreateSchema.safeParse({ ...base, taskId: "t1", hours: 0 })
        .success,
    ).toBe(false)
    expect(
      timeEntryCreateSchema.safeParse({ ...base, taskId: "t1", hours: 25 })
        .success,
    ).toBe(false)
    expect(
      timeEntryCreateSchema.safeParse({
        ...base,
        taskId: "t1",
        date: "12/12/2026",
      }).success,
    ).toBe(false)
  })
})
