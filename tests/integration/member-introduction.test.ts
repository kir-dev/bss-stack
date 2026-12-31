import { afterAll, describe, expect, it } from 'vitest'
import { and, eq } from 'drizzle-orm'
import {
  dropAll,
  jsonRequest,
  responseBody,
  setupAdminApiTest,
  testConfig,
} from '../helpers/admin-api.ts'
import type { AdminTestContext } from '../helpers/admin-api.ts'
import { handleMemberIntroductionRoute } from '#/server/api/member-routes.ts'
import { auditLog, memberCache } from '#/db/schema.ts'

const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL)

afterAll(async () => {
  if (hasTestDatabase) {
    await dropAll()
  }
})

function depsFor(ctx: AdminTestContext) {
  return { db: ctx.db, config: testConfig }
}

async function getMemberIntroduction(
  ctx: AdminTestContext,
  sub: string,
): Promise<string | null | undefined> {
  const rows = await ctx.db
    .select({ introduction: memberCache.introduction })
    .from(memberCache)
    .where(eq(memberCache.sub, sub))
    .limit(1)
  return rows.at(0)?.introduction
}

describe.skipIf(!hasTestDatabase)(
  'Tag bemutatkozás API (POST /api/members/:sub/introduction)',
  () => {
    it('névtelen kérés 401-et kap belépési URL-lel', async () => {
      const ctx = await setupAdminApiTest('bss_intro_anon')
      const response = await handleMemberIntroductionRoute(
        jsonRequest(null, '/api/members/sub-admin-member/introduction', {
          introduction: 'Névtelen kísérlet',
        }),
        'sub-admin-member',
        depsFor(ctx),
      )
      const { status, payload } = await responseBody(response)
      expect(status).toBe(401)
      expect(payload['error']).toBe('auth_required')
      expect(typeof payload['loginUrl']).toBe('string')
      expect(String(payload['loginUrl'])).toContain('/api/auth/login')
    })

    it('schönherz felhasználó 403-at kap akkor is, ha egy tagot céloz', async () => {
      const ctx = await setupAdminApiTest('bss_intro_sch')
      const response = await handleMemberIntroductionRoute(
        jsonRequest(
          ctx.schonherzToken,
          '/api/members/sub-admin-member/introduction',
          { introduction: 'Schönherz próbálkozás' },
        ),
        'sub-admin-member',
        depsFor(ctx),
      )
      const { status, payload } = await responseBody(response)
      expect(status).toBe(403)
      expect(payload['error']).toBe('forbidden')
      expect(await getMemberIntroduction(ctx, 'sub-admin-member')).toBeNull()
    })

    it('tag nem szerkesztheti más tag bemutatkozását (403, DB változatlan)', async () => {
      const ctx = await setupAdminApiTest('bss_intro_other')
      await ctx.db
        .update(memberCache)
        .set({ introduction: 'Eredeti vezetőségi bio' })
        .where(eq(memberCache.sub, 'sub-admin-leader'))

      const response = await handleMemberIntroductionRoute(
        jsonRequest(
          ctx.memberToken,
          '/api/members/sub-admin-leader/introduction',
          { introduction: 'Illetéktelen módosítás' },
        ),
        'sub-admin-leader',
        depsFor(ctx),
      )
      const { status, payload } = await responseBody(response)
      expect(status).toBe(403)
      expect(payload['error']).toBe('forbidden')
      expect(await getMemberIntroduction(ctx, 'sub-admin-leader')).toBe(
        'Eredeti vezetőségi bio',
      )
    })

    it('tag szerkesztheti a saját bemutatkozását és auditbejegyzés készül', async () => {
      const ctx = await setupAdminApiTest('bss_intro_self')
      const response = await handleMemberIntroductionRoute(
        jsonRequest(
          ctx.memberToken,
          '/api/members/sub-admin-member/introduction',
          { introduction: 'Új saját bio' },
        ),
        'sub-admin-member',
        depsFor(ctx),
      )
      const { status, payload } = await responseBody(response)
      expect(status).toBe(200)
      expect(payload).toEqual({ ok: true, introduction: 'Új saját bio' })
      expect(await getMemberIntroduction(ctx, 'sub-admin-member')).toBe(
        'Új saját bio',
      )

      const audits = await ctx.db
        .select()
        .from(auditLog)
        .where(
          and(
            eq(auditLog.entityType, 'member'),
            eq(auditLog.entityId, 'sub-admin-member'),
          ),
        )
      expect(audits).toHaveLength(1)
      expect(audits.at(0)).toMatchObject({
        actor: 'sub-admin-member',
        entityType: 'member',
        entityId: 'sub-admin-member',
        action: 'update_introduction',
      })
    })

    it('vezetőség szerkesztheti más tag bemutatkozását és az auditban a vezetőségi actor szerepel', async () => {
      const ctx = await setupAdminApiTest('bss_intro_leader')
      const response = await handleMemberIntroductionRoute(
        jsonRequest(
          ctx.leadershipToken,
          '/api/members/sub-admin-member/introduction',
          { introduction: 'Vezetőség által szerkesztve' },
        ),
        'sub-admin-member',
        depsFor(ctx),
      )
      const { status, payload } = await responseBody(response)
      expect(status).toBe(200)
      expect(payload).toEqual({
        ok: true,
        introduction: 'Vezetőség által szerkesztve',
      })
      expect(await getMemberIntroduction(ctx, 'sub-admin-member')).toBe(
        'Vezetőség által szerkesztve',
      )

      const audits = await ctx.db
        .select()
        .from(auditLog)
        .where(
          and(
            eq(auditLog.entityType, 'member'),
            eq(auditLog.entityId, 'sub-admin-member'),
          ),
        )
      expect(audits).toHaveLength(1)
      expect(audits.at(0)).toMatchObject({
        actor: 'sub-admin-leader',
        entityType: 'member',
        entityId: 'sub-admin-member',
        action: 'update_introduction',
      })
    })

    it('a bemutatkozás törölhető csupa szóköz vagy null küldésével', async () => {
      const ctx = await setupAdminApiTest('bss_intro_clear')
      await ctx.db
        .update(memberCache)
        .set({ introduction: 'Meglévő bio' })
        .where(eq(memberCache.sub, 'sub-admin-member'))

      const whitespaceResponse = await handleMemberIntroductionRoute(
        jsonRequest(
          ctx.memberToken,
          '/api/members/sub-admin-member/introduction',
          { introduction: '   ' },
        ),
        'sub-admin-member',
        depsFor(ctx),
      )
      const whitespace = await responseBody(whitespaceResponse)
      expect(whitespace.status).toBe(200)
      expect(whitespace.payload).toEqual({ ok: true, introduction: null })
      expect(await getMemberIntroduction(ctx, 'sub-admin-member')).toBeNull()

      await ctx.db
        .update(memberCache)
        .set({ introduction: 'Második bio' })
        .where(eq(memberCache.sub, 'sub-admin-member'))

      const nullResponse = await handleMemberIntroductionRoute(
        jsonRequest(
          ctx.memberToken,
          '/api/members/sub-admin-member/introduction',
          { introduction: null },
        ),
        'sub-admin-member',
        depsFor(ctx),
      )
      const cleared = await responseBody(nullResponse)
      expect(cleared.status).toBe(200)
      expect(cleared.payload).toEqual({ ok: true, introduction: null })
      expect(await getMemberIntroduction(ctx, 'sub-admin-member')).toBeNull()
    })

    it('túl hosszú bemutatkozás 400 validation hibát ad', async () => {
      const ctx = await setupAdminApiTest('bss_intro_long')
      const response = await handleMemberIntroductionRoute(
        jsonRequest(
          ctx.memberToken,
          '/api/members/sub-admin-member/introduction',
          { introduction: 'a'.repeat(10_001) },
        ),
        'sub-admin-member',
        depsFor(ctx),
      )
      const { status, payload } = await responseBody(response)
      expect(status).toBe(400)
      expect(payload['error']).toBe('validation')
      expect(await getMemberIntroduction(ctx, 'sub-admin-member')).toBeNull()
    })

    it('ismeretlen tag sub esetén a vezetőség 404 not_found választ kap', async () => {
      const ctx = await setupAdminApiTest('bss_intro_404')
      const response = await handleMemberIntroductionRoute(
        jsonRequest(
          ctx.leadershipToken,
          '/api/members/nem-letezo-sub/introduction',
          { introduction: 'Nem létező tag' },
        ),
        'nem-letezo-sub',
        depsFor(ctx),
      )
      const { status, payload } = await responseBody(response)
      expect(status).toBe(404)
      expect(payload['error']).toBe('not_found')
    })
  },
)
