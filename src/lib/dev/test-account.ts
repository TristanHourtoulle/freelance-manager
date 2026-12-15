import { z } from "zod"

/** better-auth's default minimum password length for email/password sign-in. */
const MIN_PASSWORD_LENGTH = 8

const testAccountEnvSchema = z.object({
  REGIE_TEST_EMAIL: z.email("REGIE_TEST_EMAIL must be a valid email address"),
  REGIE_TEST_PASSWORD: z
    .string()
    .min(
      MIN_PASSWORD_LENGTH,
      `REGIE_TEST_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters`,
    ),
})

export interface TestAccountInput {
  readonly email: string
  readonly password: string
}

export class TestAccountConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "TestAccountConfigError"
  }
}

/**
 * Reads the test account credentials from the environment.
 * Refuses to run against production unless ALLOW_TEST_ACCOUNT_IN_PRODUCTION=1.
 */
export function readTestAccountInput(
  env: Readonly<Record<string, string | undefined>>,
): TestAccountInput {
  if (
    env.NODE_ENV === "production" &&
    env.ALLOW_TEST_ACCOUNT_IN_PRODUCTION !== "1"
  ) {
    throw new TestAccountConfigError(
      "Refusing to create a test account with NODE_ENV=production. Set ALLOW_TEST_ACCOUNT_IN_PRODUCTION=1 to force it.",
    )
  }
  const parsed = testAccountEnvSchema.safeParse({
    REGIE_TEST_EMAIL: env.REGIE_TEST_EMAIL,
    REGIE_TEST_PASSWORD: env.REGIE_TEST_PASSWORD,
  })
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) =>
        issue.code === "invalid_type"
          ? `${String(issue.path[0])} is required`
          : issue.message,
      )
      .join("; ")
    throw new TestAccountConfigError(detail)
  }
  return {
    email: parsed.data.REGIE_TEST_EMAIL,
    password: parsed.data.REGIE_TEST_PASSWORD,
  }
}
