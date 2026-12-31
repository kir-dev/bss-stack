// @vitest-environment jsdom

import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import Navbar from '#/components/Navbar.tsx'
import SearchBox from '#/components/SearchBox.tsx'

interface MockLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  to?: string
  search?: unknown
  params?: unknown
}

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    search: _search,
    params: _params,
    children,
    ...rest
  }: MockLinkProps) =>
    React.createElement(
      'a',
      { href: typeof to === 'string' ? to : '#', ...rest },
      children,
    ),
  useLocation: () => ({
    pathname: '/',
    searchStr: '',
    href: '/',
  }),
  useNavigate: () => vi.fn(),
}))

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: undefined }),
}))

vi.mock('#/server/pages/viewer-fn.ts', () => ({
  fetchViewerState: vi.fn(),
}))

vi.mock('#/server/pages/live-badge-fn.ts', () => ({
  fetchLiveBadge: vi.fn(),
}))

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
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
})

describe('Navbar reszponzív elrendezés', () => {
  it('az asztali navigációs linkek csak xl törésponttól látszanak', () => {
    render(React.createElement(Navbar))

    const videosLink = screen.getByRole('link', { name: 'Videók' })
    const eventsLink = screen.getByRole('link', { name: 'Események' })
    const desktopNav = videosLink.closest('nav')

    expect(desktopNav).not.toBeNull()
    expect(desktopNav?.contains(eventsLink)).toBe(true)
    expect(desktopNav?.classList.contains('hidden')).toBe(true)
    expect(desktopNav?.classList.contains('xl:block')).toBe(true)
    expect(desktopNav?.classList.contains('lg:block')).toBe(false)
  })

  it('a hamburger gomb és a mobil fiók xl alatt látszik', () => {
    render(React.createElement(Navbar))

    const menuButton = screen.getByRole('button', { name: 'Menü megnyitása' })
    expect(menuButton.classList.contains('xl:hidden')).toBe(true)
    expect(menuButton.classList.contains('lg:hidden')).toBe(false)

    fireEvent.click(menuButton)

    const searchLink = screen.getByRole('link', { name: 'Keresés' })
    const mobileDrawer = searchLink.closest('nav')
    expect(mobileDrawer).not.toBeNull()
    expect(mobileDrawer?.classList.contains('xl:hidden')).toBe(true)
    expect(mobileDrawer?.classList.contains('lg:hidden')).toBe(false)
  })

  it('a Belépés gomb nem zsugorodhat és nem törhet több sorba', () => {
    render(React.createElement(Navbar))

    const loginLink = screen.getByRole('link', { name: 'Belépés' })
    expect(loginLink.classList.contains('shrink-0')).toBe(true)
    expect(loginLink.classList.contains('whitespace-nowrap')).toBe(true)
  })

  it('a keresőmező fix szélességek helyett CSS clamp() szélességet használ', () => {
    render(React.createElement(SearchBox))

    const searchInput = screen.getByRole('combobox', { name: 'Keresés' })
    const classes = Array.from(searchInput.classList)

    expect(
      classes.some((token) =>
        /^(?:[a-z0-9-]+:)*w-\[clamp\(.+\)\]$/.test(token),
      ),
    ).toBe(true)
    expect(classes).not.toContain('w-40')
    expect(classes).not.toContain('lg:w-56')
  })

  it('a fő navigációs sáv min-w-0, a jobb oldali vezérlők konténere pedig shrink-0 osztályú', () => {
    render(React.createElement(Navbar))

    const mainNav = screen.getByRole('navigation', { name: 'Fő navigáció' })
    expect(mainNav.classList.contains('min-w-0')).toBe(true)

    const loginLink = screen.getByRole('link', { name: 'Belépés' })
    const rightControls = Array.from(mainNav.children).find((child) =>
      child.contains(loginLink),
    )

    expect(rightControls).toBeDefined()
    expect(rightControls?.classList.contains('shrink-0')).toBe(true)
  })
})
