import { beforeEach, describe, expect, it, vi } from "vitest"
import { Prisma } from "@/generated/prisma/client"

const { prismaMock, getAuthUser } = vi.hoisted(() => ({
  prismaMock: {
    label: { findMany: vi.fn(), create: vi.fn() },
  },
  getAuthUser: vi.fn(),
}))

vi.mock("@/lib/db", () => ({ prisma: prismaMock }))
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: vi.fn() } } }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getAuthUser: () => getAuthUser() }
})

import { GET, POST } from "./route"

const createdAt = new Date("2026-12-01T10:00:00.000Z")

function postRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/labels", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  })
}

describe("/api/labels", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.NEXT_PUBLIC_APP_URL
    getAuthUser.mockResolvedValue({ id: "user-1" })
  })

  describe("GET", () => {
    it("should return 401 when there is no session", async () => {
      getAuthUser.mockResolvedValue(null)
      expect((await GET()).status).toBe(401)
    })

    it("should return the labels sorted case-insensitively when authenticated", async () => {
      prismaMock.label.findMany.mockResolvedValue([
        {
          id: "b",
          name: "beta",
          color: "#000000",
          createdAt,
          _count: { tasks: 2 },
        },
        {
          id: "a",
          name: "Alpha",
          color: "#ffffff",
          createdAt,
          _count: { tasks: 0 },
        },
      ])

      const response = await GET()

      expect(response.status).toBe(200)
      const body = await response.json()
      expect(body.data.map((l: { name: string }) => l.name)).toEqual([
        "Alpha",
        "beta",
      ])
      expect(body.data[1].taskCount).toBe(2)
    })
  })

  describe("POST", () => {
    it("should return 401 when there is no session", async () => {
      getAuthUser.mockResolvedValue(null)
      const response = await POST(
        postRequest({ name: "Bug", color: "#ef4444" }),
      )
      expect(response.status).toBe(401)
    })

    it("should return 403 when the origin does not match", async () => {
      process.env.NEXT_PUBLIC_APP_URL = "https://app.example.test"
      const response = await POST(
        postRequest(
          { name: "Bug", color: "#ef4444" },
          { origin: "https://evil.example.test" },
        ),
      )
      expect(response.status).toBe(403)
    })

    it.each([
      ["an empty object", {}],
      ["a blank name", { name: "   ", color: "#ef4444" }],
      ["a name over 40 characters", { name: "x".repeat(41), color: "#ef4444" }],
      ["an invalid color", { name: "Bug", color: "red" }],
      ["an unknown field", { name: "Bug", color: "#ef4444", extra: 1 }],
    ])("should return 400 when the body has %s", async (_label, body) => {
      const response = await POST(postRequest(body))
      expect(response.status).toBe(400)
      expect(prismaMock.label.create).not.toHaveBeenCalled()
    })

    it("should return 400 when the body is not valid JSON", async () => {
      const response = await POST(postRequest("{nope"))
      expect(response.status).toBe(400)
    })

    it("should trim the name, lowercase the color and return 201", async () => {
      prismaMock.label.create.mockResolvedValue({
        id: "l1",
        name: "Bug",
        color: "#ef4444",
        createdAt,
        _count: { tasks: 0 },
      })

      const response = await POST(
        postRequest({ name: "  Bug  ", color: "#EF4444" }),
      )

      expect(response.status).toBe(201)
      expect(prismaMock.label.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { userId: "user-1", name: "Bug", color: "#ef4444" },
        }),
      )
      expect(await response.json()).toMatchObject({ id: "l1", taskCount: 0 })
    })

    it("should return 409 when the name already exists", async () => {
      prismaMock.label.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("dup", {
          code: "P2002",
          clientVersion: "test",
        }),
      )
      const response = await POST(
        postRequest({ name: "Bug", color: "#ef4444" }),
      )
      expect(response.status).toBe(409)
    })
  })
})
