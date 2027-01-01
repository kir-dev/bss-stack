import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import {
  AdminPrimaryButton,
  AdminSecondaryButton,
  AdminTextField,
} from '#/components/admin/form.tsx'
import { FormMessage } from '#/components/admin/Alerts.tsx'
import { postJson } from '#/lib/admin-api.ts'
import { buildRoleSearchQuery } from '#/lib/search-query.ts'

export interface StaffRoleRowData {
  id: string
  name: string
  displayOrder: number
  videoCount: number
  eventCount: number
}

export function StaffRoleRow({
  role,
  index,
  total,
  onMove,
  onChanged,
}: {
  role: StaffRoleRowData
  index: number
  total: number
  onMove: (delta: number) => void
  onChanged: () => void
}) {
  const [renaming, setRenaming] = useState(false)
  const [newName, setNewName] = useState(role.name)
  const [busy, setBusy] = useState(false)
  const [problems, setProblems] = useState<string[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const inUse = role.videoCount > 0 || role.eventCount > 0

  async function act(url: string, body: Record<string, unknown>) {
    setBusy(true)
    setProblems([])
    setMessage(null)
    const result = await postJson(url, body)
    setBusy(false)
    if (result.ok) {
      setRenaming(false)
      onChanged()
      return true
    }
    setProblems(result.error.problems ?? [result.error.message])
    return false
  }

  return (
    <li className="border-b border-(--nav-border-b)/50 py-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-1 font-bold">
          <button
            type="button"
            aria-label="Feljebb"
            disabled={index === 0 || busy}
            onClick={() => onMove(-1)}
            className="px-1 disabled:opacity-30"
          >
            ↑
          </button>
          <button
            type="button"
            aria-label="Lejjebb"
            disabled={index === total - 1 || busy}
            onClick={() => onMove(1)}
            className="px-1 disabled:opacity-30"
          >
            ↓
          </button>
          {index + 1}. {role.name}
        </span>
        <span className="text-xs text-(--bss-text-secondary)">
          {role.videoCount} videón
          {role.eventCount > 0 ? `, ${role.eventCount} eseményen` : ''}{' '}
          használva
        </span>
        <span className="flex-1" />
        <Link
          to="/search"
          search={{ q: buildRoleSearchQuery(role.name) }}
          className="ctrl-btn rounded border border-(--nav-border-b) px-3 py-1.5 text-sm text-(--bss-text)"
        >
          Keresés
        </Link>
        <AdminSecondaryButton onClick={() => setRenaming((value) => !value)}>
          Átnevezés
        </AdminSecondaryButton>
        <span
          className="group relative"
          tabIndex={inUse ? 0 : undefined}
          aria-describedby={inUse ? `delete-tooltip-${role.id}` : undefined}
        >
          <AdminSecondaryButton
            disabled={inUse}
            confirm={`Biztosan törlöd „${role.name}" stábszerepet?`}
            onClick={() =>
              void act(`/api/admin/staff-roles/${role.id}/delete`, {})
            }
          >
            Törlés
          </AdminSecondaryButton>
          {inUse && (
            <span
              id={`delete-tooltip-${role.id}`}
              role="tooltip"
              className="pointer-events-none absolute right-0 bottom-full z-10 mb-2 w-max max-w-64 rounded bg-black/90 px-2 py-1 text-xs text-white opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus:opacity-100"
            >
              Használatban van, nem törölhető.
            </span>
          )}
        </span>
      </div>

      {renaming && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <AdminTextField
            label="Új név"
            value={newName}
            onChange={setNewName}
            maxLength={64}
          />
          <AdminPrimaryButton
            disabled={busy || newName.trim() === ''}
            onClick={() =>
              void act(`/api/admin/staff-roles/${role.id}/rename`, {
                name: newName,
              })
            }
          >
            Mentés
          </AdminPrimaryButton>
        </div>
      )}

      {problems.length > 0 && (
        <ul role="alert" className="list-inside list-disc text-sm text-red-500">
          {problems.map((problem, i) => (
            <li key={i}>{problem}</li>
          ))}
        </ul>
      )}
      {message !== null && <FormMessage>{message}</FormMessage>}
    </li>
  )
}
