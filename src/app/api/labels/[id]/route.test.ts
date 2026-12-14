import { beforeEach, describe, expect, it, vi } from "vitest"
import { Prisma } from "@/generated/prisma/client"

const { prismaMock, getAuthUser } = vi.hoisted(() => ({
  prismaMock: {
    label: {
      updateMany: vi.fn(),
      findFirst: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
  getAuthUser: vi.fn(),
}))

vi.mock("@/lib/db", () => ({ prisma: prismaMock }))
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: vi.fn() } } }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getAuthUser: () => getAuthUser() }
})

import { DELETE, PATCH } from "./route"

const params = { params: Promise.resolve({ id: "label-1" }) }
const createdAt = new Date("2026-12-01T10:00:00.000Z")

function request(
  method: "PATCH" | "DELETE",
  body?: unknown,
  headers: Record<string, string> = {},
) {
  return new Request("http://localhost/api/labels/label-1", {
    method,
    headers: { "content-type": "application/json", ...headers },
    ...(body === undefined
      ? {}
      : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  })
}

describe("/api/labels/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.NEXT_PUBLIC_APP_URL
    getAuthUser.mockResolvedValue({ id: "user-1" })
  })

  describe("PATCH", () => {
    it("should return 401 when there is no session", async () => {
      getAuthUser.mockResolvedValue(null)
      expect(
        (await PATCH(request("PATCH", { name: "x" }), params)).status,
      ).toBe(401)
    })

    it("should return 403 when the origin does not match", async () => {
      process.env.NEXT_PUBLIC_APP_URL = "https://app.example.test"
      const response = await PATCH(
        request(
          "PATCH",
          { name: "x" },
          { origin: "https://evil.example.test" },
        ),
        params,
      )
      expect(response.status).toBe(403)
    })

    it.each([
      ["an empty object", {}],
      ["a blank name", { name: "  " }],
      ["an invalid color", { color: "#12345" }],
    ])("should return 400 when the body has %s", async (_label, body) => {
      const response = await PATCH(request("PATCH", body), params)
      expect(response.status).toBe(400)
      expect(prismaMock.label.updateMany).not.toHaveBeenCalled()
    })

    it("should return 400 when the body is not valid JSON", async () => {
      expect((await PATCH(request("PATCH", "{nope"), params)).status).toBe(400)
    })

    it("should return 404 when the label is unknown or foreign", async () => {
      prismaMock.label.updateMany.mockResolvedValue({ count: 0 })
      const response = await PATCH(request("PATCH", { name: "x" }), params)
      expect(response.status).toBe(404)
    })

    it("should return 409 when the new name is taken", async () => {
      prismaMock.label.updateMany.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("dup", {
          code: "P2002",
          clientVersion: "test",
        }),
      )
      const response = await PATCH(request("PATCH", { name: "Taken" }), params)
      expect(response.status).toBe(409)
    })

    it("should trim, lowercase and return the updated label when valid", async () => {
      prismaMock.label.updateMany.mockResolvedValue({ count: 1 })
      prismaMock.label.findFirst.mockResolvedValue({
        id: "label-1",
        name: "New",
        color: "#abcdef",
        createdAt,
        _count: { tasks: 4 },
      })

      const response = await PATCH(
        request("PATCH", { name: " New ", color: "#ABCDEF" }),
        params,
      )

      expect(response.status).toBe(200)
      expect(prismaMock.label.updateMany).toHaveBeenCalledWith({
        where: { id: "label-1", userId: "user-1" },
        data: { name: "New", color: "#abcdef" },
      })
      expect(await response.json()).toMatchObject({ taskCount: 4 })
    })
  })

  describe("DELETE", () => {
    it("should return 401 when there is no session", async () => {
      getAuthUser.mockResolvedValue(null)
      expect((await DELETE(request("DELETE"), params)).status).toBe(401)
    })

    it("should return 403 when the origin does not match", async () => {
      process.env.NEXT_PUBLIC_APP_URL = "https://app.example.test"
      const response = await DELETE(
        request("DELETE", undefined, { origin: "https://evil.example.test" }),
        params,
      )
      expect(response.status).toBe(403)
    })

    it("should return 404 when the label is unknown or foreign", async () => {
      prismaMock.label.deleteMany.mockResolvedValue({ count: 0 })
      expect((await DELETE(request("DELETE"), params)).status).toBe(404)
    })

    it("should return 204 without a body when deleted", async () => {
      prismaMock.label.deleteMany.mockResolvedValue({ count: 1 })
      const response = await DELETE(request("DELETE"), params)
      expect(response.status).toBe(204)
      expect(await response.text()).toBe("")
    })
  })
})
