// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import {
  BROADCAST_TAG_NAME,
  LECTURE_TAG_NAME,
  PREDEFINED_VIDEO_CATEGORY_TAGS,
  SCHONHERZ_VIDEOS_NOTICE,
  VIDEO_DROPDOWN_ITEMS,
  availableVisibilityFilterOptions,
  shouldExcludePredefinedTags,
  videoPageTitle,
} from '#/lib/video-categories.ts'
import Navbar from '#/components/Navbar.tsx'

interface MockLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  to?: string
  search?: Record<string, unknown>
  children?: React.ReactNode
}

vi.mock('@tanstack/react-router', async () => {
  const react = await import('react')
  return {
    Link: ({ to = '', search, children, ...rest }: MockLinkProps) =>
      react.createElement(
        'a',
        {
          ...rest,
          href: to,
          'data-to': to,
          'data-search':
            search === undefined ? undefined : JSON.stringify(search),
        },
        children,
      ),
    useLocation: () => ({
      href: '/',
      pathname: '/',
      searchStr: '',
      search: {},
    }),
    useNavigate: () => vi.fn(),
  }
})

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: undefined }),
}))

vi.mock('#/server/pages/viewer-fn.ts', () => ({
  fetchViewerState: vi.fn(),
}))

vi.mock('#/server/pages/live-badge-fn.ts', () => ({
  fetchLiveBadge: vi.fn(),
}))

function readLinkTarget(link: Element): {
  to: string | null
  search: Record<string, unknown> | undefined
} {
  const rawSearch = link.getAttribute('data-search')
  return {
    to: link.getAttribute('data-to'),
    search:
      rawSearch === null
        ? undefined
        : (JSON.parse(rawSearch) as Record<string, unknown>),
  }
}

describe('video-categories constants', () => {
  it('exports the predefined tag names, notice text, and dropdown items', () => {
    expect(LECTURE_TAG_NAME).toBe('Előadás')
    expect(BROADCAST_TAG_NAME).toBe('BSTV adás')
    expect(PREDEFINED_VIDEO_CATEGORY_TAGS).toEqual(['Előadás', 'BSTV adás'])
    expect(SCHONHERZ_VIDEOS_NOTICE).toBe(
      'Egyes videók csak schönherzeseknek, bejelentkezés után érhetők el.',
    )
    expect(VIDEO_DROPDOWN_ITEMS).toEqual([
      { label: 'Videók', tags: undefined },
      { label: 'Előadásfelvételek', tags: ['Előadás'] },
      { label: 'Adások', tags: ['BSTV adás'] },
    ])
  })
})

describe('shouldExcludePredefinedTags', () => {
  it('returns true when no predefined category tag is selected', () => {
    expect(shouldExcludePredefinedTags([])).toBe(true)
    expect(shouldExcludePredefinedTags(['QPA'])).toBe(true)
    expect(shouldExcludePredefinedTags(['Gólyabál'])).toBe(true)
  })

  it('returns false when a predefined category tag is selected (accent- and case-insensitive)', () => {
    expect(shouldExcludePredefinedTags(['Előadás'])).toBe(false)
    expect(shouldExcludePredefinedTags(['eloadas'])).toBe(false)
    expect(shouldExcludePredefinedTags(['ELŐADÁS'])).toBe(false)
    expect(shouldExcludePredefinedTags(['BSTV adás'])).toBe(false)
    expect(shouldExcludePredefinedTags(['bstv adas'])).toBe(false)
    expect(shouldExcludePredefinedTags(['Előadás', 'QPA'])).toBe(false)
  })
})

describe('videoPageTitle', () => {
  it('returns Előadásfelvételek when only Előadás is selected (accent- and case-insensitive)', () => {
    expect(videoPageTitle(['Előadás'])).toBe('Előadásfelvételek')
    expect(videoPageTitle(['eloadas'])).toBe('Előadásfelvételek')
    expect(videoPageTitle(['ELŐADÁS'])).toBe('Előadásfelvételek')
    expect(videoPageTitle(['Előadás', 'QPA'])).toBe('Előadásfelvételek')
  })

  it('returns Adások when only BSTV adás is selected (accent- and case-insensitive)', () => {
    expect(videoPageTitle(['BSTV adás'])).toBe('Adások')
    expect(videoPageTitle(['bstv adas'])).toBe('Adások')
    expect(videoPageTitle(['BSTV ADÁS'])).toBe('Adások')
    expect(videoPageTitle(['BSTV adás', 'QPA'])).toBe('Adások')
  })

  it('returns Videók when neither or both predefined tags are selected', () => {
    expect(videoPageTitle([])).toBe('Videók')
    expect(videoPageTitle(['QPA'])).toBe('Videók')
    expect(videoPageTitle(['Gólyabál', 'QPA'])).toBe('Videók')
    expect(videoPageTitle(['Előadás', 'BSTV adás'])).toBe('Videók')
    expect(videoPageTitle(['eloadas', 'bstv adas'])).toBe('Videók')
  })
})

describe('availableVisibilityFilterOptions', () => {
  it('returns no visibility options for anonymous viewers', () => {
    expect(availableVisibilityFilterOptions('anonymous')).toEqual([])
  })

  it('returns public and schonherz options for schonherz viewers', () => {
    expect(availableVisibilityFilterOptions('schonherz')).toEqual([
      { value: 'public', label: 'Nyilvános' },
      { value: 'schonherz', label: 'Schönherz' },
    ])
  })

  it('returns public, schonherz, and bss options for member and leadership viewers', () => {
    const expected = [
      { value: 'public', label: 'Nyilvános' },
      { value: 'schonherz', label: 'Schönherz' },
      { value: 'bss', label: 'BSS-tagok' },
    ]
    expect(availableVisibilityFilterOptions('member')).toEqual(expected)
    expect(availableVisibilityFilterOptions('leadership')).toEqual(expected)
  })
})

describe('Navbar Videók navigation', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('renders a desktop Videók dropdown trigger that opens a menu with all three category links', () => {
    render(React.createElement(Navbar))

    const trigger = screen.getByRole('button', { name: 'Videók' })
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('menu')).toBeNull()

    fireEvent.click(trigger)

    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const menu = screen.getByRole('menu')
    const menuLinks = Array.from(menu.querySelectorAll('a'))
    expect(menuLinks).toHaveLength(3)

    const items = menuLinks.map((link) => ({
      label: link.textContent.trim(),
      ...readLinkTarget(link),
    }))

    expect(items[0]?.label).toBe('Videók')
    expect(items[0]?.to).toBe('/videos')
    expect(items[0]?.search ?? {}).toEqual({})

    expect(items[1]).toEqual({
      label: 'Előadásfelvételek',
      to: '/videos',
      search: { tags: ['Előadás'] },
    })

    expect(items[2]).toEqual({
      label: 'Adások',
      to: '/videos',
      search: { tags: ['BSTV adás'] },
    })
  })

  it('shows Videók, Előadásfelvételek, and Adások links in the mobile hamburger menu', () => {
    render(React.createElement(Navbar))

    const hamburger = screen.getByRole('button', { name: 'Menü megnyitása' })
    fireEvent.click(hamburger)

    const searchLink = screen.getByRole('link', { name: 'Keresés' })
    const mobileNav = searchLink.closest('nav')
    expect(mobileNav).not.toBeNull()

    const scoped = within(mobileNav as HTMLElement)
    const videosLink = scoped.getByRole('link', { name: 'Videók' })
    const lecturesLink = scoped.getByRole('link', {
      name: 'Előadásfelvételek',
    })
    const broadcastsLink = scoped.getByRole('link', { name: 'Adások' })

    const videosTarget = readLinkTarget(videosLink)
    expect(videosTarget.to).toBe('/videos')
    expect(videosTarget.search ?? {}).toEqual({})

    expect(readLinkTarget(lecturesLink)).toEqual({
      to: '/videos',
      search: { tags: ['Előadás'] },
    })

    expect(readLinkTarget(broadcastsLink)).toEqual({
      to: '/videos',
      search: { tags: ['BSTV adás'] },
    })
  })
})
