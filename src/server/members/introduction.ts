import { eq } from 'drizzle-orm'
import { memberCache } from '#/db/schema.ts'
import type { Clock } from '#/lib/clock.ts'
import { systemClock } from '#/lib/clock.ts'
import { MEMBER_INTRODUCTION_MAX_LENGTH } from '#/lib/member-profile.ts'
import { ForbiddenError } from '#/server/auth/guards.ts'
import { canEditMemberIntroduction } from '#/server/auth/policy.ts'
import type { Viewer } from '#/server/auth/viewer.ts'
import type { Executor } from '#/server/shared/db-executor.ts'
import { validatePlainText } from '#/server/shared/text.ts'
import { EntityNotFoundError, writeAudit } from '#/server/shared/write.ts'

export interface UpdateMemberIntroductionParams {
  viewer: Viewer
  targetSub: string
  introduction: string | null
  clock?: Clock
}

export interface UpdateMemberIntroductionResult {
  sub: string
  introduction: string | null
}

export async function updateMemberIntroduction(
  executor: Executor,
  params: UpdateMemberIntroductionParams,
): Promise<UpdateMemberIntroductionResult> {
  if (!canEditMemberIntroduction(params.viewer, params.targetSub)) {
    throw new ForbiddenError(
      'Nincs jogosultságod a bemutatkozás szerkesztéséhez.',
    )
  }

  const trimmed =
    params.introduction === null ? null : params.introduction.trim()
  const normalized = validatePlainText(
    'Bemutatkozás',
    trimmed,
    MEMBER_INTRODUCTION_MAX_LENGTH,
  )
  const now = (params.clock ?? systemClock).now()

  return executor.transaction(async (tx) => {
    const existingRows = await tx
      .select({
        sub: memberCache.sub,
        introduction: memberCache.introduction,
      })
      .from(memberCache)
      .where(eq(memberCache.sub, params.targetSub))
      .for('update')
      .limit(1)

    const existing = existingRows.at(0)
    if (existing === undefined) {
      throw new EntityNotFoundError('Tag', params.targetSub)
    }

    await tx
      .update(memberCache)
      .set({
        introduction: normalized,
        updatedAt: now,
      })
      .where(eq(memberCache.sub, params.targetSub))

    await writeAudit(tx, {
      actor: params.viewer.sub ?? '',
      entityType: 'member',
      entityId: params.targetSub,
      action: 'update_introduction',
      before: { introduction: existing.introduction },
      after: { introduction: normalized },
      occurredAt: now,
    })

    return {
      sub: params.targetSub,
      introduction: normalized,
    }
  })
}
