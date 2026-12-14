import { afterEach, describe, expect, it, vi } from "vitest"
import { api, ApiError } from "./api-client"

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("api client", () => {
  it("should resolve undefined when the response is a 204 without body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
    )

    await expect(api.delete("/api/labels/l1")).resolves.toBeUndefined()
  })

  it("should parse the JSON body when the response is 200", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ ok: true })),
    )

    await expect(api.get("/api/x")).resolves.toEqual({ ok: true })
  })

  it("should throw an ApiError carrying the status when the response fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(Response.json({ error: "Conflit" }, { status: 409 })),
    )

    await expect(api.post("/api/labels", { name: "a" })).rejects.toMatchObject({
      message: "Conflit",
      status: 409,
    })
    await expect(api.post("/api/labels", { name: "a" })).rejects.toBeInstanceOf(
      ApiError,
    )
  })
})
