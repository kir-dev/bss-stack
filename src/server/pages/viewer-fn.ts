import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { eq } from 'drizzle-orm'
import { memberCache } from '#/db/schema.ts'
import { getDefaultDb } from '#/server/auth/session-store.ts'
import { isAdminAreaAllowed } from '#/server/auth/policy.ts'
import { getCachedOobConfig } from '#/server/config/load.ts'
import { resolveViewerStateFromRequest } from './viewer.ts'

export interface ViewerStateDto {
  level: 'anonymous' | 'schonherz' | 'member' | 'leadership'
  sub: string | null
  username: string | null
  loggedIn: boolean
  /** Name shown in the navbar: the member profile's full name, or the username if missing. */
  displayName: string | null
  /** Profile picture from the member profile; the navbar draws a monogram if missing. */
  avatarUrl: string | null
  /** Whether the admin area is visible in the menu (at least a member). */
  canAccessAdmin: boolean
  /** Whether the navbar offers the AuthSCH login for Schönherz viewers. */
  authschLoginEnabled: boolean
}

export const fetchViewerState = createServerFn({ method: 'GET' }).handler(
  async (): Promise<ViewerStateDto> => {
    const state = await resolveViewerStateFromRequest(getRequest())
    const profile =
      state.loggedIn && state.viewer.sub !== null
        ? await findMemberProfile(state.viewer.sub)
        : null

    return {
      level: state.viewer.level,
      sub: state.loggedIn ? state.viewer.sub : null,
      username: state.viewer.username,
      loggedIn: state.loggedIn,
      displayName: profile?.fullName ?? state.viewer.username,
      avatarUrl: profile?.avatarUrl ?? null,
      canAccessAdmin: isAdminAreaAllowed(state.viewer),
      authschLoginEnabled: isAuthschLoginEnabled(),
    }
  },
)

function isAuthschLoginEnabled(): boolean {
  try {
    return getCachedOobConfig().authsch !== null
  } catch {
    return false
  }
}

/**
 * Name and profile picture from the member cache. The navbar must not break
 * because a logged-in viewer (e.g. a user with `schonherz` level) has no member
 * profile, or because the query fails – in that case the username is kept.
 */
async function findMemberProfile(
  sub: string,
): Promise<{ fullName: string; avatarUrl: string | null } | null> {
  try {
    const db = await getDefaultDb()
    const rows = await db
      .select({
        fullName: memberCache.fullName,
        avatarUrl: memberCache.avatarUrl,
      })
      .from(memberCache)
      .where(eq(memberCache.sub, sub))
      .limit(1)
    return rows.at(0) ?? null
  } catch {
    return null
  }
}
