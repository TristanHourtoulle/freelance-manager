import { NextResponse } from "next/server"
import {
  apiBadRequest,
  apiNotFound,
  apiServerError,
  apiUnauthorized,
  getAuthUser,
  requireSameOrigin,
} from "@/lib/api"
import { serializeTask } from "@/lib/data/task-dto"
import { LabelNotFoundError, setTaskLabels } from "@/lib/data/task-labels"
import { taskLabelsPutBodySchema } from "@/lib/schemas/task"

interface Params {
  params: Promise<{ id: string }>
}

/**
 * Replace the full label set of a task (`[]` removes every label).
 *
 * Works for every task source, Linear included: only the join table changes,
 * the task row is never written.
 *
 * @param req - The incoming request; must be same-origin, body `{ labelIds }`.
 * @param params - Route params carrying the task id.
 * @returns 200 with the serialized task, 400 on an invalid body, 401
 *   unauthenticated, 403 cross-origin, 404 for an unknown or foreign task or label.
 */
export async function PUT(req: Request, { params }: Params) {
  const csrf = requireSameOrigin(req)
  if (csrf) return csrf
  const user = await getAuthUser()
  if (!user) return apiUnauthorized()
  const { id } = await params

  try {
    const { labelIds } = taskLabelsPutBodySchema.parse(await req.json())
    const task = await setTaskLabels(user.id, id, labelIds)
    if (!task) return apiNotFound()
    return NextResponse.json(serializeTask(task))
  } catch (error) {
    if (error instanceof LabelNotFoundError) return apiNotFound()
    if (error instanceof SyntaxError) return apiBadRequest("Invalid JSON body")
    return apiServerError(error)
  }
}
