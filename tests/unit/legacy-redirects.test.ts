import { isRedirect } from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'
import { Route as EventLegacyRoute } from '#/routes/event/$slug.tsx'

describe('legacy /event/$slug redirect', () => {
  it('throws a 301 redirect to /events/$slug preserving params and search', () => {
    const beforeLoad = EventLegacyRoute.options.beforeLoad
    expect(beforeLoad).toBeTypeOf('function')

    let thrown: unknown
    try {
      beforeLoad?.({
        params: { slug: 'qpa-2026' },
        search: { page: '2' },
      } as never)
    } catch (error) {
      thrown = error
    }

    expect(isRedirect(thrown)).toBe(true)
    if (!isRedirect(thrown)) {
      throw new Error('Expected redirect to be thrown')
    }

    expect(thrown.options).toMatchObject({
      to: '/events/$slug',
      params: { slug: 'qpa-2026' },
      search: { page: '2' },
      statusCode: 301,
      replace: true,
    })
  })
})
