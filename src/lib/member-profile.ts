export const BACKSTAGE_MEMBER_BASE_URL = 'https://backstage.bsstudio.hu/members'

export const MEMBER_INTRODUCTION_MAX_LENGTH = 10_000

export function backstageMemberUrl(sub: string): string {
  return `${BACKSTAGE_MEMBER_BASE_URL}/${encodeURIComponent(sub)}`
}

export function canEditMemberIntroduction(
  viewer: {
    level: 'anonymous' | 'schonherz' | 'member' | 'leadership'
    sub: string | null
  },
  targetSub: string,
): boolean {
  if (viewer.level === 'leadership') {
    return true
  }
  if (
    viewer.level === 'member' &&
    viewer.sub !== null &&
    viewer.sub === targetSub
  ) {
    return true
  }
  return false
}
