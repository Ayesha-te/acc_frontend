import { FormEvent, useState } from 'react'
import { api } from '../../api/client'
import { auth } from '../../api/endpoints'
import { Button, Card, ErrorBox, Input, Label } from '../../components/ui'
import { useFetch } from '../../lib/useFetch'
import { useAuth } from './AuthContext'

type PublicPlan = { code: string; name: string; description: string; currency: string; monthly_price: string; annual_price: string; features: { key: string; label: string }[]; pricing_confirmed: boolean }

/** The price list exactly as stored (an administrator edits it). "Priority support" is only a recorded entitlement, never a promised service level. */
function PlanPicker({ value, period, onChange, onPeriod }: { value: string; period: string; onChange(code: string): void; onPeriod(p: string): void }) {
  const plans = useFetch(() => api<PublicPlan[]>('/public/plans/'), [])
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-800">Choose your plan</h2>
        <div role="group" aria-label="Billing period" className="flex rounded-full bg-slate-100 p-0.5 text-xs font-semibold">
          {(['monthly', 'annual'] as const).map((p) => <button key={p} type="button" aria-pressed={period === p} onClick={() => onPeriod(p)} className={`rounded-full px-3 py-1 ${period === p ? 'bg-white shadow-sm' : 'text-slate-500'}`}>{p === 'monthly' ? 'Monthly' : 'Annual'}</button>)}
        </div>
      </div>
      <ErrorBox error={plans.error} />
      <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Plans">
        {plans.data?.map((p) => (
          <button key={p.code} type="button" role="radio" aria-checked={value === p.code} onClick={() => onChange(p.code)}
            className={`flex flex-col items-stretch justify-start rounded-2xl border p-4 text-left text-sm transition ${value === p.code ? 'border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-200' : 'border-slate-200 bg-white hover:border-indigo-200'}`}>
            <div className="font-bold text-slate-900">{p.name}</div>
            <div className="mt-1 text-2xl font-extrabold">{p.currency} {Number(period === 'annual' ? p.annual_price : p.monthly_price).toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
            <div className="mb-2 text-xs text-slate-500">per {period === 'annual' ? 'year' : 'month'}</div>
            <ul className="space-y-1 text-slate-700">{p.features.map((f) => <li key={f.key}>✓ {f.label}{f.key === 'priority_support' ? '*' : ''}</li>)}</ul>
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-500">Each plan includes everything in the plans before it. Your plan starts once an administrator has approved your registration and recorded your payment (or authorised a trial).
        {plans.data?.some((p) => p.features.some((f) => f.key === 'priority_support')) && ' *Priority support is an entitlement recorded on the plan; its terms are agreed with the operator.'}</p>
    </div>
  )
}

export function LoginPage() {
  const { login } = useAuth()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [u, setU] = useState('')
  const [p, setP] = useState('')
  const [plan, setPlan] = useState('')
  const [period, setPeriod] = useState('monthly')
  const [reg, setReg] = useState({ full_name: '', email: '', organization_name: '' })
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (mode === 'register' && !plan) return setError('Choose a plan.')
    setBusy(true)
    try {
      if (mode === 'login') await login(u, p)
      else { setDone((await auth.register({ ...reg, username: u, password: p, plan, billing_period: period })).detail); setBusy(false) }
    } catch (err: any) { setError(err.message); setBusy(false) }
  }
  const setR = (k: keyof typeof reg) => (e: { target: { value: string } }) => setReg({ ...reg, [k]: e.target.value })
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className={`w-full ${mode === 'register' && !done ? 'max-w-3xl' : 'max-w-sm'}`}>
        {done ? (
          <div className="space-y-3 text-center">
            <h1 className="text-lg font-semibold">Registration received</h1>
            <p className="text-sm text-slate-600">{done}</p>
            <Button className="w-full" onClick={() => { setDone(null); setMode('login') }}>Back to sign in</Button>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={submit}>
            <h1 className="text-lg font-semibold">{mode === 'login' ? 'Sign in' : 'Register your business'}</h1>
            <ErrorBox error={error} />
            {mode === 'register' && <PlanPicker value={plan} period={period} onChange={setPlan} onPeriod={setPeriod} />}
            <div className={mode === 'register' ? 'grid gap-3 sm:grid-cols-2' : 'space-y-3'}>
              {mode === 'register' && <>
                <Label text="Business name"><Input value={reg.organization_name} onChange={setR('organization_name')} required /></Label>
                <Label text="Your full name"><Input value={reg.full_name} onChange={setR('full_name')} required autoComplete="name" /></Label>
                <Label text="Email"><Input type="email" value={reg.email} onChange={setR('email')} required autoComplete="email" /></Label>
              </>}
              <Label text="Username"><Input value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" required /></Label>
              <Label text="Password"><Input type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required /></Label>
            </div>
            <Button className="w-full" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Send registration'}</Button>
            {mode === 'register' && <p className="text-center text-xs text-slate-500">An administrator reviews every registration before you can sign in.</p>}
            <p className="text-center text-sm">
              {mode === 'login'
                ? <>New here? <button type="button" className="font-semibold text-indigo-700 hover:underline" onClick={() => { setMode('register'); setError(null) }}>Register your business</button></>
                : <button type="button" className="font-semibold text-indigo-700 hover:underline" onClick={() => { setMode('login'); setError(null) }}>I already have an account</button>}
            </p>
            {mode === 'login' && <p className="text-center text-xs text-slate-500">Forgot your password? Ask your administrator for a password link.</p>}
          </form>
        )}
      </Card>
    </div>
  )
}
