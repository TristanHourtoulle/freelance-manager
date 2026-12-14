import { NextResponse } from "next/server"
import {
  apiBadRequest,
  apiConflict,
  apiNotFound,
  apiServerError,
  apiUnauthorized,
  getAuthUser,
  requireSameOrigin,
} from "@/lib/api"
import { labelUpdateBodySchema } from "@/lib/schemas/label"
import {
  deleteLabel,
  LabelNameConflictError,
  updateLabel,
} from "@/lib/data/labels"

interface Params {
  params: Promise<{ id: string }>
}

export async function PATCH(req: Request, { params }: Params) {
  const csrf = requireSameOrigin(req)
  if (csrf) return csrf
  const user = await getAuthUser()
  if (!user) return apiUnauthorized()
  const { id } = await params

  try {
    const data = labelUpdateBodySchema.parse(await req.json())
    const label = await updateLabel(user.id, id, data)
    if (!label) return apiNotFound()
    return NextResponse.json(label)
  } catch (error) {
    if (error instanceof LabelNameConflictError) {
      return apiConflict("A label with this name already exists")
    }
    if (error instanceof SyntaxError) return apiBadRequest("Invalid JSON body")
    return apiServerError(error)
  }
}

export async function DELETE(req: Request, { params }: Params) {
  const csrf = requireSameOrigin(req)
  if (csrf) return csrf
  const user = await getAuthUser()
  if (!user) return apiUnauthorized()
  const { id } = await params

  try {
    const deleted = await deleteLabel(user.id, id)
    if (!deleted) return apiNotFound()
    return new NextResponse(null, { status: 204 })
  } catch (error) {
    return apiServerError(error)
  }
}
