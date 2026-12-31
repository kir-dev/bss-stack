export const ADMIN_VIDEO_SORT_FIELDS = [
  'title',
  'status',
  'visibility',
  'event',
  'recordedAt',
  'publishedAt',
  'views',
  'updated',
] as const

export type AdminVideoSortField = (typeof ADMIN_VIDEO_SORT_FIELDS)[number]
export type SortDirection = 'asc' | 'desc'

export interface AdminVideoSort {
  field: AdminVideoSortField
  dir: SortDirection
}

export const DEFAULT_ADMIN_VIDEO_SORT: AdminVideoSort = {
  field: 'updated',
  dir: 'desc',
}

export const ADMIN_VIDEO_SORT_LABELS: Record<AdminVideoSortField, string> = {
  title: 'Cím',
  status: 'Állapot',
  visibility: 'Láthatóság',
  event: 'Esemény',
  recordedAt: 'Készült',
  publishedAt: 'Feltöltve',
  views: 'Nézettség',
  updated: 'Utoljára módosítva',
}

export function defaultDirectionForSort(
  field: AdminVideoSortField,
): SortDirection {
  switch (field) {
    case 'title':
    case 'status':
    case 'visibility':
    case 'event':
      return 'asc'
    case 'recordedAt':
    case 'publishedAt':
    case 'views':
    case 'updated':
      return 'desc'
  }
}

export function parseAdminVideoSort(raw: {
  sort?: unknown
  dir?: unknown
}): AdminVideoSort {
  if (
    typeof raw.sort !== 'string' ||
    !(ADMIN_VIDEO_SORT_FIELDS as ReadonlyArray<string>).includes(raw.sort)
  ) {
    return { ...DEFAULT_ADMIN_VIDEO_SORT }
  }

  const field = raw.sort as AdminVideoSortField
  const dir: SortDirection =
    raw.dir === 'asc' || raw.dir === 'desc'
      ? raw.dir
      : defaultDirectionForSort(field)

  return { field, dir }
}

export function nextAdminVideoSort(
  current: AdminVideoSort,
  clicked: AdminVideoSortField,
): AdminVideoSort {
  if (current.field === clicked) {
    return {
      field: clicked,
      dir: current.dir === 'asc' ? 'desc' : 'asc',
    }
  }
  return {
    field: clicked,
    dir: defaultDirectionForSort(clicked),
  }
}

export function toAdminVideoSortSearchParams(sort: AdminVideoSort): {
  sort?: AdminVideoSortField
  dir?: SortDirection
} {
  if (
    sort.field === DEFAULT_ADMIN_VIDEO_SORT.field &&
    sort.dir === DEFAULT_ADMIN_VIDEO_SORT.dir
  ) {
    return { sort: undefined, dir: undefined }
  }
  return { sort: sort.field, dir: sort.dir }
}
