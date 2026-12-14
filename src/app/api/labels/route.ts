import { NextResponse } from "next/server"
import {
  apiBadRequest,
  apiConflict,
  apiServerError,
  apiUnauthorized,
  getAuthUser,
  requireSameOrigin,
} from "@/lib/api"
import { labelCreateBodySchema } from "@/lib/schemas/label"
import {
  createLabel,
  LabelNameConflictError,
  listLabels,
} from "@/lib/data/labels"

export async function GET() {
  const user = await getAuthUser()
  if (!user) return apiUnauthorized()

  try {
    return NextResponse.json({ data: await listLabels(user.id) })
  } catch (error) {
    return apiServerError(error)
  }
}

export async function POST(req: Request) {
  const csrf = requireSameOrigin(req)
  if (csrf) return csrf
  const user = await getAuthUser()
  if (!user) return apiUnauthorized()

  try {
    const data = labelCreateBodySchema.parse(await req.json())
    const label = await createLabel(user.id, data)
    return NextResponse.json(label, { status: 201 })
  } catch (error) {
    if (error instanceof LabelNameConflictError) {
      return apiConflict("A label with this name already exists")
    }
    if (error instanceof SyntaxError) return apiBadRequest("Invalid JSON body")
    return apiServerError(error)
  }
}
