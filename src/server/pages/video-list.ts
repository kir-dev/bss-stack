import { asc, eq } from 'drizzle-orm'
import type { Viewer } from '#/server/auth/viewer.ts'
import { events, tags } from '#/db/schema.ts'
import type { Executor } from '#/server/shared/db-executor.ts'
import { searchVideosDetailed } from '#/server/search/service.ts'
import type { VideoSort } from '#/server/search/service.ts'
import {
  PREDEFINED_VIDEO_CATEGORY_TAGS,
  VIDEO_VISIBILITY_VALUES,
  shouldExcludePredefinedTags,
} from '#/lib/video-categories.ts'
import type { VideoVisibilityFilter } from '#/lib/video-categories.ts'
import {
  optionalStringInput,
  recordInput,
  searchValueInput,
  stringInput,
} from '#/server/shared/server-fn-input.ts'

export const VIDEO_SORTS = ['published', 'chronological', 'mostviewed'] as const
export const VIDEO_PAGE_SIZES = [10, 25, 50, 100] as const
export const DEFAULT_VIDEO_PAGE_SIZE = 50

const SORT_LABELS: Record<VideoSort, string> = {
  published: 'Legutóbb feltöltött',
  chronological: 'Időrendi',
  mostviewed: 'Legnézettebb',
}

export function videoSortLabel(sort: VideoSort): string {
  return SORT_LABELS[sort]
}

/** Raw (string) form of the `/videos` URL state. */
export interface VideoListRawSearch {
  q?: string
  sort?: string
  page?: string | number
  perPage?: string | number
  tags?: string | string[]
  event?: string
  from?: string
  to?: string
  visibility?: string
}

export function videoListSearchInput(input: unknown): VideoListRawSearch {
  const raw = recordInput(input)
  const rawTags = raw['tags']
  return {
    q: optionalStringInput(raw['q']),
    sort: optionalStringInput(raw['sort']),
    page: searchValueInput(raw['page']),
    perPage: searchValueInput(raw['perPage']),
    tags: Array.isArray(rawTags)
      ? rawTags.map(stringInput)
      : optionalStringInput(rawTags),
    event: optionalStringInput(raw['event']),
    from: optionalStringInput(raw['from']),
    to: optionalStringInput(raw['to']),
    visibility: optionalStringInput(raw['visibility']),
  }
}

export interface ParsedVideoListQuery {
  q: string
  sort: VideoSort
  page: number
  perPage: number
  tagNames: string[]
  excludeTagNames?: string[]
  visibility?: VideoVisibilityFilter
  eventSlug: string
  recordedFrom: string
  recordedTo: string
}

export function parseVideoListSearch(
  raw: VideoListRawSearch,
): ParsedVideoListQuery {
  const sort = (VIDEO_SORTS as readonly string[]).includes(raw.sort ?? '')
    ? (raw.sort as VideoSort)
    : 'published'

  const perPageCandidate = Number(raw.perPage)
  const perPage = (VIDEO_PAGE_SIZES as readonly number[]).includes(
    perPageCandidate,
  )
    ? perPageCandidate
    : DEFAULT_VIDEO_PAGE_SIZE

  const pageCandidate = Number(raw.page)
  const page =
    Number.isInteger(pageCandidate) && pageCandidate > 0 ? pageCandidate : 1

  const rawTags = raw.tags === undefined ? [] : [raw.tags].flat()
  const tagNames = rawTags.map((tag) => tag.trim()).filter((tag) => tag !== '')

  const visibility = (VIDEO_VISIBILITY_VALUES as readonly string[]).includes(
    raw.visibility ?? '',
  )
    ? (raw.visibility as VideoVisibilityFilter)
    : undefined

  const excludeTagNames = shouldExcludePredefinedTags(tagNames)
    ? [...PREDEFINED_VIDEO_CATEGORY_TAGS]
    : []

  return {
    q: typeof raw.q === 'string' ? raw.q.trim() : '',
    sort,
    page,
    perPage,
    tagNames,
    excludeTagNames,
    visibility,
    eventSlug: typeof raw.event === 'string' ? raw.event : '',
    recordedFrom: isIsoDate(raw.from) ? raw.from : '',
    recordedTo: isIsoDate(raw.to) ? raw.to : '',
  }
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

export interface VideoListItem {
  id: string
  slug: string
  title: string
  thumbnailUrl: string | null
  keyframeUrl: string | null
}

export interface VideoListPage {
  items: Array<VideoListItem>
  total: number
  page: number
  perPage: number
  totalPages: number
}

/**
 * Video list query according to the viewer's permissions. The event filter
 * arrives as a slug (shareable URL), the service expects an event identifier.
 */
export async function getVideoListPage(
  executor: Executor,
  viewer: Viewer,
  query: ParsedVideoListQuery,
): Promise<VideoListPage> {
  let eventId: string | undefined
  if (query.eventSlug !== '') {
    const rows = await executor
      .select({ id: events.id })
      .from(events)
      .where(eq(events.slug, query.eventSlug))
      .limit(1)
    eventId = rows.at(0)?.id
    // Unknown event slug yields no results, not an error.
    if (eventId === undefined) {
      return {
        items: [],
        total: 0,
        page: query.page,
        perPage: query.perPage,
        totalPages: 0,
      }
    }
  }

  const result = await searchVideosDetailed(executor, {
    viewer,
    query: query.q === '' ? undefined : query.q,
    tagNames: query.tagNames.length > 0 ? query.tagNames : undefined,
    excludeTagNames:
      query.excludeTagNames !== undefined && query.excludeTagNames.length > 0
        ? query.excludeTagNames
        : undefined,
    visibility: query.visibility,
    eventId,
    recordedFrom: query.recordedFrom === '' ? undefined : query.recordedFrom,
    recordedTo: query.recordedTo === '' ? undefined : query.recordedTo,
    sort: query.sort,
    limit: query.perPage,
    offset: (query.page - 1) * query.perPage,
  })

  const totalPages =
    query.perPage > 0 ? Math.ceil(result.total / query.perPage) : 0

  return {
    items: result.items.map((item) => ({
      id: item.id,
      slug: item.slug,
      title: item.title,
      thumbnailUrl: item.thumbnailUrl,
      keyframeUrl: item.keyframeUrl,
    })),
    total: result.total,
    page: query.page,
    perPage: query.perPage,
    totalPages,
  }
}

export interface VideoFilterOptions {
  tags: Array<{ name: string }>
  events: Array<{ slug: string; title: string }>
}

/** Filter lists for the video page (public data). */
export async function getVideoFilterOptions(
  executor: Executor,
): Promise<VideoFilterOptions> {
  const [tagRows, eventRows] = await Promise.all([
    executor.select({ name: tags.name }).from(tags).orderBy(asc(tags.name)),
    executor
      .select({ slug: events.slug, title: events.title })
      .from(events)
      .where(eq(events.status, 'published'))
      .orderBy(asc(events.title)),
  ])
  return {
    tags: tagRows,
    events: eventRows,
  }
}
