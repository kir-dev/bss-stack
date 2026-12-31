'use client'

import { useEffect, useRef, useState } from 'react'
import ThemeToggle from '#/components/ThemeToggle.tsx'
import SearchBox from '#/components/SearchBox.tsx'
import UserMenu from '#/components/UserMenu.tsx'
import { Link, useLocation } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { fetchViewerState } from '#/server/pages/viewer-fn.ts'
import { fetchLiveBadge } from '#/server/pages/live-badge-fn.ts'
import type { LiveBadgeDto } from '#/server/pages/live-badge-fn.ts'
import { formatTimeHu } from '#/lib/format-date.ts'
import { liveRefetchInterval } from '#/lib/live-refetch.ts'
import { VIDEO_DROPDOWN_ITEMS } from '#/lib/video-categories.ts'

const NAV_LINKS = [
  { to: '/events', label: 'Események' },
  { to: '/members', label: 'Tagok' },
  { href: 'https://tanfolyam.bsstudio.hu/', label: 'Tanfolyamok' },
  { to: '/about', label: 'Mivel foglalkozunk?' },
  { to: '/contact', label: 'Kapcsolat' },
] as const

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()
  const viewerQuery = useQuery({
    queryKey: ['viewer'],
    queryFn: fetchViewerState,
    staleTime: 60_000,
  })
  const viewer = viewerQuery.data
  const liveBadgeQuery = useQuery({
    queryKey: ['live-badge'],
    queryFn: fetchLiveBadge,
    refetchInterval: (query) => {
      const badge = query.state.data
      return liveRefetchInterval(
        badge?.status === 'upcoming' ? badge.startsAtIso : null,
      )
    },
  })
  const liveBadge = liveBadgeLabel(liveBadgeQuery.data)

  // Close the mobile menu on route change.
  useEffect(() => {
    setMenuOpen(false)
  }, [location.href])

  return (
    <header className="sticky top-0 z-50 bg-(--nav-bg) text-(--bss-text) shadow-[0_2px_2px_rgba(0,0,0,0.2)]">
      <nav
        className="site-width flex min-w-0 items-center gap-2 py-[1dvh] sm:gap-3 xl:gap-4"
        aria-label="Fő navigáció"
      >
        <Link
          to="/"
          className="relative shrink-0 transition-transform hover:scale-105 active:scale-95"
          aria-label={
            liveBadge === null ? 'Főoldal' : `Főoldal – adás: ${liveBadge}`
          }
        >
          <img
            src="/bss-navbar-logo.svg"
            alt="Budavári Schönherz Stúdió"
            width={123}
            height={37}
            className="h-7 w-auto sm:h-8 xl:h-[37px]"
          />
          {liveBadge !== null && (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-5 rounded-full bg-red-600 px-1.5 py-px text-[10px] leading-tight font-bold whitespace-nowrap text-white shadow-sm"
            >
              {liveBadge}
            </span>
          )}
        </Link>

        <nav className="hidden min-w-0 flex-1 xl:block">
          <div className="flex items-center gap-[clamp(0.75rem,1.1vw,1.5rem)] text-sm *:font-bold *:whitespace-nowrap 2xl:text-base">
            <VideosDropdown />
            {NAV_LINKS.map((item) => (
              <NavLink key={item.label} item={item} className="nav-link" />
            ))}
          </div>
        </nav>

        <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-3 xl:gap-4">
          <div>
            <ThemeToggle />
          </div>
          <div className="hidden sm:block">
            <SearchBox />
          </div>
          {viewer !== undefined && viewer.loggedIn ? (
            <UserMenu viewer={viewer} />
          ) : (
            <LoginButton />
          )}
          <button
            type="button"
            className="icon-btn shrink-0 p-1.5 xl:hidden"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Menü bezárása' : 'Menü megnyitása'}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              {menuOpen ? (
                <path d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 5.7 18.3 4.3 16.9 9.2 12 4.3 7.1 5.7 5.7l4.9 4.9 6.3-6.3z" />
              ) : (
                <path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z" />
              )}
            </svg>
          </button>
        </div>
      </nav>

      {menuOpen && (
        <nav className="border-t border-(--nav-border-b) bg-(--nav-bg) xl:hidden">
          <div className="site-width flex flex-col gap-1 py-3">
            {VIDEO_DROPDOWN_ITEMS.map((item) => (
              <Link
                key={item.label}
                to="/videos"
                search={item.tags === undefined ? {} : { tags: [...item.tags] }}
                onClick={() => setMenuOpen(false)}
                className={
                  item.tags === undefined
                    ? 'nav-link py-2 font-bold'
                    : 'nav-link py-1.5 pl-4 text-sm font-bold text-(--bss-text-secondary)'
                }
              >
                {item.label}
              </Link>
            ))}
            {NAV_LINKS.map((item) => (
              <NavLink
                key={item.label}
                item={item}
                className="nav-link py-2 font-bold"
              />
            ))}
            <Link
              to="/search"
              search={{ q: '', tab: 'all' }}
              className="nav-link py-2 font-bold"
            >
              Keresés
            </Link>
          </div>
        </nav>
      )}
    </header>
  )
}

/** Logo badge text: `ÉLŐ` while on air, `Hamarosan - 19:00` before a scheduled live. */
function liveBadgeLabel(badge: LiveBadgeDto | undefined): string | null {
  if (badge === undefined || badge.status === 'none') {
    return null
  }
  if (badge.status === 'live') {
    return 'ÉLŐ'
  }
  return `Hamarosan - ${formatTimeHu(new Date(badge.startsAtIso))}`
}

/** Desktop dropdown for the video categories (Videók, Előadásfelvételek, Adások). */
function VideosDropdown() {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const location = useLocation()
  const active = location.pathname.startsWith('/videos')

  // Close the menu on route change.
  useEffect(() => {
    setOpen(false)
  }, [location.href])

  useEffect(() => {
    if (!open) {
      return
    }
    function onPointerDown(event: MouseEvent) {
      if (
        containerRef.current !== null &&
        event.target instanceof Node &&
        containerRef.current.contains(event.target)
      ) {
        return
      }
      setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`nav-link gap-1 font-bold ${active ? 'text-(--orange)' : ''}`}
      >
        Videók
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <path d="M12 15.5 5.5 9l1.4-1.4L12 12.7l5.1-5.1L18.5 9z" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Videók kategória"
          className="absolute top-full left-0 z-50 mt-2 w-48 border border-(--nav-border-b) bg-(--popover-bg) shadow-[0_8px_24px_rgba(0,0,0,0.28)]"
        >
          {VIDEO_DROPDOWN_ITEMS.map((item) => (
            <Link
              key={item.label}
              to="/videos"
              search={item.tags === undefined ? {} : { tags: [...item.tags] }}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block w-full px-3 py-2 text-left text-sm font-bold text-(--bss-text-secondary) hover:bg-(--nav-search-bg) hover:text-(--orange)"
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

/** Internal links highlight when active; external ones open the target directly. */
function NavLink({
  item,
  className,
}: {
  item: (typeof NAV_LINKS)[number]
  className: string
}) {
  const location = useLocation()
  if ('href' in item) {
    return (
      <a href={item.href} className={className}>
        {item.label}
      </a>
    )
  }
  const active = location.pathname.startsWith(item.to)
  return (
    <Link
      aria-current={active ? 'page' : undefined}
      className={`${className} ${active ? 'text-(--orange)' : ''}`}
      to={item.to}
    >
      {item.label}
    </Link>
  )
}

/** Opens the login page, returning to the current page afterwards. */
function LoginButton() {
  const location = useLocation()
  return (
    <Link
      to="/login"
      search={{ returnTo: `${location.pathname}${location.searchStr}` }}
      className="nav-link shrink-0 text-sm font-bold whitespace-nowrap text-(--orange) sm:text-base"
    >
      Belépés
    </Link>
  )
}
