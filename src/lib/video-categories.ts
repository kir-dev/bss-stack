export const LECTURE_TAG_NAME = 'Előadás'
export const BROADCAST_TAG_NAME = 'BSTV adás'

export const PREDEFINED_VIDEO_CATEGORY_TAGS = [
  LECTURE_TAG_NAME,
  BROADCAST_TAG_NAME,
] as const

export const SCHONHERZ_VIDEOS_NOTICE =
  'Egyes videók csak schönherzeseknek, bejelentkezés után érhetők el.'

export const VIDEO_DROPDOWN_ITEMS = [
  { label: 'Videók', tags: undefined },
  { label: 'Előadásfelvételek', tags: [LECTURE_TAG_NAME] },
  { label: 'Adások', tags: [BROADCAST_TAG_NAME] },
] as const

export const VIDEO_VISIBILITY_VALUES = ['public', 'schonherz', 'bss'] as const

export type VideoVisibilityFilter = (typeof VIDEO_VISIBILITY_VALUES)[number]

export function normalizeVideoTagName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

const NORMALIZED_LECTURE_TAG = normalizeVideoTagName(LECTURE_TAG_NAME)
const NORMALIZED_BROADCAST_TAG = normalizeVideoTagName(BROADCAST_TAG_NAME)

export function shouldExcludePredefinedTags(
  tagNames: readonly string[],
): boolean {
  const normalized = new Set(tagNames.map(normalizeVideoTagName))
  return (
    !normalized.has(NORMALIZED_LECTURE_TAG) &&
    !normalized.has(NORMALIZED_BROADCAST_TAG)
  )
}

export function videoPageTitle(tagNames: readonly string[]): string {
  const normalized = new Set(tagNames.map(normalizeVideoTagName))
  const hasLecture = normalized.has(NORMALIZED_LECTURE_TAG)
  const hasBroadcast = normalized.has(NORMALIZED_BROADCAST_TAG)

  if (hasLecture && !hasBroadcast) {
    return 'Előadásfelvételek'
  }
  if (hasBroadcast && !hasLecture) {
    return 'Adások'
  }
  return 'Videók'
}

export function availableVisibilityFilterOptions(
  level: 'anonymous' | 'schonherz' | 'member' | 'leadership',
): Array<{ value: VideoVisibilityFilter; label: string }> {
  if (level === 'anonymous') {
    return []
  }
  if (level === 'schonherz') {
    return [
      { value: 'public', label: 'Nyilvános' },
      { value: 'schonherz', label: 'Schönherz' },
    ]
  }
  return [
    { value: 'public', label: 'Nyilvános' },
    { value: 'schonherz', label: 'Schönherz' },
    { value: 'bss', label: 'BSS-tagok' },
  ]
}
