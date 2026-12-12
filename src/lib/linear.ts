import "server-only"
import { LinearClient } from "@linear/sdk"
import { prisma } from "@/lib/db"
import { decrypt, encrypt } from "@/lib/encryption"
import { completeSyncRun, touchSyncRun } from "@/lib/task-sync/progress"
import type {
  Prisma,
  TaskStatus,
  TaskPriority,
} from "@/generated/prisma/client"
import type { TaskSyncProgress, TaskSyncResult } from "@/lib/task-sync/provider"

interface UserLinear {
  client: LinearClient
}

/** Resolve a Linear SDK client for the current user, or null if no token. */
export async function getLinearClient(
  userId: string,
): Promise<UserLinear | null> {
  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: {
      linearApiTokenEncrypted: true,
      linearApiTokenIv: true,
      linearApiTokenKeyVersion: true,
    },
  })

  if (!settings?.linearApiTokenEncrypted || !settings.linearApiTokenIv) {
    return null
  }
  const apiKey = decrypt(
    Buffer.from(settings.linearApiTokenEncrypted),
    Buffer.from(settings.linearApiTokenIv),
    settings.linearApiTokenKeyVersion ?? 1,
  )
  return { client: new LinearClient({ apiKey }) }
}

/** Persist (or rotate) the user's encrypted Linear API token. */
export async function setLinearToken(
  userId: string,
  token: string,
): Promise<void> {
  const { ciphertext, iv, keyVersion } = encrypt(token)
  const ct = new Uint8Array(ciphertext)
  const ivBytes = new Uint8Array(iv)
  await prisma.userSettings.upsert({
    where: { userId },
    update: {
      linearApiTokenEncrypted: ct,
      linearApiTokenIv: ivBytes,
      linearApiTokenKeyVersion: keyVersion,
    },
    create: {
      userId,
      linearApiTokenEncrypted: ct,
      linearApiTokenIv: ivBytes,
      linearApiTokenKeyVersion: keyVersion,
    },
  })
}

export async function clearLinearToken(userId: string): Promise<void> {
  await prisma.userSettings.update({
    where: { userId },
    data: {
      linearApiTokenEncrypted: null,
      linearApiTokenIv: null,
      linearApiTokenKeyVersion: null,
    },
  })
}

/**
 * Map a Linear issue state's `type` field to our normalized TaskStatus enum.
 * Linear types: backlog | unstarted | started | completed | canceled | triage.
 */
export function mapLinearStateType(
  type: string | null | undefined,
  hasInvoice: boolean,
): TaskStatus {
  switch (type) {
    case "started":
      return "IN_PROGRESS"
    case "completed":
      return hasInvoice ? "DONE" : "PENDING_INVOICE"
    case "canceled":
      return "CANCELED"
    case "backlog":
    case "unstarted":
    case "triage":
    default:
      return "BACKLOG"
  }
}

/**
 * Map Linear's numeric priority (0=none, 1=urgent, 2=high, 3=medium, 4=low)
 * to our enum.
 */
export function mapLinearPriority(p: number | null | undefined): TaskPriority {
  switch (p) {
    case 1:
      return "URGENT"
    case 2:
      return "HIGH"
    case 3:
      return "MEDIUM"
    case 4:
      return "LOW"
    case 0:
    default:
      return "NONE"
  }
}

/** Compute Project.key from Linear identifier prefix (e.g. "TRI-543" → "TRI"). */
export function keyFromIdentifier(identifier: string): string {
  const idx = identifier.indexOf("-")
  return idx > 0 ? identifier.slice(0, idx) : identifier
}

type SyncProgressReporter = (progress: TaskSyncProgress) => Promise<void>

function mappingLabel(client: {
  company: string | null
  firstName: string
  lastName: string
}): string {
  const name = client.company?.trim()
  return name && name.length > 0
    ? name
    : `${client.firstName} ${client.lastName}`.trim()
}

function projectStatus(
  state: string | undefined | null,
): "COMPLETED" | "PAUSED" | "ACTIVE" {
  if (state === "completed") return "COMPLETED"
  if (state === "paused") return "PAUSED"
  return "ACTIVE"
}

type IssueScopeFilter =
  | { project: { id: { eq: string } } }
  | { team: { id: { eq: string } } }

type IssueSyncFilter = IssueScopeFilter & { updatedAt?: { gt: string } }

interface IssuesQueryVariables extends Record<string, unknown> {
  filter: IssueSyncFilter
  first: number
  after?: string
}

interface RawIssueState {
  name: string | null
  type: string | null
}

interface RawIssueTeam {
  id: string
  key: string | null
}

interface RawIssueProject {
  id: string
  name: string
  description: string | null
  state: string | null
  createdAt: string | null
  startDate: string | null
  targetDate: string | null
}

interface RawIssueNode {
  id: string
  identifier: string
  url: string | null
  title: string
  description: string | null
  priority: number | null
  estimate: number | null
  completedAt: string | null
  dueDate: string | null
  createdAt: string | null
  updatedAt: string | null
  state: RawIssueState | null
  team: RawIssueTeam | null
  project: RawIssueProject | null
}

interface RawPageInfo {
  hasNextPage: boolean
  endCursor: string | null
}

interface IssuesQueryData {
  issues: { nodes: RawIssueNode[]; pageInfo?: RawPageInfo | null }
}

interface EnrichedIssue {
  issue: {
    id: string
    identifier: string
    url: string | null
    title: string
    description: string | null
    priority: number | null
    estimate: number | null
    completedAt: Date | null
    dueDate: Date | null
    createdAt: Date | null
    updatedAt: Date | null
  }
  project: {
    id: string
    name: string
    description: string | null
    state: string | null
    createdAt: Date | null
    startDate: Date | null
    targetDate: Date | null
  } | null
  team: { id: string; key: string | null } | null
  state: { name: string | null; type: string | null } | null
}

/** Issues requested per GraphQL page (Linear's maximum page size). */
export const ISSUES_PAGE_SIZE = 250

/**
 * Hard stop on the number of pages any single Linear listing may walk. Reaching
 * it yields a partial result plus one warning rather than an unbounded crawl.
 */
export const MAX_SYNC_PAGES = 20

/** Items requested per page when listing teams/projects for the link pickers. */
const LIST_PAGE_SIZE = 100

const ISSUES_SYNC_QUERY = `
  query SyncIssues($filter: IssueFilter, $first: Int, $after: String) {
    issues(filter: $filter, first: $first, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        identifier
        url
        title
        description
        priority
        estimate
        completedAt
        dueDate
        createdAt
        updatedAt
        state { name type }
        team { id key }
        project { id name description state createdAt startDate targetDate }
      }
    }
  }
`

function toDate(value: string | null | undefined): Date | null {
  return value ? new Date(value) : null
}

/**
 * Parse Linear's `TimelessDate` scalar (an ISO `YYYY-MM-DD` string) into a Date.
 *
 * @param value - Raw scalar value; the Linear SDK types it loosely, so anything
 *   that is not a non-empty string is treated as absent.
 * @returns UTC midnight of that day, or `null` when absent or unparseable.
 */
export function toTimelessDate(value: unknown): Date | null {
  if (typeof value !== "string" || value.length === 0) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/** Normalize a raw GraphQL issue node into the shape the write phase consumes. */
export function normalizeIssueNode(node: RawIssueNode): EnrichedIssue {
  return {
    issue: {
      id: node.id,
      identifier: node.identifier,
      url: node.url ?? null,
      title: node.title,
      description: node.description ?? null,
      priority: node.priority ?? null,
      estimate: node.estimate ?? null,
      completedAt: toDate(node.completedAt),
      dueDate: toTimelessDate(node.dueDate),
      createdAt: toDate(node.createdAt),
      updatedAt: toDate(node.updatedAt),
    },
    project: node.project
      ? {
          id: node.project.id,
          name: node.project.name,
          description: node.project.description ?? null,
          state: node.project.state ?? null,
          createdAt: toDate(node.project.createdAt),
          startDate: toTimelessDate(node.project.startDate),
          targetDate: toTimelessDate(node.project.targetDate),
        }
      : null,
    team: node.team ? { id: node.team.id, key: node.team.key ?? null } : null,
    state: node.state
      ? { name: node.state.name ?? null, type: node.state.type ?? null }
      : null,
  }
}

/**
 * Fetch every issue matching `filter`, with `project`, `team` and `state`
 * resolved inline (instead of one lazy relation fetch per issue, which was the
 * sync N+1). Walks the GraphQL cursor until `hasNextPage` is false, so a first
 * sync or a large delta is no longer silently truncated at one page. Because
 * the caller passes an incremental `updatedAt` bound, the common case still
 * costs a single request.
 *
 * Reaching `MAX_SYNC_PAGES` logs one warning and returns the pages gathered so
 * far — a partial sync is preferable to a throw that loses everything.
 *
 * @param client Linear SDK client whose raw GraphQL transport is used.
 * @param filter Scope filter (`project.id.eq` or `team.id.eq`).
 * @returns Normalized issues ready for the DB write phase.
 */
export async function fetchIssuesWithRelations(
  client: LinearClient,
  filter: IssueSyncFilter,
): Promise<EnrichedIssue[]> {
  const all: EnrichedIssue[] = []
  let after: string | undefined

  for (let page = 0; page < MAX_SYNC_PAGES; page++) {
    const variables: IssuesQueryVariables = after
      ? { filter, first: ISSUES_PAGE_SIZE, after }
      : { filter, first: ISSUES_PAGE_SIZE }
    const response = await client.client.rawRequest<
      IssuesQueryData,
      IssuesQueryVariables
    >(ISSUES_SYNC_QUERY, variables)
    const connection = response.data?.issues
    for (const node of connection?.nodes ?? []) {
      all.push(normalizeIssueNode(node))
    }
    const pageInfo = connection?.pageInfo
    if (!pageInfo?.hasNextPage || !pageInfo.endCursor) return all
    after = pageInfo.endCursor
  }

  console.warn(
    `[linear] issue sync stopped at the ${MAX_SYNC_PAGES}-page cap after ${all.length} issues; this run is partial and the next sync will resume from it`,
  )
  return all
}

interface PaginatedConnection<T> {
  nodes: T[]
  pageInfo: { hasNextPage: boolean }
  fetchNext(): Promise<PaginatedConnection<T>>
}

/**
 * Drain a Linear SDK connection by repeatedly calling `fetchNext`, which
 * appends to the connection's own `nodes` array.
 *
 * @param connection First page, already fetched.
 * @param label Human-readable listing name used in the cap warning.
 * @returns Every node gathered, truncated at `MAX_SYNC_PAGES` pages.
 */
export async function fetchAllPages<T>(
  connection: PaginatedConnection<T>,
  label: string,
): Promise<T[]> {
  let current = connection
  let pages = 1

  while (current.pageInfo.hasNextPage && pages < MAX_SYNC_PAGES) {
    current = await current.fetchNext()
    pages++
  }

  if (current.pageInfo.hasNextPage) {
    console.warn(
      `[linear] ${label} listing stopped at the ${MAX_SYNC_PAGES}-page cap after ${current.nodes.length} items; the list shown is partial`,
    )
  }

  return current.nodes
}

interface TaskWriteInput {
  userId: string
  clientId: string
  projectId: string
  linearIssueId: string
  linearIdentifier: string
  linearUrl: string | null
  linearStateName: string | null
  linearStateType: string | null
  title: string
  description: string | null
  status: TaskStatus
  priority: TaskPriority
  estimate: number | null
  completedAt: Date | null
  dueDate: Date | null
  linearCreatedAt: Date | null
  linearUpdatedAt: Date | null
}

const SYNC_TX_OPTIONS = { timeout: 30_000, maxWait: 10_000 } as const

/**
 * Index the already-mirrored Linear tasks of a sync batch by issue id.
 *
 * Only `source = LINEAR` rows reach this point, and they always carry an
 * issue id; rows without one are skipped so a non-Linear task can never be
 * matched, updated or have its invoice link read by the sync.
 *
 * @param rows - Existing task rows returned by the batch lookup.
 * @returns The invoice id per issue id and the set of known issue ids.
 */
export function indexMirroredTasks(
  rows: readonly { linearIssueId: string | null; invoiceId: string | null }[],
): {
  invoiceByIssueId: ReadonlyMap<string, string | null>
  existingIssueIds: ReadonlySet<string>
} {
  const entries = rows.flatMap((t) =>
    t.linearIssueId ? [[t.linearIssueId, t.invoiceId] as const] : [],
  )
  return {
    invoiceByIssueId: new Map(entries),
    existingIssueIds: new Set(entries.map(([issueId]) => issueId)),
  }
}

/**
 * Bulk-write task rows inside an existing transaction. New issues are inserted
 * with a single `createMany`; already-present issues are updated one row at a
 * time (Prisma has no heterogeneous multi-row update). `invoiceId` and
 * `linearCreatedAt` are never written on the update path, preserving the
 * historical upsert semantics.
 *
 * @param tx Active Prisma transaction client.
 * @param rows Fully-resolved task inputs (status already computed).
 * @param existingIssueIds `linearIssueId`s already present for the user.
 * @returns The number of rows written (created + updated).
 */
async function bulkUpsertTasks(
  tx: Prisma.TransactionClient,
  rows: readonly TaskWriteInput[],
  existingIssueIds: ReadonlySet<string>,
): Promise<number> {
  const toCreate = rows.filter((r) => !existingIssueIds.has(r.linearIssueId))
  const toUpdate = rows.filter((r) => existingIssueIds.has(r.linearIssueId))

  if (toCreate.length > 0) {
    await tx.task.createMany({
      data: toCreate.map((r) => ({
        userId: r.userId,
        clientId: r.clientId,
        projectId: r.projectId,
        linearIssueId: r.linearIssueId,
        linearIdentifier: r.linearIdentifier,
        linearUrl: r.linearUrl,
        linearStateName: r.linearStateName,
        linearStateType: r.linearStateType,
        title: r.title,
        description: r.description,
        status: r.status,
        priority: r.priority,
        estimate: r.estimate,
        completedAt: r.completedAt,
        dueDate: r.dueDate,
        linearCreatedAt: r.linearCreatedAt,
        linearUpdatedAt: r.linearUpdatedAt,
      })),
      skipDuplicates: true,
    })
  }

  const syncedAt = new Date()
  for (const r of toUpdate) {
    await tx.task.update({
      where: { linearIssueId: r.linearIssueId },
      data: {
        clientId: r.clientId,
        projectId: r.projectId,
        linearIdentifier: r.linearIdentifier,
        linearUrl: r.linearUrl,
        linearStateName: r.linearStateName,
        linearStateType: r.linearStateType,
        title: r.title,
        description: r.description,
        status: r.status,
        priority: r.priority,
        estimate: r.estimate,
        completedAt: r.completedAt,
        dueDate: r.dueDate,
        linearUpdatedAt: r.linearUpdatedAt,
        lastSyncedAt: syncedAt,
      } satisfies LinearTaskMirrorUpdate,
    })
  }

  return rows.length
}

/**
 * Columns on `Task` that the Linear sync owns and is allowed to overwrite.
 *
 * Linear is the source of truth for this subset only. Any column absent from
 * this list is app-owned and must survive every sync untouched.
 */
export const LINEAR_MIRRORED_TASK_FIELDS = [
  "clientId",
  "completedAt",
  "description",
  "dueDate",
  "estimate",
  "lastSyncedAt",
  "linearIdentifier",
  "linearStateName",
  "linearStateType",
  "linearUpdatedAt",
  "linearUrl",
  "priority",
  "projectId",
  "status",
  "title",
] as const

/**
 * Columns on `Task` that only the app writes, through the invoice lifecycle
 * and `PATCH /api/tasks/[id]` / `POST /api/tasks/billability`. The Linear sync
 * must never appear to touch them.
 */
export const APP_OWNED_TASK_FIELDS = [
  "actualDays",
  "billable",
  "invoiceId",
  "linearCreatedAt",
  "nonBillableAt",
  "nonBillableNote",
  "nonBillableReason",
] as const

/**
 * The only shape a Linear sync may pass as a `task.update` payload.
 *
 * Annotating each payload with `satisfies LinearTaskMirrorUpdate` turns an
 * accidental app-owned write into a compile error, because an object literal
 * checked against `satisfies` rejects excess properties.
 */
export type LinearTaskMirrorUpdate = Pick<
  Prisma.TaskUncheckedUpdateInput,
  (typeof LINEAR_MIRRORED_TASK_FIELDS)[number]
>

/**
 * Columns on `Project` that the Linear sync owns and is allowed to overwrite.
 *
 * Linear is the source of truth for this subset only. Any column absent from
 * this list is app-owned and must survive every sync untouched.
 */
export const LINEAR_MIRRORED_PROJECT_FIELDS = [
  "clientId",
  "description",
  "key",
  "lastSyncedAt",
  "linearCreatedAt",
  "linearTeamId",
  "name",
  "startDate",
  "status",
  "targetDate",
] as const

/**
 * Columns on `Project` that only the user writes, through
 * `PATCH /api/projects/[id]`. The Linear sync must never appear to touch them.
 */
export const APP_OWNED_PROJECT_FIELDS = [
  "repoUrl",
  "stagingUrl",
  "prodUrl",
  "runbook",
] as const

/**
 * The only shape a Linear sync may pass as a `project.upsert` `update` payload.
 *
 * Annotating each payload with `satisfies LinearProjectMirrorUpdate` turns an
 * accidental app-owned write into a compile error, because an object literal
 * checked against `satisfies` rejects excess properties.
 */
export type LinearProjectMirrorUpdate = Pick<
  Prisma.ProjectUncheckedUpdateInput,
  (typeof LINEAR_MIRRORED_PROJECT_FIELDS)[number]
>

/**
 * Pull all issues from the Linear scopes mapped to the user's clients and
 * upsert local Project/Task rows. This is the "Sync Linear" button's handler.
 *
 * The function is split into two phases to keep the database transaction
 * short and never wait on Linear API I/O while holding row locks:
 *
 *   PHASE 1 — pull (no DB): for every mapping, fetch every issue page with
 *     `project`, `team`, `state` resolved inline (one cursor walk per mapping,
 *     not 1 + 3N). When `linearLastSyncedAt` is set,
 *     an `updatedAt.gt` bound is added to the filter so only issues changed
 *     since the last run are pulled (incremental sync). Builds an in-memory
 *     list of `enriched` records.
 *
 *   PHASE 2 — write (single transaction): one batched findMany to learn
 *     which tasks already exist (so we can preserve invoiceId), then project
 *     upserts and a bulk task write (`createMany` for new issues, per-row
 *     updates for existing ones) inside `prisma.$transaction(...)` with a
 *     generous timeout so large pages never hit the 5s default and roll back.
 *     The userSettings.linearLastSyncedAt write is in the same tx so the sync
 *     timestamp can never drift from the data.
 *
 * If phase 1 throws (Linear API error), no DB write happens; if phase 2
 * throws, everything rolls back.
 *
 * Progress is emitted through `reportProgress` once per phase-1 mapping (the
 * only step slow enough to be worth watching). The provider-neutral
 * orchestrator owns persistence and completion of the run. No progress event
 * happens inside the phase-2 transaction, which stays short and free of extra
 * I/O.
 *
 * @param userId - Owner of the mappings to sync.
 * @param reportProgress - Provider-neutral callback for incremental progress.
 * @returns The number of projects and tasks upserted.
 */
export async function syncLinearTasks(
  userId: string,
  reportProgress: SyncProgressReporter,
): Promise<TaskSyncResult> {
  const userLinear = await getLinearClient(userId)
  if (!userLinear) {
    throw new Error("No Linear token configured for this user")
  }
  const { client } = userLinear

  const [mappings, settings] = await Promise.all([
    prisma.linearMapping.findMany({
      where: { client: { userId } },
      include: { client: true },
    }),
    prisma.userSettings.findUnique({
      where: { userId },
      select: { linearLastSyncedAt: true },
    }),
  ])
  const since = settings?.linearLastSyncedAt ?? null

  const enrichedByMapping: {
    mapping: (typeof mappings)[number]
    issues: EnrichedIssue[]
  }[] = []
  for (const [index, m] of mappings.entries()) {
    await reportProgress({
      doneMappings: index,
      currentLabel: mappingLabel(m.client),
    })
    if (!m.linearProjectId && !m.linearTeamId) {
      enrichedByMapping.push({ mapping: m, issues: [] })
      continue
    }
    const scope: IssueScopeFilter = m.linearProjectId
      ? { project: { id: { eq: m.linearProjectId } } }
      : { team: { id: { eq: m.linearTeamId! } } }
    const filter: IssueSyncFilter = since
      ? { ...scope, updatedAt: { gt: since.toISOString() } }
      : scope
    const enriched = await fetchIssuesWithRelations(client, filter)
    enrichedByMapping.push({ mapping: m, issues: enriched })
  }

  await reportProgress({
    doneMappings: mappings.length,
    currentLabel: null,
  })

  const allIssueIds = enrichedByMapping.flatMap((g) =>
    g.issues.map((e) => e.issue.id),
  )

  let projectsUpserted = 0
  let tasksUpserted = 0

  await prisma.$transaction(async (tx) => {
    const existingTasks =
      allIssueIds.length > 0
        ? await tx.task.findMany({
            where: {
              userId,
              source: "LINEAR",
              linearIssueId: { in: allIssueIds },
            },
            select: { linearIssueId: true, invoiceId: true },
          })
        : []
    const { invoiceByIssueId, existingIssueIds } =
      indexMirroredTasks(existingTasks)

    const localProjectIdByLinearId = new Map<string, string>()
    const taskRows: TaskWriteInput[] = []

    for (const group of enrichedByMapping) {
      const { mapping, issues } = group
      for (const { issue, project, team, state } of issues) {
        if (!project) continue

        let localProjectId = localProjectIdByLinearId.get(project.id)
        if (!localProjectId) {
          const localProject = await tx.project.upsert({
            where: { linearProjectId: project.id },
            create: {
              userId,
              clientId: mapping.clientId,
              linearProjectId: project.id,
              linearTeamId: team?.id ?? null,
              name: project.name,
              key: team?.key ?? keyFromIdentifier(issue.identifier),
              description: project.description ?? null,
              status: projectStatus(project.state),
              linearCreatedAt: project.createdAt ?? null,
              startDate: project.startDate ?? null,
              targetDate: project.targetDate ?? null,
            },
            update: {
              name: project.name,
              description: project.description ?? null,
              status: projectStatus(project.state),
              linearTeamId: team?.id ?? null,
              startDate: project.startDate ?? null,
              targetDate: project.targetDate ?? null,
              lastSyncedAt: new Date(),
            } satisfies LinearProjectMirrorUpdate,
          })
          localProjectId = localProject.id
          localProjectIdByLinearId.set(project.id, localProjectId)
          projectsUpserted++
        }

        taskRows.push({
          userId,
          clientId: mapping.clientId,
          projectId: localProjectId,
          linearIssueId: issue.id,
          linearIdentifier: issue.identifier,
          linearUrl: issue.url,
          linearStateName: state?.name ?? null,
          linearStateType: state?.type ?? null,
          title: issue.title,
          description: issue.description ?? null,
          status: mapLinearStateType(
            state?.type,
            Boolean(invoiceByIssueId.get(issue.id)),
          ),
          priority: mapLinearPriority(issue.priority),
          estimate: issue.estimate ?? null,
          completedAt: issue.completedAt ?? null,
          dueDate: issue.dueDate ?? null,
          linearCreatedAt: issue.createdAt ?? null,
          linearUpdatedAt: issue.updatedAt ?? null,
        })
      }
    }

    tasksUpserted = await bulkUpsertTasks(tx, taskRows, existingIssueIds)

    await tx.userSettings.upsert({
      where: { userId },
      update: { linearLastSyncedAt: new Date() },
      create: { userId, linearLastSyncedAt: new Date() },
    })
  }, SYNC_TX_OPTIONS)

  return { projects: projectsUpserted, tasks: tasksUpserted }
}

/**
 * Backwards-compatible Linear entry point.
 *
 * New orchestration should use `linearTaskProvider` through `runTaskSync`.
 */
export async function syncFromLinear(
  userId: string,
  runId?: string | null,
): Promise<TaskSyncResult> {
  const result = await syncLinearTasks(userId, (progress) =>
    touchSyncRun(runId, progress),
  )
  await completeSyncRun(runId, {
    projectsUpserted: result.projects,
    tasksUpserted: result.tasks,
  })
  return result
}

/**
 * Pull a single Linear project (and its issues) into the local DB. Used right
 * after the user links a project so the row is visible immediately, without
 * waiting for a full sync.
 */
export async function syncOneProject(opts: {
  userId: string
  clientId: string
  linearProjectId: string
}): Promise<void> {
  const userLinear = await getLinearClient(opts.userId)
  if (!userLinear) {
    throw new Error("No Linear token configured for this user")
  }
  const { client } = userLinear

  const linearProject = await client.project(opts.linearProjectId)
  if (!linearProject) throw new Error("Linear project not found")

  const projectStatusValue =
    linearProject.state === "completed"
      ? "COMPLETED"
      : linearProject.state === "paused"
        ? "PAUSED"
        : "ACTIVE"

  const enriched = await fetchIssuesWithRelations(client, {
    project: { id: { eq: linearProject.id } },
  })
  const issueIds = enriched.map((e) => e.issue.id)
  const firstTeam = enriched.find((e) => e.team)?.team

  await prisma.$transaction(async (tx) => {
    const localProject = await tx.project.upsert({
      where: { linearProjectId: linearProject.id },
      create: {
        userId: opts.userId,
        clientId: opts.clientId,
        linearProjectId: linearProject.id,
        name: linearProject.name,
        key: linearProject.name.slice(0, 4).toUpperCase(),
        description: linearProject.description ?? null,
        status: projectStatusValue,
        linearCreatedAt: linearProject.createdAt ?? null,
        startDate: toTimelessDate(linearProject.startDate),
        targetDate: toTimelessDate(linearProject.targetDate),
      },
      update: {
        clientId: opts.clientId,
        name: linearProject.name,
        description: linearProject.description ?? null,
        status: projectStatusValue,
        startDate: toTimelessDate(linearProject.startDate),
        targetDate: toTimelessDate(linearProject.targetDate),
        lastSyncedAt: new Date(),
      } satisfies LinearProjectMirrorUpdate,
    })

    if (firstTeam?.key) {
      await tx.project.update({
        where: { id: localProject.id },
        data: {
          key: firstTeam.key,
          linearTeamId: firstTeam.id,
        } satisfies LinearProjectMirrorUpdate,
      })
    }

    const existingTasks =
      issueIds.length > 0
        ? await tx.task.findMany({
            where: {
              userId: opts.userId,
              source: "LINEAR",
              linearIssueId: { in: issueIds },
            },
            select: { linearIssueId: true, invoiceId: true },
          })
        : []
    const { invoiceByIssueId, existingIssueIds } =
      indexMirroredTasks(existingTasks)

    const taskRows: TaskWriteInput[] = enriched.map(({ issue, state }) => ({
      userId: opts.userId,
      clientId: opts.clientId,
      projectId: localProject.id,
      linearIssueId: issue.id,
      linearIdentifier: issue.identifier,
      linearUrl: issue.url,
      linearStateName: state?.name ?? null,
      linearStateType: state?.type ?? null,
      title: issue.title,
      description: issue.description ?? null,
      status: mapLinearStateType(
        state?.type,
        Boolean(invoiceByIssueId.get(issue.id)),
      ),
      priority: mapLinearPriority(issue.priority),
      estimate: issue.estimate ?? null,
      completedAt: issue.completedAt ?? null,
      dueDate: issue.dueDate ?? null,
      linearCreatedAt: issue.createdAt ?? null,
      linearUpdatedAt: issue.updatedAt ?? null,
    }))

    await bulkUpsertTasks(tx, taskRows, existingIssueIds)

    await tx.userSettings.upsert({
      where: { userId: opts.userId },
      update: { linearLastSyncedAt: new Date() },
      create: { userId: opts.userId, linearLastSyncedAt: new Date() },
    })
  }, SYNC_TX_OPTIONS)
}

/** List Linear teams for the linking dropdown. */
export async function listLinearTeams(userId: string) {
  const ul = await getLinearClient(userId)
  if (!ul) return []
  const teams = await fetchAllPages(
    await ul.client.teams({ first: LIST_PAGE_SIZE }),
    "teams",
  )
  return teams.map((t) => ({ id: t.id, key: t.key, name: t.name }))
}

/** List Linear projects (optionally scoped to a team) for the linking dropdown. */
export async function listLinearProjects(userId: string, teamId?: string) {
  const ul = await getLinearClient(userId)
  if (!ul) return []
  if (teamId) {
    const team = await ul.client.team(teamId)
    if (!team) return []
    const teamProjects = await fetchAllPages(
      await team.projects({ first: LIST_PAGE_SIZE }),
      "team projects",
    )
    return teamProjects.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description ?? null,
    }))
  }
  const projects = await fetchAllPages(
    await ul.client.projects({ first: LIST_PAGE_SIZE }),
    "projects",
  )
  return projects.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description ?? null,
  }))
}
