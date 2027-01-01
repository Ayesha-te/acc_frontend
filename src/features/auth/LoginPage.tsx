import { FormEvent, useState } from 'react'
import { api, session } from '../../api/client'
import { auth } from '../../api/endpoints'
import { Brand } from '../../components/Brand'
import { Button, Card, ErrorBox, Input, Label, Select } from '../../components/ui'
import { useFetch } from '../../lib/useFetch'
import { useAuth } from './AuthContext'

type PublicPlan = { code: string; name: string; description: string; currency: string; monthly_price: string; annual_price: string; features: { key: string; label: string }[]; pricing_confirmed: boolean }

/** The package that is e-invoicing only; its price is also the add-on price on top of any other plan. */
const EINVOICING = 'einvoicing'
const amount = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 })

/** The price list exactly as stored (an administrator edits it). "Priority support" is only a recorded entitlement, never a promised service level. */
export function PlanPicker({ value, period, einvoicing, onChange, onPeriod, onEinvoicing }: { value: string; period: string; einvoicing: boolean; onChange(code: string): void; onPeriod(p: string): void; onEinvoicing(v: boolean): void }) {
  const plans = useFetch(() => api<PublicPlan[]>('/public/plans/'), [])
  const all = plans.data ?? []
  const extra = all.find((p) => p.code === EINVOICING)
  const ordered = [...all.filter((p) => p.code !== EINVOICING), ...(extra ? [extra] : [])]
  const chosen = all.find((p) => p.code === value)
  const price = (p: PublicPlan) => Number(period === 'annual' ? p.annual_price : p.monthly_price)
  const per = period === 'annual' ? 'year' : 'month'
  const quota = period === 'annual' ? '1,000 e-invoice documents a year' : '15 e-invoice documents a month'
  const addon = einvoicing && value !== EINVOICING ? extra : undefined
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-800">Choose your plan</h2>
        <div role="group" aria-label="Billing period" className="flex rounded-full bg-slate-100 p-0.5 text-xs font-semibold">
          {(['monthly', 'annual'] as const).map((p) => <button key={p} type="button" aria-pressed={period === p} onClick={() => onPeriod(p)} className={`rounded-full px-3 py-1 ${period === p ? 'bg-white shadow-sm' : 'text-slate-500'}`}>{p === 'monthly' ? 'Monthly' : 'Annual'}</button>)}
        </div>
      </div>
      <ErrorBox error={plans.error} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="radiogroup" aria-label="Plans">
        {ordered.map((p) => (
          <button key={p.code} type="button" role="radio" aria-checked={value === p.code} onClick={() => onChange(p.code)}
            className={`flex flex-col items-stretch justify-start rounded-xl border p-4 text-left text-sm transition ${value === p.code ? 'border-forest bg-indigo-50 ring-2 ring-forest' : 'border-slate-200 bg-white hover:border-slate-400'}`}>
            <div className="font-display font-bold text-slate-900">{p.code === EINVOICING ? 'E-Invoicing only' : p.name}</div>
            <div className="mt-1 font-display text-2xl font-bold">{p.currency} {amount(price(p))}</div>
            <div className="mb-2 text-xs text-slate-500">per {per}</div>
            <ul className="space-y-1 text-slate-700">
              {p.features.map((f) => <li key={f.key}>✓ {f.label}{f.key === 'priority_support' ? '*' : ''}</li>)}
              {p.code === EINVOICING && <li>✓ {quota}</li>}
            </ul>
          </button>
        ))}
      </div>
      {extra && value !== EINVOICING && (
        <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm ${einvoicing ? 'border-forest bg-lime/40' : 'border-slate-200 bg-white'}`}>
          <input type="checkbox" className="mt-1 h-4 w-4 accent-forest" checked={einvoicing} onChange={(e) => onEinvoicing(e.target.checked)} />
          <span className="flex-1">
            <span className="block font-display font-bold text-slate-900">Add e-invoicing to your plan</span>
            <span className="block text-slate-600">{quota}. Each e-invoice sent or received counts as one document. Extra document packs are available.</span>
          </span>
          <span className="whitespace-nowrap font-display font-bold">+ {extra.currency} {amount(price(extra))} / {per}</span>
        </label>
      )}
      {chosen && (
        <p className="flex items-center justify-between rounded-xl bg-forest px-4 py-3 text-sm text-white">
          <span>{chosen.code === EINVOICING ? 'E-Invoicing' : chosen.name}{addon && ' + E-Invoicing'}</span>
          <strong className="font-display text-lg">{chosen.currency} {amount(price(chosen) + (addon ? price(addon) : 0))} / {per}</strong>
        </p>
      )}
      <p className="text-xs text-slate-500">Each business plan includes everything in the one before it. You pay securely through Stripe and your plan renews automatically.
        {all.some((p) => p.features.some((f) => f.key === 'priority_support')) && ' *Priority support is an entitlement recorded on the plan; its terms are agreed with the operator.'}</p>
    </div>
  )
}

const EMIRATES = ['Abu Dhabi', 'Dubai', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah']
const NO_PROFILE = { legal_name: '', legal_entity_type: '', trade_licence_no: '', licence_authority: '', trn: '', address_line: '', city: '', emirate: '' }

export function LoginPage() {
  const { login } = useAuth()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [u, setU] = useState('')
  const [p, setP] = useState('')
  const [plan, setPlan] = useState('')
  const [period, setPeriod] = useState('monthly')
  const [einvoicing, setEinvoicing] = useState(false)
  const [tax, setTax] = useState(NO_PROFILE)
  const [reg, setReg] = useState({ full_name: '', email: '', organization_name: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (mode === 'register' && !plan) return setError('Choose a plan.')
    setBusy(true)
    try {
      if (mode === 'login') await login(u, p)
      else {
        const r = await auth.register({ ...reg, ...tax, username: u, password: p, plan, billing_period: period, einvoicing })
        session.token = r.token // signed in straight away; the payment screen opens Stripe next
        sessionStorage.setItem('payNow', '1')
        window.location.assign('/')
      }
    } catch (err: any) { setError(err.message); setBusy(false) }
  }
  const setR = (k: keyof typeof reg) => (e: { target: { value: string } }) => setReg({ ...reg, [k]: e.target.value })
  const field = (k: keyof typeof NO_PROFILE, text: string, max: number, hint?: string) => (
    <Label text={text} hint={hint}><Input name={k} value={tax[k]} maxLength={max} required onChange={(e) => setTax({ ...tax, [k]: e.target.value })} /></Label>
  )
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 p-4">
      <Brand />
      <Card className={`w-full ${mode === 'register' ? 'max-w-4xl !p-6' : 'max-w-sm !p-6'}`}>
          <form className="space-y-3" onSubmit={submit}>
            <h1 className="text-2xl font-bold">{mode === 'login' ? 'Sign in' : 'Register your business'}</h1>
            <ErrorBox error={error} />
            {mode === 'register' && <PlanPicker value={plan} period={period} einvoicing={einvoicing} onChange={setPlan} onPeriod={setPeriod} onEinvoicing={setEinvoicing} />}
            <div className={mode === 'register' ? 'grid gap-3 sm:grid-cols-2' : 'space-y-3'}>
              {mode === 'register' && <>
                <Label text="Business name"><Input value={reg.organization_name} onChange={setR('organization_name')} required /></Label>
                <Label text="Your full name"><Input value={reg.full_name} onChange={setR('full_name')} required autoComplete="name" /></Label>
                <Label text="Email"><Input type="email" value={reg.email} onChange={setR('email')} required autoComplete="email" /></Label>
              </>}
              <Label text="Username"><Input value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" required /></Label>
              <Label text="Password"><Input type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required /></Label>
            </div>
            {mode === 'register' && (
              <fieldset className="rounded-xl border-2 border-forest bg-lime/25 p-4">
                <legend className="rounded-md bg-forest px-3 py-1 font-display text-sm font-bold text-white">E-invoicing registration details</legend>
                <p className="mb-3 text-sm text-slate-700">Required for every business, whichever package you choose. We use these details to register you for UAE e-invoicing.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {field('legal_name', 'Legal business name', 200, 'Exactly as on your trade licence')}
                  {field('legal_entity_type', 'Legal entity type', 40, 'e.g. LLC, sole establishment')}
                  {field('trade_licence_no', 'Trade licence number', 60)}
                  {field('licence_authority', 'Licensing authority', 120, 'e.g. Dubai Economy and Tourism')}
                  {field('trn', 'TRN / TIN', 20, '10 to 15 digits')}
                  {field('address_line', 'Registered address', 200)}
                  {field('city', 'City', 80)}
                  <Label text="Emirate"><Select name="emirate" required value={tax.emirate} onChange={(e) => setTax({ ...tax, emirate: e.target.value })}><option value="">Choose…</option>{EMIRATES.map((x) => <option key={x}>{x}</option>)}</Select></Label>
                </div>
              </fieldset>
            )}
            <Button className="w-full !py-3" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Register and pay'}</Button>
            {mode === 'register' && <p className="text-center text-xs text-slate-500">Next you pay for your package on Stripe.</p>}
            <p className="text-center text-sm">
              {mode === 'login'
                ? <>New here? <button type="button" className="font-semibold text-indigo-700 hover:underline" onClick={() => { setMode('register'); setError(null) }}>Register your business</button></>
                : <button type="button" className="font-semibold text-indigo-700 hover:underline" onClick={() => { setMode('login'); setError(null) }}>I already have an account</button>}
            </p>
            {mode === 'login' && <p className="text-center text-xs text-slate-500">Forgot your password? Ask your administrator for a password link.</p>}
          </form>
      </Card>
    </div>
  )
}
