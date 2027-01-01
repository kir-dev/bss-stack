// @vitest-environment jsdom

import React from 'react'
import type { AnchorHTMLAttributes, ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import {
  BACKSTAGE_MEMBER_BASE_URL,
  MEMBER_INTRODUCTION_MAX_LENGTH,
  backstageMemberUrl,
  canEditMemberIntroduction,
} from '#/lib/member-profile.ts'
import { MemberIntroductionSection } from '#/components/MemberIntroductionSection.tsx'
import UserMenu from '#/components/UserMenu.tsx'
import type { ViewerStateDto } from '#/server/pages/viewer-fn.ts'

vi.mock('@tanstack/react-router', async () => {
  const { createElement } = await import('react')
  return {
    Link: ({
      to,
      params,
      children,
      ...rest
    }: {
      to: string
      params?: Record<string, string>
      children?: ReactNode
    } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) =>
      createElement(
        'a',
        {
          href: to,
          'data-to': to,
          ...(params !== undefined
            ? { 'data-params': JSON.stringify(params) }
            : {}),
          ...rest,
        },
        children,
      ),
    useLocation: () => ({ href: '/' }),
  }
})

type SaveResult =
  { ok: true; introduction: string | null } | { ok: false; message: string }

function makeViewer(overrides: Partial<ViewerStateDto> = {}): ViewerStateDto {
  return {
    level: 'member',
    sub: 'uuid-123',
    username: 'tag-dev',
    loggedIn: true,
    displayName: 'Teszt Tag',
    avatarUrl: null,
    canAccessAdmin: true,
    authschLoginEnabled: false,
    ...overrides,
  }
}

afterEach(() => {
  cleanup()
})

describe('member-profile helpers', () => {
  it('exports Backstage base URL and introduction max length constants', () => {
    expect(BACKSTAGE_MEMBER_BASE_URL).toBe(
      'https://backstage.bsstudio.hu/members',
    )
    expect(MEMBER_INTRODUCTION_MAX_LENGTH).toBe(10_000)
  })

  it('builds encoded Backstage member URLs', () => {
    expect(backstageMemberUrl('uuid-123')).toBe(
      'https://backstage.bsstudio.hu/members/uuid-123',
    )
    expect(backstageMemberUrl('a/b?c#d')).toBe(
      'https://backstage.bsstudio.hu/members/a%2Fb%3Fc%23d',
    )
  })

  it('evaluates member introduction edit permissions by viewer level and sub', () => {
    expect(
      canEditMemberIntroduction({ level: 'anonymous', sub: null }, 'uuid-123'),
    ).toBe(false)
    expect(
      canEditMemberIntroduction(
        { level: 'anonymous', sub: 'uuid-123' },
        'uuid-123',
      ),
    ).toBe(false)

    expect(
      canEditMemberIntroduction(
        { level: 'schonherz', sub: 'uuid-123' },
        'uuid-123',
      ),
    ).toBe(false)
    expect(
      canEditMemberIntroduction(
        { level: 'schonherz', sub: 'other-sub' },
        'uuid-123',
      ),
    ).toBe(false)

    expect(
      canEditMemberIntroduction(
        { level: 'member', sub: 'uuid-123' },
        'uuid-123',
      ),
    ).toBe(true)
    expect(
      canEditMemberIntroduction(
        { level: 'member', sub: 'other-sub' },
        'uuid-123',
      ),
    ).toBe(false)
    expect(
      canEditMemberIntroduction({ level: 'member', sub: null }, 'uuid-123'),
    ).toBe(false)

    expect(
      canEditMemberIntroduction(
        { level: 'leadership', sub: 'uuid-123' },
        'uuid-123',
      ),
    ).toBe(true)
    expect(
      canEditMemberIntroduction(
        { level: 'leadership', sub: 'leader-sub' },
        'uuid-123',
      ),
    ).toBe(true)
  })
})

describe('UserMenu member profile links', () => {
  it.each(['member', 'leadership'] as const)(
    'shows Profil and Backstage links for %s viewer',
    (level) => {
      render(
        React.createElement(UserMenu, {
          viewer: makeViewer({
            level,
            sub: 'uuid-123',
            username: 'tag-dev',
          }),
        }),
      )

      fireEvent.click(screen.getByRole('button', { name: /Profilmenü/ }))

      const profileItem = screen.getByRole('menuitem', { name: 'Profil' })
      expect(profileItem.getAttribute('data-to')).toBe('/members/$slug')
      expect(profileItem.getAttribute('data-params')).toBe(
        JSON.stringify({ slug: 'tag-dev' }),
      )

      const backstageItem = screen.getByRole('menuitem', { name: 'Backstage' })
      expect(backstageItem.getAttribute('href')).toBe(
        'https://backstage.bsstudio.hu/members/uuid-123',
      )
      expect(backstageItem.getAttribute('target')).toBe('_blank')
      expect(backstageItem.getAttribute('rel')).toBe('noreferrer')
    },
  )

  it('falls back to sub for Profil slug when username is null', () => {
    render(
      React.createElement(UserMenu, {
        viewer: makeViewer({
          level: 'member',
          sub: 'uuid-123',
          username: null,
        }),
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: /Profilmenü/ }))

    const profileItem = screen.getByRole('menuitem', { name: 'Profil' })
    expect(profileItem.getAttribute('data-to')).toBe('/members/$slug')
    expect(profileItem.getAttribute('data-params')).toBe(
      JSON.stringify({ slug: 'uuid-123' }),
    )
  })

  it('does not render Profil or Backstage for schonherz viewer', () => {
    render(
      React.createElement(UserMenu, {
        viewer: makeViewer({
          level: 'schonherz',
          sub: 'uuid-123',
          username: 'sch-dev',
          canAccessAdmin: false,
        }),
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: /Profilmenü/ }))

    expect(screen.queryByRole('menuitem', { name: 'Profil' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Backstage' })).toBeNull()
    expect(screen.getByRole('menuitem', { name: 'Kilépés' })).toBeTruthy()
  })
})

describe('MemberIntroductionSection', () => {
  it('renders nothing when introduction is null and canEdit is false', () => {
    const onSave = vi.fn<(nextIntroduction: string) => Promise<SaveResult>>()
    const { container } = render(
      React.createElement(MemberIntroductionSection, {
        introduction: null,
        canEdit: false,
        onSave,
      }),
    )

    expect(container.innerHTML).toBe('')
  })

  it('renders Bemutatkozás and text without Szerkesztés button when canEdit is false', () => {
    const onSave = vi.fn<(nextIntroduction: string) => Promise<SaveResult>>()
    render(
      React.createElement(MemberIntroductionSection, {
        introduction: 'Szia!',
        canEdit: false,
        onSave,
      }),
    )

    expect(screen.getByText('Bemutatkozás')).toBeTruthy()
    expect(screen.getByText('Szia!')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Szerkesztés' })).toBeNull()
  })

  it('renders Bemutatkozás and Szerkesztés inside a flex-wrap header even when introduction is null', () => {
    const onSave = vi.fn<(nextIntroduction: string) => Promise<SaveResult>>()
    render(
      React.createElement(MemberIntroductionSection, {
        introduction: null,
        canEdit: true,
        onSave,
      }),
    )

    const heading = screen.getByText('Bemutatkozás')
    const editButton = screen.getByRole('button', { name: 'Szerkesztés' })
    const header = heading.closest('.flex-wrap')

    expect(header).not.toBeNull()
    expect(header?.contains(editButton)).toBe(true)
  })

  it('opens edit mode on Szerkesztés click with textarea, Mentés, and Vissza', () => {
    const onSave = vi.fn<(nextIntroduction: string) => Promise<SaveResult>>()
    render(
      React.createElement(MemberIntroductionSection, {
        introduction: 'Szia!',
        canEdit: true,
        onSave,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Szerkesztés' }))

    const textarea = screen.getByRole('textbox')
    expect(textarea.tagName).toBe('TEXTAREA')
    expect(screen.getByRole('button', { name: 'Mentés' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Vissza' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Szerkesztés' })).toBeNull()
  })

  it('cancels edits on Vissza without calling onSave and preserves original text', () => {
    const onSave = vi.fn<(nextIntroduction: string) => Promise<SaveResult>>()
    render(
      React.createElement(MemberIntroductionSection, {
        introduction: 'Szia!',
        canEdit: true,
        onSave,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Szerkesztés' }))
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Elvetett szöveg' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Vissza' }))

    expect(onSave).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByText('Szia!')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Szerkesztés' })).toBeTruthy()
  })

  it('calls onSave and exits edit mode on successful save', async () => {
    const onSave = vi
      .fn<(nextIntroduction: string) => Promise<SaveResult>>()
      .mockResolvedValue({ ok: true, introduction: 'Új bemutatkozás' })

    render(
      React.createElement(MemberIntroductionSection, {
        introduction: 'Szia!',
        canEdit: true,
        onSave,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Szerkesztés' }))
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Új bemutatkozás' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Mentés' }))

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).toBeNull()
    })

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith('Új bemutatkozás')
    expect(screen.getByRole('button', { name: 'Szerkesztés' })).toBeTruthy()
  })

  it('stays in edit mode and shows alert error when onSave fails', async () => {
    const onSave = vi
      .fn<(nextIntroduction: string) => Promise<SaveResult>>()
      .mockResolvedValue({ ok: false, message: 'Hiba' })

    render(
      React.createElement(MemberIntroductionSection, {
        introduction: 'Szia!',
        canEdit: true,
        onSave,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Szerkesztés' }))
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Új bemutatkozás' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Mentés' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Hiba')
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith('Új bemutatkozás')
    expect(screen.getByRole('textbox')).toBeTruthy()
  })
})
