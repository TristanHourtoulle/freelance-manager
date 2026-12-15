// scripts/create-test-account.ts — give the seeded demo user an email/password
// login for automated browser tests. Sign-up is disabled in the app, so the
// account can only be created against the database. Safe to re-run.
//
// Usage: REGIE_TEST_EMAIL=… REGIE_TEST_PASSWORD=… pnpm run test-account

import { PrismaPg } from "@prisma/adapter-pg"
import { hashPassword } from "better-auth/crypto"
import { DEMO_USER_ID } from "../prisma/demo-user"
import { PrismaClient } from "../src/generated/prisma/client"
import { readTestAccountInput } from "../src/lib/dev/test-account"

const CREDENTIAL_PROVIDER = "credential"

async function main(): Promise<void> {
  const input = readTestAccountInput(process.env)
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  })
  try {
    const passwordHash = await hashPassword(input.password)
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: DEMO_USER_ID } })
      if (!user) {
        throw new Error(
          `Demo user "${DEMO_USER_ID}" not found. Run \`pnpm exec prisma db seed\` first.`,
        )
      }
      await tx.user.update({
        where: { id: DEMO_USER_ID },
        data: { email: input.email, emailVerified: true },
      })
      const existing = await tx.account.findFirst({
        where: { userId: DEMO_USER_ID, providerId: CREDENTIAL_PROVIDER },
      })
      if (existing) {
        await tx.account.update({
          where: { id: existing.id },
          data: { password: passwordHash },
        })
      } else {
        await tx.account.create({
          data: {
            userId: DEMO_USER_ID,
            accountId: DEMO_USER_ID,
            providerId: CREDENTIAL_PROVIDER,
            password: passwordHash,
          },
        })
      }
    })
    process.stdout.write(
      `Test account ready for the demo user (${input.email}).\n`,
    )
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  )
  process.exit(1)
})
