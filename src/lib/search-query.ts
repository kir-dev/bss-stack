const ROLE_QUERY_PATTERN = /^szerep:\s*(.+)$/i

export function parseRoleSearchQuery(rawQuery: string): string | null {
  const trimmed = rawQuery.trim()
  const match = ROLE_QUERY_PATTERN.exec(trimmed)
  if (match === null) {
    return null
  }
  let roleName = match[1].trim()
  if (
    roleName.length >= 2 &&
    roleName.startsWith('"') &&
    roleName.endsWith('"')
  ) {
    roleName = roleName.slice(1, -1).trim()
  }
  return roleName.length > 0 ? roleName : null
}

export function buildRoleSearchQuery(roleName: string): string {
  return `szerep:${roleName.trim()}`
}
