import { normalizeCatalogName } from '#/lib/catalog-name.ts'

export interface VideoLink {
  title: string
  recordedAt: string | null
  crew: Array<{ position: string; username: string }>
}

export interface CrewMatch {
  assignments: Array<{ roleId: string; memberSub: string }>
  /** Ready to show, like "jgipsz (Operatőr)". */
  unmatched: string[]
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/**
 * Reads the base64url JSON that request manager puts in its links:
 * `{ title, recordedAt, crew: { [position]: usernames } }`.
 */
export function parseVideoLink(data: string | undefined): VideoLink | null {
  if (data === undefined) return null
  let payload: unknown
  try {
    payload = JSON.parse(decodeBase64Url(data))
  } catch {
    return null
  }
  if (!isRecord(payload)) return null

  const { title, recordedAt, crew } = payload
  return {
    title: typeof title === 'string' ? title : '',
    recordedAt:
      typeof recordedAt === 'string' && DATE_PATTERN.test(recordedAt)
        ? recordedAt
        : null,
    crew: Object.entries(isRecord(crew) ? crew : {}).flatMap(
      ([position, usernames]) =>
        (Array.isArray(usernames) ? usernames : [])
          .filter((username) => typeof username === 'string')
          .map((username) => ({ position, username })),
    ),
  }
}

export function matchCrew(
  crew: VideoLink['crew'],
  roles: Array<{ id: string; name: string }>,
  members: Array<{ sub: string; username: string | null }>,
): CrewMatch {
  const roleIds = new Map(
    roles.map((role) => [normalizeCatalogName(role.name), role.id]),
  )
  const memberSubs = new Map(
    members.map((member) => [member.username, member.sub]),
  )

  const match: CrewMatch = { assignments: [], unmatched: [] }
  for (const { position, username } of crew) {
    const roleId = roleIds.get(normalizeCatalogName(position))
    const memberSub = memberSubs.get(username)
    if (roleId === undefined || memberSub === undefined) {
      match.unmatched.push(`${username} (${position})`)
    } else if (
      !match.assignments.some(
        (item) => item.roleId === roleId && item.memberSub === memberSub,
      )
    ) {
      match.assignments.push({ roleId, memberSub })
    }
  }
  return match
}

// atob returns one character per byte, so the UTF-8 still has to be decoded.
function decodeBase64Url(data: string): string {
  const binary = atob(data.replaceAll('-', '+').replaceAll('_', '/'))
  return new TextDecoder('utf-8', { fatal: true }).decode(
    Uint8Array.from(binary, (char) => char.charCodeAt(0)),
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
