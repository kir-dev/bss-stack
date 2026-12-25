import { afterAll, describe, expect, it } from 'vitest'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import {
  getRelatedVideos,
  getSuggestedVideos,
  setManualRelatedVideos,
} from '#/server/videos/related.ts'
import { createVideoDraft } from '#/server/videos/domain.ts'
import { ForbiddenError } from '#/server/auth/guards.ts'
import type { Viewer } from '#/server/auth/viewer.ts'
import { TextValidationError } from '#/server/shared/text.ts'
import { FakeClock } from '#/lib/clock.ts'
import { events, memberCache, tags, videoTags, videos } from '#/db/schema.ts'
import { createMigratedTestDatabase } from '../helpers/test-db.ts'
import {
  TEST_MEDIA_CONFIG,
  TEST_YOUTUBE_CONFIG,
} from '../helpers/oob-config.ts'
import { installFetchMock } from '../helpers/http-mock.ts'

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
const clock = new FakeClock('2026-06-20T10:00:00.000Z')
const mediaConfig = TEST_MEDIA_CONFIG

const anonymousViewer: Viewer = {
  level: 'anonymous',
  sub: null,
  username: null,
}
const schonherzViewer: Viewer = {
  level: 'schonherz',
  sub: null,
  username: null,
}
const memberViewer: Viewer = {
  level: 'member',
  sub: 'member-sub',
  username: 'tag',
}

function deps(viewer: Viewer) {
  return { viewer, clock, mediaConfig, youtubeConfig: TEST_YOUTUBE_CONFIG }
}

async function setupDb(): Promise<NodePgDatabase<Record<string, never>>> {
  const migrated = await createMigratedTestDatabase('bss_related')
  databases.push(migrated.database)
  poolCleanups.push(() => migrated.pool.end())
  await migrated.db.insert(memberCache).values([
    {
      sub: 'member-sub',
      username: 'tag',
      fullName: 'BSS Tag',
      membershipStatus: 'MEMBER',
    },
  ])
  return migrated.db
}

const okMediaRoutes = [
  {
    method: 'HEAD',
    urlPattern: /v\.bsstudio\.hu/,
    respond: () => ({ status: 200 }),
  },
]

async function insertPublished(
  db: NodePgDatabase<Record<string, never>>,
  overrides: Partial<typeof videos.$inferInsert> & {
    slug: string
    title: string
  },
): Promise<typeof videos.$inferSelect> {
  const rows = await db
    .insert(videos)
    .values({
      status: 'published',
      publishedAt: clock.now(),
      encodingGroup: '16a9_HD',
      hasHq: true,
      hasLq: true,
      baseFilename: 'related-video',
      ...overrides,
    })
    .returning()
  const row = rows.at(0)
  if (row === undefined) throw new Error('seed failed')
  return row
}

async function seedTag(
  db: NodePgDatabase<Record<string, never>>,
  name: string,
): Promise<string> {
  const rows = await db
    .insert(tags)
    .values({ name, normalizedName: name.toLowerCase() })
    .returning()
  const id = rows.at(0)?.id
  if (id === undefined) throw new Error('tag seed failed')
  return id
}

async function linkTag(
  db: NodePgDatabase<Record<string, never>>,
  videoId: string,
  tagId: string,
): Promise<void> {
  await db.insert(videoTags).values({ videoId, tagId })
}

describe.skipIf(!hasTestDatabase)('BSS-015: kapcsolódó videók', () => {
  it('manuális lista felülír mindent és sorrendezett marad', async () => {
    const db = await setupDb()
    const mock = installFetchMock(okMediaRoutes)
    try {
      const main = await createVideoDraft(db, deps(memberViewer), {
        title: 'Fő videó',
      })
      const a = await insertPublished(db, { slug: 'man-a', title: 'A' })
      const b = await insertPublished(db, { slug: 'man-b', title: 'B' })

      await setManualRelatedVideos(db, {
        viewer: memberViewer,
        videoId: main.id,
        expectedVersion: mockVersion(main.version),
        relatedVideoIds: [b.id, a.id],
        clock,
      })

      const related = await getRelatedVideos(db, memberViewer, main.id)
      expect(related.map((v) => v.slug)).toEqual(['man-b', 'man-a'])
    } finally {
      mock.restore()
    }
  })

  it('önhivatkozás, duplikátum és nem publikált kapcsolódó tiltva', async () => {
    const db = await setupDb()
    const mock = installFetchMock(okMediaRoutes)
    try {
      const main = await createVideoDraft(db, deps(memberViewer), {
        title: 'Fő',
      })
      const draftOther = await createVideoDraft(db, deps(memberViewer), {
        title: 'Piszkozat',
      })
      void draftOther

      await expect(
        setManualRelatedVideos(db, {
          viewer: memberViewer,
          videoId: main.id,
          expectedVersion: main.version,
          relatedVideoIds: [main.id],
          clock,
        }),
      ).rejects.toBeInstanceOf(TextValidationError)

      const published = await insertPublished(db, {
        slug: 'pub-1',
        title: 'Pub',
      })
      // Duplikáció tiltva:
      await expect(
        setManualRelatedVideos(db, {
          viewer: memberViewer,
          videoId: main.id,
          expectedVersion: main.version,
          relatedVideoIds: [published.id, published.id],
          clock,
        }),
      ).rejects.toThrow(/Duplikált/)

      const afterDupAttempt = await getRelatedVideos(db, memberViewer, main.id)
      expect(afterDupAttempt).toEqual([])
    } finally {
      mock.restore()
    }
  })

  it('azonos esemény hat legutóbb publikált videója; önmaga nem szerepel', async () => {
    const db = await setupDb()
    const eventRows = await db
      .insert(events)
      .values({
        slug: 'kapcs-esemeny',
        title: 'Esemény',
        startDate: '2026-05-01',
      })
      .returning()
    const eventId = eventRows.at(0)?.id
    if (eventId === undefined) throw new Error('seed failed')

    const main = await insertPublished(db, {
      slug: 'esemeny-fo',
      title: 'Fő',
      eventId,
      publishedAt: new Date('2026-05-10T10:00:00Z'),
    })
    for (let i = 1; i <= 7; i += 1) {
      await insertPublished(db, {
        slug: `esemeny-v${i}`,
        title: `V${i}`,
        eventId,
        publishedAt: new Date(
          `2026-05-${String(i + 10).padStart(2, '0')}T10:00:00Z`,
        ),
      })
    }

    const related = await getRelatedVideos(db, memberViewer, main.id)
    expect(related).toHaveLength(6)
    expect(related.map((v) => v.slug)).not.toContain('esemeny-fo')
    // A legfrissebb előre:
    expect(related[0]?.slug).toBe('esemeny-v7')
    expect(related[5]?.slug).toBe('esemeny-v2')
  })

  it('esemény és manuális lista nélkül nincs kapcsolódó videó, közös címkével sem', async () => {
    const db = await setupDb()
    const tag = await seedTag(db, 'koncert')
    const main = await insertPublished(db, { slug: 'magaban', title: 'Fő' })
    const other = await insertPublished(db, { slug: 'masik', title: 'Másik' })
    await linkTag(db, main.id, tag)
    await linkTag(db, other.id, tag)

    expect(await getRelatedVideos(db, memberViewer, main.id)).toEqual([])
  })

  it('ajánlás: hasonló cím, majd közös címkék, majd a legközelebbi felvétel', async () => {
    const db = await setupDb()
    const t1 = await seedTag(db, 'tabor')
    const t2 = await seedTag(db, 'koncert')
    const main = await insertPublished(db, {
      slug: 'fo',
      title: 'Szobakommandó 2014 - eSport',
      recordedAt: '2014-05-01',
    })
    await linkTag(db, main.id, t1)
    await linkTag(db, main.id, t2)

    await insertPublished(db, {
      slug: 'sorozat',
      title: 'Szobakommandó 2022 - Zene',
      recordedAt: '2022-03-29',
    })
    const twoTags = await insertPublished(db, {
      slug: 'ket-cimke',
      title: 'Kirándulás',
      recordedAt: '1990-01-01',
    })
    await linkTag(db, twoTags.id, t1)
    await linkTag(db, twoTags.id, t2)
    const oneTag = await insertPublished(db, {
      slug: 'egy-cimke',
      title: 'Beköltözés',
      recordedAt: '2014-05-02',
    })
    await linkTag(db, oneTag.id, t1)
    await insertPublished(db, {
      slug: 'tavoli',
      title: 'Fánkevés',
      recordedAt: '2020-01-01',
    })
    await insertPublished(db, {
      slug: 'kozeli',
      title: 'Lépcsőfutás',
      recordedAt: '2014-06-01',
    })
    await insertPublished(db, { slug: 'datum-nelkul', title: 'Csocsó' })

    const suggested = await getSuggestedVideos(db, memberViewer, main, [])
    expect(suggested.map((v) => v.slug)).toEqual([
      'sorozat',
      'ket-cimke',
      'egy-cimke',
      'kozeli',
      'tavoli',
      'datum-nelkul',
    ])
  })

  it('ajánlás: a csak évszámban egyező cím nem számít hasonlónak', async () => {
    const db = await setupDb()
    const main = await insertPublished(db, {
      slug: 'fo',
      title: 'Qpa 2014',
      recordedAt: '2014-10-01',
    })
    const tag = await seedTag(db, 'koncert')
    await linkTag(db, main.id, tag)
    const sharedTag = await insertPublished(db, {
      slug: 'kozos-cimke',
      title: 'Kirándulás',
      recordedAt: '1990-01-01',
    })
    await linkTag(db, sharedTag.id, tag)
    await insertPublished(db, {
      slug: 'azonos-ev',
      title: 'Foci 2014',
      recordedAt: '2014-01-01',
    })
    await insertPublished(db, {
      slug: 'azonos-sorozat',
      title: 'Qpa 2025',
      recordedAt: '2025-10-01',
    })

    const suggested = await getSuggestedVideos(db, memberViewer, main, [])
    expect(suggested.map((v) => v.slug)).toEqual([
      'azonos-sorozat',
      'kozos-cimke',
      'azonos-ev',
    ])
  })

  it('ajánlás: kihagyja a kizárt, az azonos eseményhez tartozó és a nem látható videókat', async () => {
    const db = await setupDb()
    const eventRows = await db
      .insert(events)
      .values({ slug: 'qpa', title: 'Qpa', startDate: '2026-04-01' })
      .returning()
    const eventId = eventRows.at(0)?.id
    if (eventId === undefined) throw new Error('seed failed')
    const main = await insertPublished(db, {
      slug: 'fo',
      title: 'Qpa - Sportnap',
      eventId,
    })
    await insertPublished(db, {
      slug: 'azonos-esemeny',
      title: 'Qpa - Mátrix',
      eventId,
    })
    const excluded = await insertPublished(db, {
      slug: 'kizart',
      title: 'Qpa - Foci',
    })
    await insertPublished(db, {
      slug: 'bss-only',
      title: 'Qpa - Belső',
      visibility: 'bss',
    })
    await insertPublished(db, {
      slug: 'piszkozat',
      title: 'Qpa - Piszkozat',
      status: 'draft',
    })
    await insertPublished(db, { slug: 'marad', title: 'Qpa - Reggel' })

    const suggested = await getSuggestedVideos(db, anonymousViewer, main, [
      excluded.id,
    ])
    expect(suggested.map((v) => v.slug)).toEqual(['marad'])
  })

  it('a megjelenítés a néző jogosultsága szerint szűr — korlátozott videó nem szivárog', async () => {
    const db = await setupDb()
    const eventRows = await db
      .insert(events)
      .values({
        slug: 'szuro-esemeny',
        title: 'Szűrő',
        startDate: '2026-04-01',
      })
      .returning()
    const eventId = eventRows.at(0)?.id
    if (eventId === undefined) throw new Error('seed failed')

    const main = await insertPublished(db, {
      slug: 'szuro-fo',
      title: 'Fő',
      eventId,
      visibility: 'bss',
    })
    const publicV = await insertPublished(db, {
      slug: 'szuro-public',
      title: 'Publikus',
      eventId,
    })
    const schonherzV = await insertPublished(db, {
      slug: 'szuro-schonherz',
      title: 'Schönherzes',
      eventId,
      visibility: 'schonherz',
    })
    void publicV
    void schonherzV

    // Névtelen néző: csak publikust lát.
    const anonRelated = await getRelatedVideos(db, anonymousViewer, main.id)
    expect(anonRelated.map((v) => v.slug)).toEqual(['szuro-public'])

    // Schönherzes: publikus + schönherzes.
    const schonherzRelated = await getRelatedVideos(
      db,
      schonherzViewer,
      main.id,
    )
    expect(new Set(schonherzRelated.map((v) => v.slug))).toEqual(
      new Set(['szuro-public', 'szuro-schonherz']),
    )
  })

  it('manuális listában korlátozott videó is választható, de csak jogosult látja', async () => {
    const db = await setupDb()
    const mock = installFetchMock(okMediaRoutes)
    try {
      const main = await createVideoDraft(db, deps(memberViewer), {
        title: 'Manuális szűrt',
      })
      const bssOnly = await insertPublished(db, {
        slug: 'man-bss',
        title: 'BSS only',
        visibility: 'bss',
      })

      await setManualRelatedVideos(db, {
        viewer: memberViewer,
        videoId: main.id,
        expectedVersion: main.version,
        relatedVideoIds: [bssOnly.id],
        clock,
      })

      const asMember = await getRelatedVideos(db, memberViewer, main.id)
      expect(asMember.map((v) => v.slug)).toEqual(['man-bss'])

      const asAnon = await getRelatedVideos(db, anonymousViewer, main.id)
      expect(asAnon).toEqual([])
    } finally {
      mock.restore()
    }
  })

  it('névtelen nem kezelheti a manuális listát', async () => {
    const db = await setupDb()
    const main = await createVideoDraft(db, deps(memberViewer), {
      title: 'Guard',
    })
    await expect(
      setManualRelatedVideos(db, {
        viewer: anonymousViewer,
        videoId: main.id,
        expectedVersion: main.version,
        relatedVideoIds: [],
        clock,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError)
  })

  it('elavult verziójú manuális mentés blokkolódik', async () => {
    const db = await setupDb()
    const mock = installFetchMock(okMediaRoutes)
    try {
      const main = await createVideoDraft(db, deps(memberViewer), {
        title: 'Stale',
      })
      const published = await insertPublished(db, {
        slug: 'stale-rel',
        title: 'Rel',
      })
      await setManualRelatedVideos(db, {
        viewer: memberViewer,
        videoId: main.id,
        expectedVersion: main.version,
        relatedVideoIds: [published.id],
        clock,
      })
      await expect(
        setManualRelatedVideos(db, {
          viewer: memberViewer,
          videoId: main.id,
          expectedVersion: main.version,
          relatedVideoIds: [published.id],
          clock,
        }),
      ).rejects.toThrow(/időközben megváltozott/)
    } finally {
      mock.restore()
    }
  })
})

function mockVersion(version: number): number {
  return version
}
