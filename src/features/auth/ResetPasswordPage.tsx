import { FormEvent, useState } from 'react'
import { passwords } from '../../api/endpoints'
import { Button, Card, ErrorBox, Input, Label } from '../../components/ui'

/** Public page for the one-time link an administrator sends (/reset-password#uid=...&token=...). */
export function ResetPasswordPage() {
  const hash = new URLSearchParams(window.location.hash.slice(1))
  const uid = hash.get('uid') ?? ''
  const token = hash.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password !== confirm) return setError('The passwords do not match.')
    setBusy(true); setError(null)
    try { await passwords.confirmReset({ uid, token, password }); setDone(true); window.history.replaceState(null, '', '/reset-password') } catch (err: any) { setError(err.message); setBusy(false) }
  }
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md !rounded-3xl !p-6">
        <h1 className="mb-1 text-lg font-bold text-slate-900">Choose a new password</h1>
        {!done && (!uid || !token) ? <ErrorBox error="This password link is incomplete. Ask your administrator for a new one." /> : done ? (
          <div className="space-y-3 text-sm"><p className="rounded-xl bg-emerald-50 p-3 text-emerald-800">Your password was changed.</p><Button className="w-full" onClick={() => window.location.replace('/')}>Go to sign in</Button></div>
        ) : (
          <form className="space-y-3" onSubmit={submit}>
            <ErrorBox error={error} />
            <Label text="New password" hint="At least 8 characters; avoid common or all-numeric passwords."><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required /></Label>
            <Label text="Repeat the password"><Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required /></Label>
            <Button className="w-full" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</Button>
          </form>
        )}
      </Card>
    </div>
  )
}
