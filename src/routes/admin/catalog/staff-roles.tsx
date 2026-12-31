import { createFileRoute, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { getDefaultDb } from '#/server/auth/session-store.ts'
import { listStaffRolesWithUsage } from '#/server/catalog/staff-roles.ts'
import { leadershipFnMiddleware } from '#/server/pages/admin/access-fn.ts'
import { LoadingState } from '#/components/PageStates.tsx'
import { AdminPrimaryButton, AdminTextField } from '#/components/admin/form.tsx'
import {
  AdminLoadError,
  LoginRequiredBanner,
} from '#/components/admin/Alerts.tsx'
import { StaffRoleRow } from '#/components/admin/StaffRoleRow.tsx'
import type { StaffRoleRowData } from '#/components/admin/StaffRoleRow.tsx'
import { postJson } from '#/lib/admin-api.ts'

const loadRoleCatalog = createServerFn({ method: 'GET' })
  .middleware([leadershipFnMiddleware])
  .handler(async () => {
    const db = await getDefaultDb()
    return listStaffRolesWithUsage(db)
  })

export const Route = createFileRoute('/admin/catalog/staff-roles')({
  // `/admin` has already checked the session and put the viewer's level here.
  beforeLoad: ({ context }) => {
    if (context.adminViewer.level !== 'leadership') {
      throw redirect({ to: '/admin/videos' })
    }
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData({
      queryKey: ['admin-role-catalog'],
      queryFn: loadRoleCatalog,
    }),
  component: StaffRoleCatalogPage,
})

function StaffRoleCatalogPage() {
  const queryClient = useQueryClient()
  const catalogQuery = useQuery({
    queryKey: ['admin-role-catalog'],
    queryFn: loadRoleCatalog,
  })

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['admin-role-catalog'] })
  }

  return (
    <main className="w-full">
      <h1 className="mb-4 text-2xl font-bold text-(--bss-text)">
        Stábszerepek
      </h1>
      <NewRoleForm onCreated={refresh} />
      {catalogQuery.isPending && <LoadingState />}
      {catalogQuery.isError && (
        <AdminLoadError
          error={catalogQuery.error}
          label="Hiba történt a stábszerepek betöltése közben. Próbáld újra később."
        />
      )}
      {catalogQuery.isSuccess && (
        <RoleList roles={catalogQuery.data} onChanged={refresh} />
      )}
    </main>
  )
}

function RoleList({
  roles,
  onChanged,
}: {
  roles: StaffRoleRowData[]
  onChanged: () => void
}) {
  const [order, setOrder] = useState<string[]>(() =>
    [...roles]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((role) => role.id),
  )
  const [savingOrder, setSavingOrder] = useState(false)
  const [orderProblems, setOrderProblems] = useState<string[]>([])
  const [orderLoginUrl, setOrderLoginUrl] = useState<string | null>(null)

  if (roles.length === 0) {
    return (
      <p className="py-[4dvh] text-center text-(--bss-text-secondary)">
        Még nincs stábszerep a katalógusban.
      </p>
    )
  }

  const byId = new Map(roles.map((role) => [role.id, role]))
  const savedOrder = [...roles]
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((role) => role.id)
  const ordered = order.filter((id) => byId.has(id))
  // New roles that are not yet in the order:
  for (const role of [...roles].sort(
    (a, b) => a.displayOrder - b.displayOrder,
  )) {
    if (!ordered.includes(role.id)) ordered.push(role.id)
  }
  const orderChanged = JSON.stringify(savedOrder) !== JSON.stringify(ordered)

  function move(index: number, delta: number) {
    const next = [...ordered]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    setOrder(next)
  }

  async function saveOrder() {
    setSavingOrder(true)
    setOrderProblems([])
    setOrderLoginUrl(null)
    const result = await postJson('/api/admin/staff-roles/reorder', {
      orderedRoleIds: ordered,
    })
    setSavingOrder(false)
    if (!result.ok) {
      if (result.error.code === 'auth_required' && result.error.loginUrl) {
        setOrderLoginUrl(result.error.loginUrl)
        return
      }
      setOrderProblems(result.error.problems ?? [result.error.message])
      return
    }
    onChanged()
  }

  return (
    <>
      <ol className="list-none">
        {ordered.map((roleId, index) => (
          <StaffRoleRow
            key={roleId}
            role={byId.get(roleId)!}
            index={index}
            total={ordered.length}
            onMove={(delta) => move(index, delta)}
            onChanged={() => {
              setOrder(ordered)
              onChanged()
            }}
          />
        ))}
      </ol>
      <div className="mt-4 flex items-center gap-3">
        <AdminPrimaryButton
          onClick={() => void saveOrder()}
          disabled={!orderChanged || savingOrder}
        >
          {savingOrder ? 'Mentés…' : 'Sorrend mentése'}
        </AdminPrimaryButton>
        {orderChanged && (
          <span className="text-xs text-red-500">
            A megjelenítési sorrend módosult.
          </span>
        )}
      </div>
      {orderLoginUrl !== null && (
        <div className="mt-2">
          <LoginRequiredBanner loginUrl={orderLoginUrl} />
        </div>
      )}
      {orderProblems.length > 0 && (
        <ul
          role="alert"
          className="mt-2 list-inside list-disc text-sm text-red-500"
        >
          {orderProblems.map((problem, index) => (
            <li key={index}>{problem}</li>
          ))}
        </ul>
      )}
    </>
  )
}

function NewRoleForm({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [problems, setProblems] = useState<string[]>([])
  const [loginUrl, setLoginUrl] = useState<string | null>(null)

  async function submit() {
    setBusy(true)
    setProblems([])
    setLoginUrl(null)
    const result = await postJson('/api/admin/staff-roles', { name })
    setBusy(false)
    if (result.ok) {
      setName('')
      onCreated()
      return
    }
    if (result.error.code === 'auth_required' && result.error.loginUrl) {
      setLoginUrl(result.error.loginUrl)
      return
    }
    setProblems(result.error.problems ?? [result.error.message])
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
      className="mb-6 rounded border border-(--nav-border-b) p-4"
    >
      <div className="flex flex-wrap items-end gap-3">
        <AdminTextField
          label="Új stábszerep neve"
          value={name}
          onChange={setName}
          required
          maxLength={64}
        />
        <AdminPrimaryButton onClick={() => void submit()} disabled={busy}>
          Létrehozás
        </AdminPrimaryButton>
      </div>
      {loginUrl !== null && (
        <div className="mt-2">
          <LoginRequiredBanner loginUrl={loginUrl} />
        </div>
      )}
      {problems.length > 0 && (
        <ul role="alert" className="list-inside list-disc text-sm text-red-500">
          {problems.map((problem, index) => (
            <li key={index}>{problem}</li>
          ))}
        </ul>
      )}
    </form>
  )
}
