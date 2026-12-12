import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { postJson } from '#/lib/admin-api.ts'
import { parseVideoLink } from '#/lib/video-link.ts'
import { AdminPrimaryButton, AdminTextField } from '#/components/admin/form.tsx'
import {
  LoginRequiredBanner,
  ValidationProblems,
} from '#/components/admin/Alerts.tsx'

export const Route = createFileRoute('/admin/videos/new')({
  validateSearch: (search: Record<string, unknown>): { data?: string } => ({
    data: typeof search['data'] === 'string' ? search['data'] : undefined,
  }),
  component: NewVideoPage,
})

function NewVideoPage() {
  const navigate = useNavigate()
  const { data } = Route.useSearch()
  const link = parseVideoLink(data)
  const [title, setTitle] = useState(link?.title ?? '')
  const [busy, setBusy] = useState(false)
  const [problems, setProblems] = useState<string[]>([])
  const [loginUrl, setLoginUrl] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function submit() {
    setBusy(true)
    setProblems([])
    setErrorMessage(null)
    setLoginUrl(null)

    const result = await postJson<{ id: string }>('/api/admin/videos', {
      title,
      recordedAt: link?.recordedAt,
    })
    setBusy(false)
    if (result.ok) {
      await navigate({
        to: '/admin/videos/$id',
        params: { id: result.data.id },
        search: link === null ? {} : { data },
      })
      return
    }
    if (result.error.code === 'auth_required' && result.error.loginUrl) {
      setLoginUrl(result.error.loginUrl)
      return
    }
    if (result.error.problems !== undefined) {
      setProblems(result.error.problems)
      return
    }
    setErrorMessage(result.error.message)
  }

  return (
    <main className="w-full">
      <h1 className="mb-4 text-2xl font-bold text-(--bss-text)">Új videó</h1>
      {loginUrl !== null && <LoginRequiredBanner loginUrl={loginUrl} />}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-4"
      >
        <AdminTextField
          label="Cím"
          value={title}
          onChange={setTitle}
          required
          hint="A piszkozathoz csak a cím kötelező; a többi mezőt a szerkesztőben töltheted ki."
        />
        {problems.length > 0 && <ValidationProblems problems={problems} />}
        {errorMessage !== null && (
          <p role="alert" className="text-sm text-red-500">
            {errorMessage}
          </p>
        )}
        <div>
          <AdminPrimaryButton onClick={() => void submit()} disabled={busy}>
            {busy ? 'Mentés…' : 'Piszkozat létrehozása'}
          </AdminPrimaryButton>
        </div>
      </form>
    </main>
  )
}
