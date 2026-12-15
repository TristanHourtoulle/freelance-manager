import { describe, expect, it } from "vitest"
import { TestAccountConfigError, readTestAccountInput } from "./test-account"

const valid = {
  REGIE_TEST_EMAIL: "thomas@test.local",
  REGIE_TEST_PASSWORD: "a-long-password",
}

describe("readTestAccountInput", () => {
  it("should return the credentials when both variables are valid", () => {
    expect(readTestAccountInput(valid)).toEqual({
      email: "thomas@test.local",
      password: "a-long-password",
    })
  })

  it("should name the missing variables when they are absent", () => {
    expect(() => readTestAccountInput({})).toThrow(
      "REGIE_TEST_EMAIL is required; REGIE_TEST_PASSWORD is required",
    )
  })

  it("should reject an invalid email", () => {
    expect(() =>
      readTestAccountInput({ ...valid, REGIE_TEST_EMAIL: "not-an-email" }),
    ).toThrow("REGIE_TEST_EMAIL must be a valid email address")
  })

  it("should reject a password shorter than 8 characters", () => {
    expect(() =>
      readTestAccountInput({ ...valid, REGIE_TEST_PASSWORD: "short" }),
    ).toThrow(TestAccountConfigError)
  })

  it("should refuse production without the explicit flag", () => {
    expect(() =>
      readTestAccountInput({ ...valid, NODE_ENV: "production" }),
    ).toThrow(/NODE_ENV=production/)
  })

  it("should allow production when the explicit flag is set", () => {
    expect(
      readTestAccountInput({
        ...valid,
        NODE_ENV: "production",
        ALLOW_TEST_ACCOUNT_IN_PRODUCTION: "1",
      }).email,
    ).toBe("thomas@test.local")
  })
})
