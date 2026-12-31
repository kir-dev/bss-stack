import { and, desc, eq, ilike, ne, or, sql } from 'drizzle-orm'
import type { SQL, SQLWrapper } from 'drizzle-orm'
import { events, memberCache, tags, videoTags, videos } from '#/db/schema.ts'
import { VIDEO_STATUS_LABELS, VISIBILITY_LABELS } from '#/lib/admin-labels.ts'
import { DEFAULT_ADMIN_VIDEO_SORT } from '#/lib/admin-video-sort.ts'
import type { AdminVideoSort, SortDirection } from '#/lib/admin-video-sort.ts'
import type { Executor } from '#/server/shared/db-executor.ts'
import { videoThumbnailUrl } from '#/server/media/video-media.ts'

export const ADMIN_PAGE_SIZES = [10, 25, 50, 100] as const

const CONTENT_STATUSES = ['draft', 'published', 'archived'] as const
const VISIBILITIES = ['public', 'schonherz', 'bss'] as const

export interface AdminVideoListFilters {
  q?: string
  status?: string
  visibility?: string
  eventId?: string
  tagId?: string
}

export interface AdminVideoListItem {
  id: string
  slug: string
  title: string
  thumbnailUrl: string | null
  status: string
  visibility: string
  eventId: string | null
  eventTitle: string | null
  recordedAt: string | null
  publishedAt: Date | null
  viewCount: number
  updatedByName: string | null
  updatedAt: Date
  version: number
}

export interface AdminVideoListQuery {
  page: number
  perPage: number
  filters?: AdminVideoListFilters
  sort?: AdminVideoSort
}

/** Parse URL values; an unknown filter value falls back to the default state. */
export function parseAdminVideoFilters(raw: {
  q?: unknown
  status?: unknown
  visibility?: unknown
  event?: unknown
  tag?: unknown
}): AdminVideoListFilters {
  const filters: AdminVideoListFilters = {}
  if (typeof raw.q === 'string' && raw.q.trim() !== '') {
    filters.q = raw.q.trim()
  }
  if (
    typeof raw.status === 'string' &&
    (CONTENT_STATUSES as readonly string[]).includes(raw.status)
  ) {
    filters.status = raw.status
  }
  if (
    typeof raw.visibility === 'string' &&
    (VISIBILITIES as readonly string[]).includes(raw.visibility)
  ) {
    filters.visibility = raw.visibility
  }
  if (typeof raw.event === 'string' && /^[0-9a-f-]{36}$/i.test(raw.event)) {
    filters.eventId = raw.event
  }
  if (typeof raw.tag === 'string' && /^[0-9a-f-]{36}$/i.test(raw.tag)) {
    filters.tagId = raw.tag
  }
  return filters
}

function orderByDirection(
  expr: SQLWrapper,
  dir: SortDirection,
  options?: { nullsLast?: boolean },
): SQL {
  const direction = dir === 'asc' ? sql`asc` : sql`desc`
  return options?.nullsLast
    ? sql`${expr} ${direction} nulls last`
    : sql`${expr} ${direction}`
}

function buildLabelCaseSql(
  column: SQLWrapper,
  entries: ReadonlyArray<readonly [string, string]>,
): SQL {
  const branches = entries.map(
    ([value, label]) => sql`when ${value} then ${label}`,
  )
  return sql`(case ${column}::text ${sql.join(branches, sql` `)} else ${column}::text end) collate "hu-x-icu"`
}

export function buildAdminVideoOrderBy(sort: AdminVideoSort): Array<SQL> {
  const { dir } = sort
  const primary = ((): Array<SQL> => {
    switch (sort.field) {
      case 'title':
        return [
          orderByDirection(
            sql`lower(${videos.title} collate "hu-x-icu") collate "hu-x-icu"`,
            dir,
          ),
          orderByDirection(sql`${videos.title} collate "hu-x-icu"`, dir),
        ]
      case 'status': {
        const label = buildLabelCaseSql(
          videos.status,
          Object.entries(VIDEO_STATUS_LABELS),
        )
        return [orderByDirection(label, dir)]
      }
      case 'visibility': {
        const label = buildLabelCaseSql(
          videos.visibility,
          Object.entries(VISIBILITY_LABELS).map(
            ([value, [, text]]) => [value, text] as const,
          ),
        )
        return [orderByDirection(label, dir)]
      }
      case 'event':
        return [
          orderByDirection(
            sql`lower(${events.title} collate "hu-x-icu") collate "hu-x-icu"`,
            dir,
            { nullsLast: true },
          ),
          orderByDirection(sql`${events.title} collate "hu-x-icu"`, dir, {
            nullsLast: true,
          }),
        ]
      case 'recordedAt':
        return [orderByDirection(videos.recordedAt, dir, { nullsLast: true })]
      case 'publishedAt':
        return [orderByDirection(videos.publishedAt, dir, { nullsLast: true })]
      case 'views':
        return [orderByDirection(videos.viewCount, dir)]
      case 'updated':
        return [orderByDirection(videos.updatedAt, dir)]
    }
  })()

  return [...primary, desc(videos.id)]
}

export async function getAdminVideoList(
  executor: Executor,
  query: AdminVideoListQuery,
): Promise<{
  items: Array<AdminVideoListItem>
  total: number
  page: number
  perPage: number
  totalPages: number
}> {
  const conditions: Array<SQL> = [ne(videos.status, 'trash')]
  const filters = query.filters ?? {}
  if (filters.q !== undefined) {
    const pattern = `%${filters.q}%`
    const condition = or(
      ilike(videos.title, pattern),
      ilike(videos.slug, pattern),
      ilike(videos.description, pattern),
    )
    if (condition !== undefined) {
      conditions.push(condition)
    }
  }
  if (filters.status !== undefined) {
    conditions.push(eq(videos.status, filters.status as never))
  }
  if (filters.visibility !== undefined) {
    conditions.push(eq(videos.visibility, filters.visibility as never))
  }
  if (filters.eventId !== undefined) {
    conditions.push(eq(videos.eventId, filters.eventId))
  }
  if (filters.tagId !== undefined) {
    conditions.push(
      sql`exists (select 1 from ${videoTags} where ${videoTags.videoId} = ${videos.id} and ${videoTags.tagId} = ${filters.tagId})`,
    )
  }
  const where = and(...conditions)
  const sort = query.sort ?? DEFAULT_ADMIN_VIDEO_SORT
  const orderBy = buildAdminVideoOrderBy(sort)

  const offset = (query.page - 1) * query.perPage

  const rows = await executor
    .select({
      id: videos.id,
      slug: videos.slug,
      title: videos.title,
      encodingGroup: videos.encodingGroup,
      baseFilename: videos.baseFilename,
      mediaSource: videos.mediaSource,
      youtubeVideoId: videos.youtubeVideoId,
      status: videos.status,
      visibility: videos.visibility,
      eventId: videos.eventId,
      eventTitle: events.title,
      recordedAt: videos.recordedAt,
      publishedAt: videos.publishedAt,
      viewCount: videos.viewCount,
      updatedByName: memberCache.fullName,
      updatedAt: videos.updatedAt,
      version: videos.version,
    })
    .from(videos)
    .leftJoin(events, eq(events.id, videos.eventId))
    .leftJoin(memberCache, eq(memberCache.sub, videos.updatedBy))
    .where(where)
    .orderBy(...orderBy)
    .limit(query.perPage)
    .offset(offset)

  const countRows = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(videos)
    .where(where)
  const total = countRows.at(0)?.count ?? 0

  return {
    items: rows.map((row) => ({
      ...row,
      thumbnailUrl: videoThumbnailUrl({ ...row, hasHq: false, hasLq: false }),
    })),
    total,
    page: query.page,
    perPage: query.perPage,
    totalPages: query.perPage > 0 ? Math.ceil(total / query.perPage) : 0,
  }
}

export interface AdminVideoFilterOptions {
  events: Array<{ id: string; title: string }>
  tags: Array<{ id: string; name: string }>
}

export async function getAdminVideoFilterOptions(
  executor: Executor,
): Promise<AdminVideoFilterOptions> {
  const [eventRows, tagRows] = await Promise.all([
    executor
      .select({ id: events.id, title: events.title })
      .from(events)
      .orderBy(events.title),
    executor
      .select({ id: tags.id, name: tags.name })
      .from(tags)
      .orderBy(tags.name),
  ])
  return { events: eventRows, tags: tagRows }
}
