import type { Clock } from '#/lib/clock.ts'
import type { OobConfig } from '#/server/config/oob-schema.ts'
import type { Database } from '#/server/auth/session-store.ts'
import { getDefaultDb } from '#/server/auth/session-store.ts'
import { requireAdmin } from '#/server/auth/guards.ts'
import { updateMemberIntroduction } from '#/server/members/introduction.ts'
import { TextValidationError } from '#/server/shared/text.ts'
import { jsonResponse, readJsonBody, runAdminHandler } from './admin/http.ts'

export interface MemberRouteDeps {
  db?: Database
  config?: OobConfig
  clock?: Clock
}

function decodeSub(rawSub: string): string {
  try {
    const decoded = decodeURIComponent(rawSub)
    if (decoded.trim() === '') {
      throw new Error('empty sub')
    }
    return decoded
  } catch {
    throw jsonResponse(400, {
      error: 'bad_request',
      message: 'Érvénytelen tagazonosító.',
    })
  }
}

export async function handleMemberIntroductionRoute(
  request: Request,
  rawSub: string,
  deps: MemberRouteDeps = {},
): Promise<Response> {
  return runAdminHandler(request, deps, async (viewer) => {
    requireAdmin(viewer, new URL(request.url).pathname)
    const targetSub = decodeSub(rawSub)
    const body = await readJsonBody(request)
    const rawIntroduction = body['introduction']
    if (rawIntroduction !== null && typeof rawIntroduction !== 'string') {
      throw new TextValidationError([
        'Bemutatkozás: szöveg vagy null érték kell legyen.',
      ])
    }
    const db = deps.db ?? (await getDefaultDb())
    const result = await updateMemberIntroduction(db, {
      viewer,
      targetSub,
      introduction: rawIntroduction,
      clock: deps.clock,
    })
    return jsonResponse(200, { ok: true, introduction: result.introduction })
  })
}
