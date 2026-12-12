import "server-only"
import { revalidateTag } from "next/cache"
import { z } from "zod/v4"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js"
import { prisma } from "@/lib/db"
import { decimalToNumber } from "@/lib/api"
import { clientsTag } from "@/lib/data/clients"
import { projectsTag } from "@/lib/data/projects"
import { navTag } from "@/lib/data/nav"
import {
  deriveProjectKey,
  projectCreateSchema,
  projectStatusSchema,
} from "@/lib/schemas/project"
import { billingModeSchema } from "@/lib/schemas/client"
import {
  mcpNotFound,
  NAME_MAX_CHARS,
  runMcpTool,
  truncateText,
  writeAnnotations,
} from "@/lib/mcp/tools/common"
import { findOrCreateByExternalRef } from "@/lib/mcp/tools/idempotency"

const recordSourceSchema = z.enum(["LINEAR", "REGIE", "MANUAL"])

const createProjectOutput = z.object({
  id: z.string(),
  clientId: z.string(),
  name: z.string(),
  key: z.string(),
  status: projectStatusSchema,
  source: recordSourceSchema,
  externalRef: z.string().nullable(),
  repoUrl: z.string().nullable(),
  billingMode: billingModeSchema.nullable(),
  rate: z.number().nullable(),
  fixedPrice: z.number().nullable(),
  billable: z.boolean(),
  hoursPerDay: z.number().nullable(),
  created: z
    .boolean()
    .describe(
      "false when a project with this externalRef already existed: the call was a replay and nothing was written",
    ),
})

type CreateProjectArgs = z.output<typeof projectCreateSchema>

const PROJECT_WRITE_SELECT = {
  id: true,
  clientId: true,
  name: true,
  key: true,
  status: true,
  source: true,
  externalRef: true,
  repoUrl: true,
  billingMode: true,
  rate: true,
  fixedPrice: true,
  billable: true,
  hoursPerDay: true,
} as const

/**
 * Handler for the create_project tool: creates a project that is not
 * mirrored from Linear, idempotent by `externalRef`.
 *
 * The client must belong to the principal. A replay with an `externalRef`
 * that already exists returns the stored project with `created: false` and
 * writes nothing, whatever the other fields say.
 *
 * @param userId - The resolved MCP principal.
 * @param args - Validated project payload.
 * @returns The project and whether this call created it.
 */
export async function createProject(
  userId: string,
  args: CreateProjectArgs,
): Promise<CallToolResult> {
  return runMcpTool({ userId, tool: "create_project", args }, async () => {
    const client = await prisma.client.findFirst({
      where: { id: args.clientId, userId },
      select: { id: true },
    })
    if (!client) throw mcpNotFound("Client")

    const { row, created } = await findOrCreateByExternalRef(
      () =>
        prisma.project.findUnique({
          where: {
            userId_externalRef: { userId, externalRef: args.externalRef },
          },
          select: PROJECT_WRITE_SELECT,
        }),
      () =>
        prisma.project.create({
          data: {
            userId,
            clientId: client.id,
            name: args.name,
            key: args.key ?? deriveProjectKey(args.name),
            description: args.description ?? null,
            repoUrl: args.repoUrl,
            status: args.status,
            billingMode: args.billingMode ?? null,
            rate: args.rate ?? null,
            fixedPrice: args.fixedPrice ?? null,
            billable: args.billable,
            hoursPerDay: args.hoursPerDay ?? null,
            source: args.source,
            externalRef: args.externalRef,
          },
          select: PROJECT_WRITE_SELECT,
        }),
    )

    if (created) {
      revalidateTag(projectsTag(userId), "max")
      revalidateTag(clientsTag(userId), "max")
      revalidateTag(navTag(userId), "max")
    }

    return {
      id: row.id,
      clientId: row.clientId,
      name: truncateText(row.name, NAME_MAX_CHARS),
      key: row.key,
      status: row.status,
      source: row.source,
      externalRef: row.externalRef,
      repoUrl: row.repoUrl,
      billingMode: row.billingMode,
      rate: decimalToNumber(row.rate),
      fixedPrice: decimalToNumber(row.fixedPrice),
      billable: row.billable,
      hoursPerDay: decimalToNumber(row.hoursPerDay),
      created,
    }
  })
}

/**
 * Register the project write tools on the given MCP server for one principal.
 *
 * @param server - The per-request McpServer instance.
 * @param userId - The resolved MCP principal.
 */
export function registerProjectWriteTools(
  server: McpServer,
  userId: string,
): void {
  server.registerTool(
    "create_project",
    {
      description:
        "Create a project for a client that is NOT mirrored from Linear (source REGIE or MANUAL). " +
        "Idempotent by externalRef: calling again with the same externalRef returns the existing project with created=false and writes nothing. " +
        "billingMode, rate and fixedPrice override the client's terms for this project's work; leave them out to use the client's. A DAILY or HOURLY override requires its rate, a FIXED one its fixedPrice. " +
        "billable=false makes every task created in it non-billable by default. hoursPerDay is the length of a billed day for DAILY billing only (default 8); HOURLY always bills exactly the hours logged.",
      inputSchema: projectCreateSchema,
      outputSchema: createProjectOutput,
      annotations: writeAnnotations(true),
    },
    (args) => createProject(userId, args),
  )
}
