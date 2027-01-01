import { afterAll, describe, expect, it } from 'vitest'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import {
  getVideoFilterOptions,
  getVideoListPage,
  parseVideoListSearch,
} from '#/server/pages/video-list.ts'
import { anonymousViewer } from '#/server/auth/viewer.ts'
import type { Viewer } from '#/server/auth/viewer.ts'
import { events, tags, videoTags, videos } from '#/db/schema.ts'
import { createMigratedTestDatabase } from '../helpers/test-db.ts'

const databases: Array<{ drop: () => Promise<void> }> = []
const poolCleanups: Array<() => Promise<void>> = []

afterAll(async () => {
  while (poolCleanups.length > 0) {
    await poolCleanups.pop()!()
  }
  while (databases.length > 0) {
    await databases.pop()!.drop()
  }
})

const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL)
const anonymous = anonymousViewer()
const schonherzViewer: Viewer = {
  level: 'schonherz',
  sub: null,
  username: null,
}
const memberViewer: Viewer = {
  level: 'member',
  sub: 'member-sub-1',
  username: 'member1',
}

async function setupDb(): Promise<NodePgDatabase<Record<string, never>>> {
  const migrated = await createMigratedTestDatabase('bss_videolist')
  databases.push(migrated.database)
  poolCleanups.push(() => migrated.pool.end())
  return migrated.db
}

let sequence = 0

async function seedVideo(
  db: NodePgDatabase<Record<string, never>>,
  overrides: Partial<typeof videos.$inferInsert>,
): Promise<typeof videos.$inferSelect> {
  sequence += 1
  const rows = await db
    .insert(videos)
    .values({
      slug: `video-${sequence}`,
      title: `Videó ${sequence}`,
      status: 'published',
      visibility: 'public',
      publishedAt: new Date(
        `2026-01-${String((sequence % 28) + 1).padStart(2, '0')}T10:00:00Z`,
      ),
      ...overrides,
    })
    .returning()
  const row = rows.at(0)
  if (row === undefined) throw new Error('seed failed')
  return row
}

describe.skipIf(!hasTestDatabase)('BSS-020: videólista URL-értelmezés', () => {
  it('alapértékek: published rendezés, 50-es oldalméret, 1. oldal', () => {
    expect(parseVideoListSearch({})).toMatchObject({
      sort: 'published',
      perPage: 50,
      page: 1,
      q: '',
      tagNames: [],
    })
  })

  it('ismeretlen rendezés és oldalméret az alapértelmezésre esik vissza', () => {
    const parsed = parseVideoListSearch({
      sort: 'hacker',
      perPage: '9999',
      page: '-3',
    })
    expect(parsed.sort).toBe('published')
    expect(parsed.perPage).toBe(50)
    expect(parsed.page).toBe(1)
  })

  it('érvényes értékeket átenged; dátum csak ISO formában', () => {
    const parsed = parseVideoListSearch({
      sort: 'chronological',
      perPage: '10',
      page: '3',
      q: '  bstv  ',
      tags: ['a', ' b '],
      from: '2026-01-02',
      to: 'not-a-date',
    })
    expect(parsed).toMatchObject({
      sort: 'chronological',
      perPage: 10,
      page: 3,
      q: 'bstv',
      tagNames: ['a', 'b'],
      recordedFrom: '2026-01-02',
      recordedTo: '',
    })
  })

  it('láthatósági szűrő: csak érvényes értékeket enged át, ismeretlent figyelmen kívül hagy', () => {
    expect(parseVideoListSearch({}).visibility).toBeUndefined()
    expect(parseVideoListSearch({ visibility: 'public' }).visibility).toBe(
      'public',
    )
    expect(parseVideoListSearch({ visibility: 'schonherz' }).visibility).toBe(
      'schonherz',
    )
    expect(parseVideoListSearch({ visibility: 'bss' }).visibility).toBe('bss')
    expect(
      parseVideoListSearch({ visibility: 'hacker' }).visibility,
    ).toBeUndefined()
  })
})

describe.skipIf(!hasTestDatabase)('BSS-020: videólista lekérdezés', () => {
  it('lapozás duplikáció és kihagyás nélkül', async () => {
    const db = await setupDb()
    for (let index = 0; index < 12; index += 1) {
      await seedVideo(db, {})
    }
    const query = parseVideoListSearch({ perPage: '10' })
    const first = await getVideoListPage(db, anonymous, { ...query, page: 1 })
    const second = await getVideoListPage(db, anonymous, { ...query, page: 2 })
    expect(first.total).toBe(12)
    expect(first.items).toHaveLength(10)
    expect(second.items).toHaveLength(2)
    expect(first.totalPages).toBe(2)
    const ids = [
      ...first.items.map((item) => item.id),
      ...second.items.map((item) => item.id),
    ]
    expect(new Set(ids).size).toBe(12)
  })

  it('névtelen néző nem lát korlátozott videót, schönherzes a schönherzeset sem', async () => {
    const db = await setupDb()
    await seedVideo(db, {})
    await seedVideo(db, { visibility: 'schonherz' })
    await seedVideo(db, { visibility: 'bss' })

    const anonymousResult = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({ perPage: '100' }),
    )
    expect(anonymousResult.total).toBe(1)

    const schonherzResult = await getVideoListPage(
      db,
      schonherzViewer,
      parseVideoListSearch({ perPage: '100' }),
    )
    expect(schonherzResult.total).toBe(2)
  })

  it('ismeretlen esemény slugra üres lista', async () => {
    const db = await setupDb()
    await seedVideo(db, {})
    const result = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({ event: 'nincs-ilyen' }),
    )
    expect(result).toMatchObject({ items: [], total: 0 })
  })

  it('címkék ÉS kapcsolattal szűrnek', async () => {
    const db = await setupDb()
    const tagRows = await db
      .insert(tags)
      .values([
        { name: 'BSTV', normalizedName: 'bstv' },
        { name: 'Interjú', normalizedName: 'interju' },
      ])
      .returning()
    const bstv = tagRows.at(0)
    const interju = tagRows.at(1)
    if (bstv === undefined || interju === undefined)
      throw new Error('seed failed')
    const both = await seedVideo(db, {})
    const onlyOne = await seedVideo(db, {})
    const { videoTags } = await import('#/db/schema.ts')
    await db.insert(videoTags).values([
      { videoId: both.id, tagId: bstv.id },
      { videoId: both.id, tagId: interju.id },
      { videoId: onlyOne.id, tagId: bstv.id },
    ])
    const result = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({ tags: ['bstv', 'interjú'] }),
    )
    expect(result.total).toBe(1)
    expect(result.items.at(0)?.id).toBe(both.id)
  })

  it('szűrőlisták: publikált események', async () => {
    const db = await setupDb()
    await db.insert(events).values({
      slug: 'esemeny-a',
      title: 'Esemény A',
      startDate: '2026-05-01',
      status: 'published',
    })

    const options = await getVideoFilterOptions(db)
    expect(options.events).toEqual([{ slug: 'esemeny-a', title: 'Esemény A' }])
  })

  it('előre definiált kategóriacímkék (Előadás, BSTV adás) elkülönítése', async () => {
    const db = await setupDb()
    const tagRows = await db
      .insert(tags)
      .values([
        { name: 'Előadás', normalizedName: 'eloadas' },
        { name: 'BSTV adás', normalizedName: 'bstv adas' },
        { name: 'QPA', normalizedName: 'qpa' },
      ])
      .returning()
    const eloadasTag = tagRows.find((t) => t.normalizedName === 'eloadas')
    const adasTag = tagRows.find((t) => t.normalizedName === 'bstv adas')
    const qpaTag = tagRows.find((t) => t.normalizedName === 'qpa')
    if (
      eloadasTag === undefined ||
      adasTag === undefined ||
      qpaTag === undefined
    ) {
      throw new Error('seed failed')
    }

    const rendes = await seedVideo(db, { slug: 'rendes-video' })
    const eloadas = await seedVideo(db, { slug: 'eloadas-video' })
    const adas = await seedVideo(db, { slug: 'adas-video' })

    await db.insert(videoTags).values([
      { videoId: rendes.id, tagId: qpaTag.id },
      { videoId: eloadas.id, tagId: eloadasTag.id },
      { videoId: eloadas.id, tagId: qpaTag.id },
      { videoId: adas.id, tagId: adasTag.id },
    ])

    const defaultPage = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({}),
    )
    expect(defaultPage.items.map((item) => item.slug)).toEqual(['rendes-video'])
    expect(defaultPage.total).toBe(1)

    const eloadasExact = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({ tags: ['Előadás'] }),
    )
    expect(eloadasExact.items.map((item) => item.slug)).toEqual([
      'eloadas-video',
    ])

    const eloadasAscii = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({ tags: ['eloadas'] }),
    )
    expect(eloadasAscii.items.map((item) => item.slug)).toEqual([
      'eloadas-video',
    ])

    const adasExact = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({ tags: ['BSTV adás'] }),
    )
    expect(adasExact.items.map((item) => item.slug)).toEqual(['adas-video'])

    const adasAscii = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({ tags: ['bstv adas'] }),
    )
    expect(adasAscii.items.map((item) => item.slug)).toEqual(['adas-video'])

    const qpaOnly = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({ tags: ['QPA'] }),
    )
    expect(qpaOnly.items.map((item) => item.slug)).toEqual(['rendes-video'])

    const eloadasAndQpa = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({ tags: ['Előadás', 'QPA'] }),
    )
    expect(eloadasAndQpa.items.map((item) => item.slug)).toEqual([
      'eloadas-video',
    ])

    const withoutExclusions = await getVideoListPage(db, anonymous, {
      ...parseVideoListSearch({}),
      excludeTagNames: [],
    })
    expect(withoutExclusions.items.map((item) => item.slug).sort()).toEqual([
      'adas-video',
      'eloadas-video',
      'rendes-video',
    ])
    expect(withoutExclusions.total).toBe(3)
  })

  it('láthatósági szűrő és jogosultság-érvényesítés', async () => {
    const db = await setupDb()
    await seedVideo(db, { slug: 'pub-vid', visibility: 'public' })
    await seedVideo(db, { slug: 'sch-vid', visibility: 'schonherz' })
    await seedVideo(db, { slug: 'bss-vid', visibility: 'bss' })

    const memberPublic = await getVideoListPage(
      db,
      memberViewer,
      parseVideoListSearch({ visibility: 'public' }),
    )
    expect(memberPublic.items.map((item) => item.slug)).toEqual(['pub-vid'])

    const memberSchonherz = await getVideoListPage(
      db,
      memberViewer,
      parseVideoListSearch({ visibility: 'schonherz' }),
    )
    expect(memberSchonherz.items.map((item) => item.slug)).toEqual(['sch-vid'])

    const memberBss = await getVideoListPage(
      db,
      memberViewer,
      parseVideoListSearch({ visibility: 'bss' }),
    )
    expect(memberBss.items.map((item) => item.slug)).toEqual(['bss-vid'])

    const schonherzOwn = await getVideoListPage(
      db,
      schonherzViewer,
      parseVideoListSearch({ visibility: 'schonherz' }),
    )
    expect(schonherzOwn.items.map((item) => item.slug)).toEqual(['sch-vid'])

    const schonherzBss = await getVideoListPage(
      db,
      schonherzViewer,
      parseVideoListSearch({ visibility: 'bss' }),
    )
    expect(schonherzBss.items.map((item) => item.slug)).toEqual([])
    expect(schonherzBss.total).toBe(0)

    const anonSchonherz = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({ visibility: 'schonherz' }),
    )
    expect(anonSchonherz.items.map((item) => item.slug)).toEqual([])
    expect(anonSchonherz.total).toBe(0)

    const anonBss = await getVideoListPage(
      db,
      anonymous,
      parseVideoListSearch({ visibility: 'bss' }),
    )
    expect(anonBss.items.map((item) => item.slug)).toEqual([])
    expect(anonBss.total).toBe(0)
  })
})
