// @vitest-environment jsdom
import React from 'react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import {
  buildRoleSearchQuery,
  parseRoleSearchQuery,
} from '#/lib/search-query.ts'
import { StaffRoleRow } from '#/components/admin/StaffRoleRow.tsx'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    search,
    children,
    className,
  }: {
    to?: string
    search?: unknown
    children?: ReactNode
    className?: string
  }) =>
    React.createElement(
      'a',
      {
        href: typeof to === 'string' ? to : '#',
        'data-to': to,
        'data-search':
          search === undefined ? undefined : JSON.stringify(search),
        className,
      },
      children,
    ),
}))

afterEach(() => {
  cleanup()
})

describe('parseRoleSearchQuery', () => {
  it('parses a simple szerep:<role> query', () => {
    expect(parseRoleSearchQuery('szerep:Operatőr')).toBe('Operatőr')
  })

  it('matches the szerep prefix case-insensitively and trims whitespace', () => {
    expect(parseRoleSearchQuery('SZEREP: Technikai rendező ')).toBe(
      'Technikai rendező',
    )
  })

  it('unwraps double-quoted role names', () => {
    expect(parseRoleSearchQuery('szerep:"Hangmérnök"')).toBe('Hangmérnök')
  })

  it('returns null for empty, missing, or non-role queries', () => {
    expect(parseRoleSearchQuery('szerep:')).toBeNull()
    expect(parseRoleSearchQuery('szerep:   ')).toBeNull()
    expect(parseRoleSearchQuery('szerep:""')).toBeNull()
    expect(parseRoleSearchQuery('Operatőr')).toBeNull()
    expect(parseRoleSearchQuery('')).toBeNull()
  })
})

describe('buildRoleSearchQuery', () => {
  it('builds szerep:<role> from a role name', () => {
    expect(buildRoleSearchQuery('Operatőr')).toBe('szerep:Operatőr')
  })

  it('trims surrounding whitespace around the role name', () => {
    expect(buildRoleSearchQuery(' Technikai rendező ')).toBe(
      'szerep:Technikai rendező',
    )
  })
})

describe('StaffRoleRow', () => {
  function renderRow(
    overrides: Partial<{
      id: string
      name: string
      displayOrder: number
      videoCount: number
      eventCount: number
    }> = {},
    options: { index?: number; total?: number } = {},
  ) {
    const role = {
      id: 'role-1',
      name: 'Operatőr',
      displayOrder: 1,
      videoCount: 0,
      eventCount: 0,
      ...overrides,
    }
    return render(
      React.createElement(
        'ol',
        null,
        React.createElement(StaffRoleRow, {
          role,
          index: options.index ?? 1,
          total: options.total ?? 3,
          onMove: vi.fn(),
          onChanged: vi.fn(),
        }),
      ),
    )
  }

  it('hides Összevonás and renders Keresés link plus standard row actions', () => {
    renderRow()

    expect(screen.queryByRole('button', { name: /összevonás/i })).toBeNull()
    expect(screen.queryByText(/összevonás/i)).toBeNull()

    const searchLink = screen.getByRole('link', { name: 'Keresés' })
    expect(searchLink.getAttribute('data-to')).toBe('/search')
    expect(searchLink.getAttribute('data-search')).toBe(
      '{"q":"szerep:Operatőr"}',
    )

    expect(screen.getByRole('button', { name: 'Átnevezés' })).toBeDefined()
    const deleteButton = screen.getByRole('button', {
      name: 'Törlés',
    })
    expect(deleteButton.hasAttribute('disabled')).toBe(false)
    expect(screen.getByRole('button', { name: 'Feljebb' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Lejjebb' })).toBeDefined()
  })

  it('builds the Keresés link query with multi-word role names', () => {
    renderRow({ name: 'Technikai rendező' })

    const searchLink = screen.getByRole('link', { name: 'Keresés' })
    expect(searchLink.getAttribute('data-to')).toBe('/search')
    expect(searchLink.getAttribute('data-search')).toBe(
      '{"q":"szerep:Technikai rendező"}',
    )
  })

  it('disables Törlés when role is in use and omits összevonható from its tooltip', () => {
    renderRow({ videoCount: 4, eventCount: 0 })

    const deleteButton = screen.getByRole('button', {
      name: 'Törlés',
    })
    expect(deleteButton.hasAttribute('disabled')).toBe(true)

    const tooltip = screen.getByRole('tooltip')
    expect(tooltip.textContent.trim()).not.toBe('')
    expect(tooltip.textContent).not.toMatch(/összevonható/i)
    expect(screen.queryByText(/összevonás/i)).toBeNull()
  })

  it('also disables Törlés when role is used only on events', () => {
    renderRow({ videoCount: 0, eventCount: 2 })

    const deleteButton = screen.getByRole('button', {
      name: 'Törlés',
    })
    expect(deleteButton.hasAttribute('disabled')).toBe(true)

    const tooltip = screen.getByRole('tooltip')
    expect(tooltip.textContent).not.toMatch(/összevonható/i)
  })
})
