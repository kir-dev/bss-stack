'use client'

import { useState } from 'react'
import { MEMBER_INTRODUCTION_MAX_LENGTH } from '#/lib/member-profile.ts'

export interface MemberIntroductionSectionProps {
  introduction: string | null
  canEdit: boolean
  onSave: (
    nextIntroduction: string,
  ) => Promise<
    { ok: true; introduction: string | null } | { ok: false; message: string }
  >
}

export function MemberIntroductionSection({
  introduction,
  canEdit,
  onSave,
}: MemberIntroductionSectionProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(introduction ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (introduction === null && !canEdit) {
    return null
  }

  async function handleSave() {
    if (saving) {
      return
    }
    setSaving(true)
    setError(null)
    try {
      const result = await onSave(draft)
      if (result.ok) {
        setEditing(false)
      } else {
        setError(result.message)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold text-(--members-data-category)">
          Bemutatkozás
        </span>
        {canEdit && !editing && (
          <button
            type="button"
            onClick={() => {
              setDraft(introduction ?? '')
              setError(null)
              setEditing(true)
            }}
            className="ctrl-btn rounded border border-(--nav-border-b) px-2.5 py-0.5 text-sm font-semibold text-(--bss-text)"
          >
            Szerkesztés
          </button>
        )}
      </div>

      {editing ? (
        <div>
          <textarea
            aria-label="Bemutatkozás"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={MEMBER_INTRODUCTION_MAX_LENGTH}
            rows={5}
            disabled={saving}
            className="mt-2 w-full max-w-2xl rounded border border-(--nav-border-b) bg-(--nav-search-bg) p-2.5 text-base text-(--bss-text) outline-none focus:border-(--orange)"
          />
          {error !== null && (
            <p role="alert" className="mt-1 text-sm text-red-500">
              {error}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="solid-btn bg-(--orange) px-4 py-1.5 text-sm font-bold text-white disabled:opacity-50"
            >
              Mentés
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setDraft(introduction ?? '')
                setError(null)
                setEditing(false)
              }}
              className="ctrl-btn rounded border border-(--nav-border-b) px-4 py-1.5 text-sm font-semibold text-(--bss-text)"
            >
              Vissza
            </button>
          </div>
        </div>
      ) : introduction !== null ? (
        <p className="mt-1 whitespace-pre-line text-(--members-data)">
          {introduction}
        </p>
      ) : (
        <p className="mt-1 text-base italic text-(--bss-text-secondary)">
          Még nincs bemutatkozás.
        </p>
      )}
    </div>
  )
}
