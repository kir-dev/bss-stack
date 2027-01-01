import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import {
  reachableMediaFetch,
  redirectingMediaFetch,
  responseBody,
  setupAdminApiTest,
  jsonRequest,
  testConfig,
} from '../helpers/admin-api.ts'
import { handleAdminVideoRoutes } from '#/server/api/admin/video-routes.ts'
import {
  getAdminVideoDetail,
  getAdminVideoEditorOptions,
} from '#/server/admin/video-detail.ts'
import {
  getAdminVideoList,
  parseAdminVideoFilters,
} from '#/server/admin/video-list.ts'
import type {
  AdminVideoSortField,
  SortDirection,
} from '#/lib/admin-video-sort.ts'
import { auditLog, events, tags, videos } from '#/db/schema.ts'

const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL)

afterAll(async () => {
  const { dropAll } = await import('../helpers/admin-api.ts')
  if (hasTestDatabase) {
    await dropAll()
  }
})

function depsFor(ctx: Awaited<ReturnType<typeof setupAdminApiTest>>) {
  return { db: ctx.db, config: testConfig, fetchImpl: reachableMediaFetch() }
}

describe.skipIf(!hasTestDatabase)(
  'BSS-028: admin videó API jogosultságok',
  () => {
    it('névtelen kérés 401-et kap belépési URL-lel', async () => {
      const ctx = await setupAdminApiTest('bss_vidanon')
      const response = await handleAdminVideoRoutes(
        jsonRequest(null, '/api/admin/videos', { title: 'X' }),
        'create',
        undefined,
        depsFor(ctx),
      )
      const { status, payload } = await responseBody(response)
      expect(status).toBe(401)
      expect(payload['error']).toBe('auth_required')
      expect(String(payload['loginUrl'])).toContain(
        encodeURIComponent('/api/admin/videos'),
      )
    })

    it('schönherz felhasználó 403-at kap minden admin videóműveletre', async () => {
      const ctx = await setupAdminApiTest('bss vidsch'.replace(' ', ''))
      const created = await handleAdminVideoRoutes(
        jsonRequest(ctx.memberToken, '/api/admin/videos', { title: 'V' }),
        'create',
        undefined,
        depsFor(ctx),
      )
      const { payload } = await responseBody(created)
      const videoId = String(payload['id'])

      for (const action of ['update', 'publish', 'archive', 'trash']) {
        const response = await handleAdminVideoRoutes(
          jsonRequest(
            ctx.schonherzToken,
            `/api/admin/videos/${videoId}/${action}`,
            {
              version: 1,
            },
          ),
          action,
          videoId,
          depsFor(ctx),
        )
        expect(response.status).toBe(403)
      }
    })

    it('tag a lomtárból való visszaállítást nem hívhatja (vezetőségi jog)', async () => {
      const ctx = await setupAdminApiTest('bss vidrestore')
      const created = await handleAdminVideoRoutes(
        jsonRequest(ctx.memberToken, '/api/admin/videos', { title: 'Vissza' }),
        'create',
        undefined,
        depsFor(ctx),
      )
      const videoId = String((await responseBody(created)).payload['id'])

      // A tag lomtárba tehet...
      const trashed = await handleAdminVideoRoutes(
        jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/trash`, {
          version: 1,
        }),
        'trash',
        videoId,
        depsFor(ctx),
      )
      expect(trashed.status).toBe(200)

      // ...de visszaállítani nem.
      const restore = await handleAdminVideoRoutes(
        jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/restore`, {
          version: 2,
        }),
        'restore',
        videoId,
        depsFor(ctx),
      )
      const { status, payload } = await responseBody(restore)
      expect(status).toBe(403)
      expect(payload['error']).toBe('forbidden')

      // Vezetőség vissza tudja állítani archivált állapotba.
      const leaderRestore = await handleAdminVideoRoutes(
        jsonRequest(
          ctx.leadershipToken,
          `/api/admin/videos/${videoId}/restore`,
          {
            version: 2,
          },
        ),
        'restore',
        videoId,
        depsFor(ctx),
      )
      expect(leaderRestore.status).toBe(200)
      const row = await ctx.db
        .select()
        .from(videos)
        .where(eq(videos.id, videoId))
      expect(row.at(0)?.status).toBe('archived')
    })
  },
)

describe.skipIf(!hasTestDatabase)('BSS-028: piszkozat és publikálás', () => {
  it('piszkozat csak címmel és részleges médiabeállítással is menthető', async () => {
    const ctx = await setupAdminApiTest('bss viddraft')
    const response = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, '/api/admin/videos', {
        title: 'Hibás médiás piszkozat',
      }),
      'create',
      undefined,
      depsFor(ctx),
    )
    expect(response.status).toBe(200)
    const videoId = String((await responseBody(response)).payload['id'])

    const saved = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/update`, {
        version: 1,
        encodingGroup: '4a3_SD',
        baseFilename: 'draft-video',
      }),
      'update',
      videoId,
      depsFor(ctx),
    )
    expect(saved.status).toBe(200)
    const detail = await getAdminVideoDetail(ctx.db, videoId)
    expect(detail?.encodingGroup).toBe('4a3_SD')
    expect(detail?.baseFilename).toBe('draft-video')
    expect(detail?.status).toBe('draft')
  })

  it('piszkozat létrehozásakor a készülés dátuma is megadható', async () => {
    const ctx = await setupAdminApiTest('bss_vidrecorded')
    const create = async (body: Record<string, unknown>) =>
      responseBody(
        await handleAdminVideoRoutes(
          jsonRequest(ctx.memberToken, '/api/admin/videos', body),
          'create',
          undefined,
          depsFor(ctx),
        ),
      )
    const recordedAt = async (id: unknown) =>
      (await getAdminVideoDetail(ctx.db, String(id)))?.recordedAt

    const withDate = await create({
      title: 'Dátummal',
      recordedAt: '2026-11-20',
    })
    expect(withDate.status).toBe(200)
    expect(await recordedAt(withDate.payload['id'])).toBe('2026-11-20')

    const withoutDate = await create({ title: 'Dátum nélkül' })
    expect(withoutDate.status).toBe(200)
    expect(await recordedAt(withoutDate.payload['id'])).toBeNull()

    const invalid = await create({ title: 'Hibás', recordedAt: 'tegnap' })
    expect(invalid.status).toBe(400)
    expect(invalid.payload['error']).toBe('validation')
  })

  it('mediaSource és youtubeUrl mentése; ismeretlen forrás 400', async () => {
    const ctx = await setupAdminApiTest('bss vidyoutube')
    const created = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, '/api/admin/videos', {
        title: 'YouTube-os videó',
      }),
      'create',
      undefined,
      depsFor(ctx),
    )
    const videoId = String((await responseBody(created)).payload['id'])

    const saved = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/update`, {
        version: 1,
        mediaSource: 'youtube',
        youtubeUrl: 'https://www.youtube.com/watch?v=aBcDeFgHiJk',
      }),
      'update',
      videoId,
      depsFor(ctx),
    )
    expect(saved.status).toBe(200)
    expect(await getAdminVideoDetail(ctx.db, videoId)).toMatchObject({
      mediaSource: 'youtube',
      youtubeVideoId: 'aBcDeFgHiJk',
      encodingGroup: null,
      hasHq: false,
      hasLq: false,
    })

    const unknown = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/update`, {
        version: 2,
        mediaSource: 'vimeo',
      }),
      'update',
      videoId,
      depsFor(ctx),
    )
    expect(unknown.status).toBe(400)
  })

  it('publikálás kötelező mezőket és médiát ellenőriz; sikeres esetben publikált lesz', async () => {
    const ctx = await setupAdminApiTest('bss vidpublish')

    async function createVideo(): Promise<string> {
      const created = await handleAdminVideoRoutes(
        jsonRequest(ctx.leadershipToken, '/api/admin/videos', {
          title: 'Publikálható videó',
        }),
        'create',
        undefined,
        depsFor(ctx),
      )
      return String((await responseBody(created)).payload['id'])
    }

    // 1. hiányzó alapfájlnév → 400
    const missing = await createVideo()
    const missingResponse = await handleAdminVideoRoutes(
      jsonRequest(ctx.leadershipToken, `/api/admin/videos/${missing}/publish`, {
        version: 1,
      }),
      'publish',
      missing,
      depsFor(ctx),
    )
    const missingBody = await responseBody(missingResponse)
    expect(missingBody.status).toBe(400)
    const missingProblems = String(JSON.stringify(missingBody.payload))
    expect(missingProblems).toContain('Alapfájlnév')
    expect(missingProblems).not.toContain('Videóprofil')
    expect(missingProblems).not.toContain('minőség')

    // 2. átirányító média → 400 (mockolt fetch)
    const redirected = await createVideo()
    await handleAdminVideoRoutes(
      jsonRequest(
        ctx.leadershipToken,
        `/api/admin/videos/${redirected}/update`,
        {
          version: 1,
          encodingGroup: '16a9_HD',
          hasHq: true,
          hasLq: true,
          baseFilename: 'redirected-video',
        },
      ),
      'update',
      redirected,
      depsFor(ctx),
    )
    const badMedia = await handleAdminVideoRoutes(
      jsonRequest(
        ctx.leadershipToken,
        `/api/admin/videos/${redirected}/publish`,
        {
          version: 2,
        },
      ),
      'publish',
      redirected,
      { db: ctx.db, config: testConfig, fetchImpl: redirectingMediaFetch() },
    )
    expect(badMedia.status).toBe(400)

    // 3. elérhető média → 200 published
    const ok = await createVideo()
    await handleAdminVideoRoutes(
      jsonRequest(ctx.leadershipToken, `/api/admin/videos/${ok}/update`, {
        version: 1,
        encodingGroup: '16a9_HD',
        hasHq: true,
        hasLq: true,
        baseFilename: 'ok-video',
      }),
      'update',
      ok,
      depsFor(ctx),
    )
    const published = await handleAdminVideoRoutes(
      jsonRequest(ctx.leadershipToken, `/api/admin/videos/${ok}/publish`, {
        version: 2,
      }),
      'publish',
      ok,
      depsFor(ctx),
    )
    const publishBody = await responseBody(published)
    expect(publishBody.status).toBe(200)
    const row = await ctx.db.select().from(videos).where(eq(videos.id, ok))
    expect(row.at(0)?.status).toBe('published')
    expect(row.at(0)?.publishedAt).not.toBeNull()
  })

  it('elavult mentés 409-es konfliktust kap, nem írja felül a frissebb adatot', async () => {
    const ctx = await setupAdminApiTest('bss vidstale')
    const created = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, '/api/admin/videos', { title: 'Első cím' }),
      'create',
      undefined,
      depsFor(ctx),
    )
    const videoId = String((await responseBody(created)).payload['id'])

    const first = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/update`, {
        version: 1,
        description: 'Első módosítás',
      }),
      'update',
      videoId,
      depsFor(ctx),
    )
    expect(first.status).toBe(200)

    // Egy másik szerkesztő közben újraírta a rekordot:
    const second = await handleAdminVideoRoutes(
      jsonRequest(ctx.leadershipToken, `/api/admin/videos/${videoId}/update`, {
        version: 2,
        description: 'Második módosítás',
      }),
      'update',
      videoId,
      depsFor(ctx),
    )
    expect(second.status).toBe(200)

    // Az első kliens elavult verzióval próbál menteni → blokkolva.
    const stale = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/update`, {
        version: 1,
        title: 'Utolsó mentés nem nyer',
      }),
      'update',
      videoId,
      depsFor(ctx),
    )
    const { status, payload } = await responseBody(stale)
    expect(status).toBe(409)
    expect(payload['error']).toBe('conflict')

    const row = await ctx.db.select().from(videos).where(eq(videos.id, videoId))
    expect(row.at(0)?.description).toBe('Második módosítás')
  })
})

describe.skipIf(!hasTestDatabase)('BSS-028: kapcsolatok kezelése', () => {
  it('címkék: ismeretlen címke tiltott, meglévő rendelhető', async () => {
    const ctx = await setupAdminApiTest('bss vidtags')
    const created = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, '/api/admin/videos', { title: 'Címkézett' }),
      'create',
      undefined,
      depsFor(ctx),
    )
    const videoId = String((await responseBody(created)).payload['id'])

    const unknown = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/tags`, {
        version: 1,
        tagIds: ['00000000-0000-4000-8000-000000000001'],
      }),
      'tags',
      videoId,
      depsFor(ctx),
    )
    expect(unknown.status).toBe(400)

    const inserted = await ctx.db
      .insert(tags)
      .values({ name: 'Teszt címke', normalizedName: 'teszt címke' })
      .returning()
    const tagId = inserted.at(0)!.id

    const ok = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/tags`, {
        version: 1,
        tagIds: [tagId],
      }),
      'tags',
      videoId,
      depsFor(ctx),
    )
    expect(ok.status).toBe(200)
    const detail = await getAdminVideoDetail(ctx.db, videoId)
    expect(detail?.tagIds).toEqual([tagId])
  })

  it('kapcsolódó videók: önhivatkozás és nem publikált tiltva, publikált rendelve', async () => {
    const ctx = await setupAdminApiTest('bss vidrel')
    const created = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, '/api/admin/videos', { title: 'Fő videó' }),
      'create',
      undefined,
      depsFor(ctx),
    )
    const videoId = String((await responseBody(created)).payload['id'])

    const self = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/related`, {
        version: 1,
        relatedVideoIds: [videoId],
      }),
      'related',
      videoId,
      depsFor(ctx),
    )
    expect(self.status).toBe(400)

    const draftPeer = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, '/api/admin/videos', {
        title: 'Piszkozat társ',
      }),
      'create',
      undefined,
      depsFor(ctx),
    )
    const draftId = String((await responseBody(draftPeer)).payload['id'])
    const notPublished = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/related`, {
        version: 1,
        relatedVideoIds: [draftId],
      }),
      'related',
      videoId,
      depsFor(ctx),
    )
    expect(notPublished.status).toBe(400)

    // Publikált társ már rendelve.
    await ctx.db.insert(videos).values({
      slug: 'publikus-tars',
      title: 'Publikus társ',
      status: 'published',
      visibility: 'public',
      publishedAt: new Date('2026-01-01T10:00:00Z'),
    })
    const peerRows = await ctx.db
      .select()
      .from(videos)
      .where(eq(videos.slug, 'publikus-tars'))
    const peerId = peerRows.at(0)!.id

    const ok = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/related`, {
        version: 1,
        relatedVideoIds: [peerId],
      }),
      'related',
      videoId,
      depsFor(ctx),
    )
    expect(ok.status).toBe(200)
    const detail = await getAdminVideoDetail(ctx.db, videoId)
    expect(detail?.relatedVideoIds).toEqual([peerId])
  })

  it('esemény-hozzárendelés egynapos eseménynél kitölti az üres dátumot', async () => {
    const ctx = await setupAdminApiTest('bss videvent')
    const eventRows = await ctx.db
      .insert(events)
      .values({
        slug: 'egynapos-esemeny',
        title: 'Egynapos esemény',
        startDate: '2026-05-01',
        status: 'published',
      })
      .returning()
    const eventId = eventRows.at(0)!.id

    const created = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, '/api/admin/videos', {
        title: 'Dátumtalan',
      }),
      'create',
      undefined,
      depsFor(ctx),
    )
    const videoId = String((await responseBody(created)).payload['id'])

    const updated = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/update`, {
        version: 1,
        eventId,
      }),
      'update',
      videoId,
      depsFor(ctx),
    )
    expect(updated.status).toBe(200)
    const row = await ctx.db.select().from(videos).where(eq(videos.id, videoId))
    expect(row.at(0)?.recordedAt).toBe('2026-05-01')
  })
})

describe.skipIf(!hasTestDatabase)('BSS-028: admin lista szűrők', () => {
  it('parseAdminVideoFilters ismeretlen és lomtár értékeket eldob, az aktív státuszokat elfogadja', () => {
    expect(
      parseAdminVideoFilters({
        q: ' bstv ',
        status: 'hacker',
        visibility: 'public',
        event: 'nem-uuid',
        tag: '00000000-0000-4000-8000-000000000009',
      }),
    ).toEqual({
      q: 'bstv',
      visibility: 'public',
      tagId: '00000000-0000-4000-8000-000000000009',
    })

    expect(parseAdminVideoFilters({ status: 'trash' })).toEqual({})

    for (const status of ['draft', 'published', 'archived'] as const) {
      expect(parseAdminVideoFilters({ status })).toEqual({ status })
    }
  })

  it('a lista kizárja a lomtárat, és státusz, láthatóság, keresés és címke szerint szűr', async () => {
    const ctx = await setupAdminApiTest('bss vidlist')
    const seededTag = (
      await ctx.db
        .insert(tags)
        .values({ name: 'Lista címke', normalizedName: 'lista címke' })
        .returning()
    ).at(0)!
    const seedRows = await ctx.db
      .insert(videos)
      .values([
        {
          slug: 'lista-publikus',
          title: 'Publikusz keresés',
          status: 'published',
          visibility: 'public',
          publishedAt: new Date('2026-02-01T10:00:00Z'),
        },
        {
          slug: 'lista-draft',
          title: 'Piszkozati videó',
          status: 'draft',
          visibility: 'bss',
        },
        {
          slug: 'lista-archived',
          title: 'Archivált videó',
          status: 'archived',
          visibility: 'schonherz',
        },
        {
          slug: 'lista-trash',
          title: 'Lomtári keresés videó',
          status: 'trash',
          visibility: 'schonherz',
          trashedAt: new Date(),
        },
      ])
      .returning()

    const all = await getAdminVideoList(ctx.db, {
      page: 1,
      perPage: 25,
      filters: parseAdminVideoFilters({}),
    })
    expect(all.total).toBe(3)
    expect(all.items.map((item) => item.slug)).not.toContain('lista-trash')
    expect(all.items.map((item) => item.slug).sort()).toEqual([
      'lista-archived',
      'lista-draft',
      'lista-publikus',
    ])

    const parsedTrash = await getAdminVideoList(ctx.db, {
      page: 1,
      perPage: 25,
      filters: parseAdminVideoFilters({ status: 'trash' }),
    })
    expect(parsedTrash.total).toBe(3)
    expect(parsedTrash.items.some((item) => item.status === 'trash')).toBe(
      false,
    )
    expect(parsedTrash.items.map((item) => item.slug)).not.toContain(
      'lista-trash',
    )

    const rawTrash = await getAdminVideoList(ctx.db, {
      page: 1,
      perPage: 25,
      filters: { status: 'trash' },
    })
    expect(rawTrash.items.some((item) => item.status === 'trash')).toBe(false)
    expect(rawTrash.items.map((item) => item.slug)).not.toContain('lista-trash')

    const drafts = await getAdminVideoList(ctx.db, {
      page: 1,
      perPage: 25,
      filters: parseAdminVideoFilters({ status: 'draft' }),
    })
    expect(drafts.items.map((item) => item.slug)).toEqual(['lista-draft'])

    const archived = await getAdminVideoList(ctx.db, {
      page: 1,
      perPage: 25,
      filters: parseAdminVideoFilters({ status: 'archived' }),
    })
    expect(archived.items.map((item) => item.slug)).toEqual(['lista-archived'])

    const schonherzOnly = await getAdminVideoList(ctx.db, {
      page: 1,
      perPage: 25,
      filters: parseAdminVideoFilters({ visibility: 'schonherz' }),
    })
    expect(schonherzOnly.items.map((item) => item.slug)).toEqual([
      'lista-archived',
    ])

    const bySearch = await getAdminVideoList(ctx.db, {
      page: 1,
      perPage: 25,
      filters: parseAdminVideoFilters({ q: 'keresés' }),
    })
    expect(bySearch.items.map((item) => item.slug)).toEqual(['lista-publikus'])

    const byTrashOnlySearch = await getAdminVideoList(ctx.db, {
      page: 1,
      perPage: 25,
      filters: parseAdminVideoFilters({ q: 'Lomtári' }),
    })
    expect(byTrashOnlySearch.total).toBe(0)
    expect(byTrashOnlySearch.items).toEqual([])

    await ctx.db.execute(
      `insert into video_tags (video_id, tag_id) values ('${seedRows[0].id}', '${seededTag.id}')`,
    )
    const byTag = await getAdminVideoList(ctx.db, {
      page: 1,
      perPage: 25,
      filters: parseAdminVideoFilters({ tag: seededTag.id }),
    })
    expect(byTag.items.map((item) => item.slug)).toEqual(['lista-publikus'])
  })

  it('a lista alapértelmezetten módosítás ideje (updatedAt) szerint csökkenő sorrendben rendez', async () => {
    const ctx = await setupAdminApiTest('bss vidorder')
    await ctx.db.insert(videos).values([
      {
        slug: 'sorrend-regi',
        title: 'Régi feltöltés',
        status: 'published',
        visibility: 'public',
        publishedAt: new Date('2025-01-01T10:00:00Z'),
        updatedAt: new Date('2026-09-01T10:00:00Z'),
      },
      {
        slug: 'sorrend-uj',
        title: 'Új feltöltés',
        status: 'published',
        visibility: 'public',
        publishedAt: new Date('2026-03-01T10:00:00Z'),
        updatedAt: new Date('2026-03-01T10:00:00Z'),
      },
      {
        slug: 'sorrend-draft',
        title: 'Piszkozat',
        status: 'draft',
        visibility: 'bss',
        updatedAt: new Date('2025-06-01T10:00:00Z'),
      },
    ])

    const list = await getAdminVideoList(ctx.db, {
      page: 1,
      perPage: 25,
      filters: parseAdminVideoFilters({}),
    })
    expect(list.items.map((item) => item.slug)).toEqual([
      'sorrend-regi',
      'sorrend-uj',
      'sorrend-draft',
    ])
  })

  it('a részletmodul az összes mezőt és kapcsolatot betölti; ismeretlen id-re null', async () => {
    const ctx = await setupAdminApiTest('bss viddetail')
    const rows = await ctx.db
      .insert(videos)
      .values({
        slug: 'detail-video',
        title: 'Részletes videó',
        description: 'Leírás',
        status: 'published',
        visibility: 'bss',
        viewCount: 7,
        publishedAt: new Date('2026-03-01T10:00:00Z'),
      })
      .returning()
    const videoId = rows.at(0)!.id

    const detail = await getAdminVideoDetail(ctx.db, videoId)
    expect(detail).toMatchObject({
      slug: 'detail-video',
      title: 'Részletes videó',
      viewCount: 7,
      status: 'published',
      visibility: 'bss',
    })
    expect(
      await getAdminVideoDetail(ctx.db, '00000000-0000-4000-8000-000000000000'),
    ).toBeNull()
  })

  it('a részletmodul a piszkozat média-előnézeti URL-jeit is visszaadja szerver és YouTube forrásra', async () => {
    const ctx = await setupAdminApiTest('bss_vidpreview')
    const created = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, '/api/admin/videos', {
        title: 'Előnézeti piszkozat',
      }),
      'create',
      undefined,
      depsFor(ctx),
    )
    expect(created.status).toBe(200)
    const videoId = String((await responseBody(created)).payload['id'])

    const initial = await getAdminVideoDetail(ctx.db, videoId)
    expect(initial).not.toBeNull()
    expect(initial!.status).toBe('draft')
    expect(initial!.videoUrl).toBeNull()
    expect(initial!.hqUrl).toBeNull()
    expect(initial!.lqUrl).toBeNull()
    expect(initial!.thumbnailUrl).toBeNull()
    expect(initial!.keyframeUrl).toBeNull()
    expect(initial!.embedUrl).toBeNull()

    const serverUpdate = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/update`, {
        version: 1,
        mediaSource: 'server',
        encodingGroup: '16a9_HD',
        hasHq: true,
        hasLq: true,
        baseFilename: 'preview_draft',
      }),
      'update',
      videoId,
      depsFor(ctx),
    )
    expect(serverUpdate.status).toBe(200)

    const serverDetail = await getAdminVideoDetail(ctx.db, videoId)
    expect(serverDetail).not.toBeNull()
    expect(serverDetail!.status).toBe('draft')
    expect(serverDetail!.videoUrl).not.toBeNull()
    expect(serverDetail!.hqUrl).not.toBeNull()
    expect(serverDetail!.lqUrl).not.toBeNull()
    expect(serverDetail!.thumbnailUrl).not.toBeNull()
    expect(serverDetail!.keyframeUrl).not.toBeNull()
    expect(serverDetail!.embedUrl).toBeNull()

    const youtubeUpdate = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, `/api/admin/videos/${videoId}/update`, {
        version: 2,
        mediaSource: 'youtube',
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      }),
      'update',
      videoId,
      depsFor(ctx),
    )
    expect(youtubeUpdate.status).toBe(200)

    const youtubeDetail = await getAdminVideoDetail(ctx.db, videoId)
    expect(youtubeDetail).not.toBeNull()
    expect(youtubeDetail!.status).toBe('draft')
    expect(youtubeDetail!.embedUrl).toContain('dQw4w9WgXcQ')
    expect(youtubeDetail!.thumbnailUrl).not.toBeNull()
    expect(youtubeDetail!.keyframeUrl).not.toBeNull()
    expect(youtubeDetail!.videoUrl).toBeNull()
    expect(youtubeDetail!.hqUrl).toBeNull()
    expect(youtubeDetail!.lqUrl).toBeNull()
  })

  it('a szerkesztő a tagok felhasználónevét is megkapja', async () => {
    const ctx = await setupAdminApiTest('bss_videditoropts')
    const options = await getAdminVideoEditorOptions(ctx.db)
    expect(options.members).toContainEqual({
      sub: 'sub-admin-member',
      fullName: 'Admin Tag',
      username: 'adminmember',
    })
  })

  it('a kapcsolódó videók jelöltjei között a legrégebbi publikált videó is szerepel', async () => {
    const ctx = await setupAdminApiTest('bss_vidrelatedall')
    const count = 1001
    await ctx.db.insert(videos).values(
      Array.from({ length: count }, (_, index) => ({
        slug: `jelolt-${index}`,
        title: `Jelölt ${index}`,
        status: 'published' as const,
        publishedAt: new Date(Date.UTC(2026, 0, 1) - index * 86_400_000),
      })),
    )
    const options = await getAdminVideoEditorOptions(ctx.db)
    expect(options.candidateRelated).toHaveLength(count)
    expect(options.candidateRelated.at(-1)?.title).toBe(`Jelölt ${count - 1}`)
  })

  it('minden domain-művelet auditbejegyzést ír', async () => {
    const ctx = await setupAdminApiTest('bss vidaudit')
    const created = await handleAdminVideoRoutes(
      jsonRequest(ctx.memberToken, '/api/admin/videos', { title: 'Auditált' }),
      'create',
      undefined,
      depsFor(ctx),
    )
    const videoId = String((await responseBody(created)).payload['id'])
    const audits = await ctx.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, videoId))
    expect(audits.length).toBe(1)
    expect(audits.at(0)?.action).toBe('create')
  })
})

describe.skipIf(!hasTestDatabase)(
  'BSS-028: admin lista 8 oszlopos rendezés',
  () => {
    let ctx: Awaited<ReturnType<typeof setupAdminApiTest>>

    async function sortedSlugs(field: AdminVideoSortField, dir: SortDirection) {
      const list = await getAdminVideoList(ctx.db, {
        page: 1,
        perPage: 25,
        sort: { field, dir },
      })
      return list.items.map((item) => item.slug)
    }

    beforeAll(async () => {
      ctx = await setupAdminApiTest('bss_vidsort')

      const [eventAlpha, eventBeta] = await ctx.db
        .insert(events)
        .values([
          {
            slug: 'sort-event-alpha',
            title: 'Alpha',
            startDate: '2025-01-01',
            status: 'published',
          },
          {
            slug: 'sort-event-beta',
            title: 'Beta',
            startDate: '2025-02-01',
            status: 'published',
          },
        ])
        .returning()

      await ctx.db.insert(videos).values([
        {
          slug: 'sort-v1',
          title: 'Beta videó',
          status: 'published',
          visibility: 'bss',
          eventId: eventBeta.id,
          recordedAt: '2024-05-10',
          publishedAt: new Date('2026-04-01T10:00:00Z'),
          viewCount: 50,
          updatedAt: new Date('2025-01-15T10:00:00Z'),
        },
        {
          slug: 'sort-v2',
          title: 'alpha videó',
          status: 'archived',
          visibility: 'schonherz',
          eventId: null,
          recordedAt: '2025-11-20',
          publishedAt: new Date('2025-02-01T10:00:00Z'),
          viewCount: 200,
          updatedAt: new Date('2026-06-15T10:00:00Z'),
        },
        {
          slug: 'sort-v3',
          title: 'gamma videó',
          status: 'draft',
          visibility: 'public',
          eventId: eventAlpha.id,
          recordedAt: null,
          publishedAt: null,
          viewCount: 0,
          updatedAt: new Date('2026-01-15T10:00:00Z'),
        },
      ])
    })

    it('title: kis-/nagybetű-érzéketlen ábécé sorrend asc és desc irányban', async () => {
      expect(await sortedSlugs('title', 'asc')).toEqual([
        'sort-v2',
        'sort-v1',
        'sort-v3',
      ])
      expect(await sortedSlugs('title', 'desc')).toEqual([
        'sort-v3',
        'sort-v1',
        'sort-v2',
      ])
    })

    it('status: magyar címke sorrend (Archivált, Piszkozat, Publikált) asc és desc irányban', async () => {
      expect(await sortedSlugs('status', 'asc')).toEqual([
        'sort-v2',
        'sort-v3',
        'sort-v1',
      ])
      expect(await sortedSlugs('status', 'desc')).toEqual([
        'sort-v1',
        'sort-v3',
        'sort-v2',
      ])
    })

    it('visibility: magyar címke sorrend (BSS-tagok, Nyilvános, Schönherz) asc és desc irányban', async () => {
      expect(await sortedSlugs('visibility', 'asc')).toEqual([
        'sort-v1',
        'sort-v3',
        'sort-v2',
      ])
      expect(await sortedSlugs('visibility', 'desc')).toEqual([
        'sort-v2',
        'sort-v3',
        'sort-v1',
      ])
    })

    it('event: esemény címe szerint rendez, a null esemény mindkét irányban utolsó (NULLS LAST)', async () => {
      expect(await sortedSlugs('event', 'asc')).toEqual([
        'sort-v3',
        'sort-v1',
        'sort-v2',
      ])
      expect(await sortedSlugs('event', 'desc')).toEqual([
        'sort-v1',
        'sort-v3',
        'sort-v2',
      ])
    })

    it('recordedAt: felvétel dátuma szerint rendez, a null mindkét irányban utolsó (NULLS LAST)', async () => {
      expect(await sortedSlugs('recordedAt', 'asc')).toEqual([
        'sort-v1',
        'sort-v2',
        'sort-v3',
      ])
      expect(await sortedSlugs('recordedAt', 'desc')).toEqual([
        'sort-v2',
        'sort-v1',
        'sort-v3',
      ])
    })

    it('publishedAt: publikálás ideje szerint rendez, a null piszkozat mindkét irányban utolsó (NULLS LAST)', async () => {
      expect(await sortedSlugs('publishedAt', 'asc')).toEqual([
        'sort-v2',
        'sort-v1',
        'sort-v3',
      ])
      expect(await sortedSlugs('publishedAt', 'desc')).toEqual([
        'sort-v1',
        'sort-v2',
        'sort-v3',
      ])
    })

    it('views: megtekintésszám szerint numerikusan rendez asc és desc irányban', async () => {
      expect(await sortedSlugs('views', 'asc')).toEqual([
        'sort-v3',
        'sort-v1',
        'sort-v2',
      ])
      expect(await sortedSlugs('views', 'desc')).toEqual([
        'sort-v2',
        'sort-v1',
        'sort-v3',
      ])
    })

    it('updated: módosítás ideje (updatedAt) szerint rendez asc és desc irányban', async () => {
      expect(await sortedSlugs('updated', 'asc')).toEqual([
        'sort-v1',
        'sort-v3',
        'sort-v2',
      ])
      expect(await sortedSlugs('updated', 'desc')).toEqual([
        'sort-v2',
        'sort-v3',
        'sort-v1',
      ])
    })
  },
)

describe.skipIf(!hasTestDatabase)(
  'BSS-028: admin lista magyar ékezetes rendezés (hu-x-icu)',
  () => {
    let ctx: Awaited<ReturnType<typeof setupAdminApiTest>>

    const expectedAscTitles = [
      'Alma',
      'Árvíz',
      'Építés',
      'Est',
      'Ozora',
      'Ősz',
      'Zebra',
    ]

    beforeAll(async () => {
      ctx = await setupAdminApiTest('bss_vidhusort')

      const insertedEvents = await ctx.db
        .insert(events)
        .values([
          {
            slug: 'hu-evt-zebra',
            title: 'Zebra',
            startDate: '2025-01-01',
            status: 'published',
          },
          {
            slug: 'hu-evt-osz',
            title: 'Ősz',
            startDate: '2025-01-02',
            status: 'published',
          },
          {
            slug: 'hu-evt-alma',
            title: 'Alma',
            startDate: '2025-01-03',
            status: 'published',
          },
          {
            slug: 'hu-evt-epites',
            title: 'Építés',
            startDate: '2025-01-04',
            status: 'published',
          },
          {
            slug: 'hu-evt-ozora',
            title: 'Ozora',
            startDate: '2025-01-05',
            status: 'published',
          },
          {
            slug: 'hu-evt-arviz',
            title: 'Árvíz',
            startDate: '2025-01-06',
            status: 'published',
          },
          {
            slug: 'hu-evt-est',
            title: 'Est',
            startDate: '2025-01-07',
            status: 'published',
          },
        ])
        .returning()

      const eventByTitle = new Map(
        insertedEvents.map((event) => [event.title, event.id]),
      )

      const publishedAt = new Date('2026-01-01T10:00:00Z')

      await ctx.db.insert(videos).values([
        {
          slug: 'hu-v-zebra',
          title: 'Zebra',
          status: 'published',
          visibility: 'public',
          publishedAt,
          eventId: eventByTitle.get('Zebra') ?? null,
        },
        {
          slug: 'hu-v-arviz',
          title: 'Árvíz',
          status: 'published',
          visibility: 'public',
          publishedAt,
          eventId: eventByTitle.get('Árvíz') ?? null,
        },
        {
          slug: 'hu-v-est',
          title: 'Est',
          status: 'published',
          visibility: 'public',
          publishedAt,
          eventId: eventByTitle.get('Est') ?? null,
        },
        {
          slug: 'hu-v-osz',
          title: 'Ősz',
          status: 'published',
          visibility: 'public',
          publishedAt,
          eventId: eventByTitle.get('Ősz') ?? null,
        },
        {
          slug: 'hu-v-alma',
          title: 'Alma',
          status: 'published',
          visibility: 'public',
          publishedAt,
          eventId: eventByTitle.get('Alma') ?? null,
        },
        {
          slug: 'hu-v-epites',
          title: 'Építés',
          status: 'published',
          visibility: 'public',
          publishedAt,
          eventId: eventByTitle.get('Építés') ?? null,
        },
        {
          slug: 'hu-v-ozora',
          title: 'Ozora',
          status: 'published',
          visibility: 'public',
          publishedAt,
          eventId: eventByTitle.get('Ozora') ?? null,
        },
      ])
    })

    it('title: az ékezetes magyar címeket magyar ábécé szerint rendezi asc és desc irányban', async () => {
      const ascList = await getAdminVideoList(ctx.db, {
        page: 1,
        perPage: 25,
        sort: { field: 'title', dir: 'asc' },
      })
      expect(ascList.items.map((item) => item.title)).toEqual(expectedAscTitles)

      const descList = await getAdminVideoList(ctx.db, {
        page: 1,
        perPage: 25,
        sort: { field: 'title', dir: 'desc' },
      })
      expect(descList.items.map((item) => item.title)).toEqual(
        [...expectedAscTitles].reverse(),
      )
    })

    it('event: az ékezetes eseménycímeket magyar ábécé szerint rendezi, a null esemény utolsó marad', async () => {
      const [noEventVideo] = await ctx.db
        .insert(videos)
        .values({
          slug: 'hu-v-no-event',
          title: 'Zzzz esemény nélküli',
          status: 'published',
          visibility: 'public',
          publishedAt: new Date('2026-01-01T10:00:00Z'),
          eventId: null,
        })
        .returning()

      try {
        const ascList = await getAdminVideoList(ctx.db, {
          page: 1,
          perPage: 25,
          sort: { field: 'event', dir: 'asc' },
        })
        expect(ascList.items.map((item) => item.eventTitle)).toEqual([
          ...expectedAscTitles,
          null,
        ])

        const descList = await getAdminVideoList(ctx.db, {
          page: 1,
          perPage: 25,
          sort: { field: 'event', dir: 'desc' },
        })
        expect(descList.items.map((item) => item.eventTitle)).toEqual([
          ...[...expectedAscTitles].reverse(),
          null,
        ])
      } finally {
        await ctx.db.delete(videos).where(eq(videos.id, noEventVideo.id))
      }
    })
  },
)
