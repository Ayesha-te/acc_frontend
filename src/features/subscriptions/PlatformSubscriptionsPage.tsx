import { FormEvent, useState } from 'react'
import { api } from '../../api/client'
import { Badge, Button, Card, CardTitle, Drawer, ErrorBox, Input, KpiCard, Label, Modal, PageHeader, Select, Spinner } from '../../components/ui'
import { formatDubai } from '../../lib/format'
import { useFetch } from '../../lib/useFetch'
import { useToast } from '../../lib/toast'

type Plan = { id: number; code: string; name: string; description: string; currency: string; monthly_price: string; annual_price: string; features: string[]; max_invoices_per_month: number | null; max_users: number | null; pricing_status: string; is_active: boolean; sort_order: number }
type Sub = { organization: number; organization_name: string; plan: number; plan_name: string; billing_period: string; effective_status: string; status: string; current_period_end: string; price: string; currency: string; grace_days: number; einvoicing_addon: boolean; usage: { invoices_this_month: number; users: number } }
type Listing = { subscriptions: Sub[]; unrestricted: { id: number; name: string }[] }
type Summary = { total: number; by_status: Record<string, number>; by_plan: Record<string, number>; expiring_within_14_days: string[]; unrestricted_organizations: number }
type Ev = { id: number; action: string; from_plan_name: string | null; to_plan_name: string | null; note: string; actor_name: string | null; created_at: string }

const BASE = '/platform/subscriptions'
const TONE: Record<string, string> = { active: 'paid', grace: 'pending', expired: 'overdue', suspended: 'overdue', cancelled: 'overdue' }
const post = (path: string, body: unknown = {}) => api(`${BASE}/${path}`, { method: 'POST', body })

/** Platform administrator only (Django superuser). */
export function PlatformSubscriptionsPage() {
  const toast = useToast()
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState<Plan | null>(null)
  const [assign, setAssign] = useState<{ id: number; name: string; current?: Sub } | null>(null)
  const [hist, setHist] = useState<Sub | null>(null)
  const [pay, setPay] = useState<Sub | null>(null)
  const plans = useFetch(() => api<Plan[]>('/plans/'), [version])
  const features = useFetch(() => api<{ key: string; label: string }[]>('/plans/features/'), [])
  const list = useFetch(() => api<Listing>(`${BASE}/`), [version])
  const sum = useFetch(() => api<Summary>(`${BASE}/summary/`), [version])
  const act = async (org: number, what: string, body: unknown = {}) => { try { await post(`${org}/${what}/`, body); toast.success('Done'); setVersion((v) => v + 1) } catch (e: any) { toast.error(e.message) } }
  const err = list.error || plans.error
  return (
    <div className="space-y-4">
      <PageHeader title="Subscriptions" subtitle="Platform administration. Organizations without a plan keep full access." />
      <ErrorBox error={err} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="On a plan" icon="file" tone="violet" value={sum.data?.total ?? '—'} foot={<span>{sum.data?.unrestricted_organizations} unrestricted</span>} />
        <KpiCard label="Active" icon="checkCircle" tone="green" value={sum.data?.by_status.active ?? 0} />
        <KpiCard label="Grace period" icon="clock" tone="amber" value={sum.data?.by_status.grace ?? 0} />
        <KpiCard label="Expired / suspended" icon="alert" tone="rose" value={(sum.data?.by_status.expired ?? 0) + (sum.data?.by_status.suspended ?? 0) + (sum.data?.by_status.cancelled ?? 0)} />
      </div>
      {!!sum.data?.expiring_within_14_days.length && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Ending within 14 days: {sum.data.expiring_within_14_days.join(', ')}</p>}
      <Card className="space-y-3">
        <CardTitle title="Plans" />
        <div className="grid gap-3 md:grid-cols-3">
          {plans.data?.map((p) => (
            <div key={p.id} className="rounded-2xl bg-slate-50 p-4 text-sm">
              <div className="flex items-center justify-between font-bold">{p.name}<Badge value={p.pricing_status === 'proposed' ? 'Proposed' : 'Confirmed'} tone={p.pricing_status === 'proposed' ? 'pending' : 'paid'} /></div>
              <div className="text-2xl font-extrabold">{p.currency} {p.monthly_price}<span className="text-sm font-normal text-slate-500"> / month · {p.annual_price} / year</span></div>
              <div className="text-slate-600">Invoices/month: {p.max_invoices_per_month ?? (p.pricing_status === 'proposed' ? 'not set' : 'unlimited')} · Users: {p.features.includes('multiple_users') ? (p.max_users ?? (p.pricing_status === 'proposed' ? 'not set' : 'unlimited')) : '1'}{!p.is_active && ' · inactive'}</div>
              <div className="mt-1 text-xs text-slate-500">{p.features.join(', ')}</div>
              <Button className="mt-2" variant="ghost" onClick={() => setEditing(p)}>Edit</Button>
            </div>
          ))}
        </div>
      </Card>
      <Card className="overflow-x-auto !p-0">
        <table className="w-full min-w-[900px] text-sm">
          <thead><tr className="bg-slate-50 text-left"><th className="px-4 py-3">Organization</th><th className="px-4 py-3">Plan</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Covered until</th><th className="px-4 py-3">Users · invoices (month)</th><th className="px-4 py-3" /></tr></thead>
          <tbody>
            {list.data?.subscriptions.map((s) => (
              <tr key={s.organization} className="border-t border-slate-100">
                <td className="px-4 py-3 font-semibold">{s.organization_name}</td>
                <td className="px-4 py-3">{s.plan_name} <span className="text-xs text-slate-500">({s.billing_period}, {s.currency} {s.price})</span></td>
                <td className="px-4 py-3"><Badge value={s.effective_status} tone={TONE[s.effective_status] ?? 'pending'} /></td>
                <td className="px-4 py-3">{s.current_period_end}</td>
                <td className="px-4 py-3">{s.usage.users} · {s.usage.invoices_this_month}</td>
                <td className="space-x-1 whitespace-nowrap px-4 py-3 text-right">
                  <Button variant="ghost" onClick={() => setAssign({ id: s.organization, name: s.organization_name, current: s })}>Change plan</Button>
                  <Button variant="ghost" onClick={() => setPay(s)}>Record payment</Button>
                  {s.status === 'suspended' || s.status === 'cancelled' ? <Button variant="ghost" onClick={() => act(s.organization, 'set-status', { status: 'active' })}>Reactivate</Button> : <Button variant="ghost" onClick={() => act(s.organization, 'set-status', { status: 'suspended' })}>Suspend</Button>}
                  <Button variant="ghost" onClick={() => setHist(s)}>History</Button>
                </td>
              </tr>
            ))}
            {list.data?.unrestricted.map((o) => (
              <tr key={`u${o.id}`} className="border-t border-slate-100 text-slate-600">
                <td className="px-4 py-3 font-semibold">{o.name}</td><td className="px-4 py-3" colSpan={4}>No plan: full access (existing organization)</td>
                <td className="px-4 py-3 text-right"><Button variant="ghost" onClick={() => setAssign({ id: o.id, name: o.name })}>Assign plan</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.loading && !list.data && <Spinner />}
      </Card>
      <p className="text-xs text-slate-500">No payments are taken by the software. When money arrives (bank transfer, cash, cheque), use Record payment: it stores the amount and reference and extends the subscription by one billing period.</p>
      {editing && plans.data && <PlanEditor plan={editing} features={features.data ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setVersion((v) => v + 1) }} />}
      {assign && plans.data && <AssignDialog target={assign} plans={plans.data.filter((p) => p.is_active)} onClose={() => setAssign(null)} onDone={() => { setAssign(null); setVersion((v) => v + 1) }} />}
      {hist && <History sub={hist} onClose={() => setHist(null)} />}
      {pay && <PaymentDialog sub={pay} onClose={() => setPay(null)} onDone={() => { setPay(null); setVersion((v) => v + 1) }} />}
    </div>
  )
}

function PlanEditor({ plan, features, onClose, onSaved }: { plan: Plan; features: { key: string; label: string }[]; onClose(): void; onSaved(): void }) {
  const [f, setF] = useState({ ...plan })
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof Plan, v: unknown) => setF({ ...f, [k]: v })
  const num = (v: string) => (v === '' ? null : Number(v))
  const save = async (e: FormEvent) => {
    e.preventDefault()
    try { await api(`/plans/${plan.id}/`, { method: 'PATCH', body: { name: f.name, description: f.description, monthly_price: f.monthly_price, annual_price: f.annual_price, features: f.features, max_invoices_per_month: f.max_invoices_per_month, max_users: f.max_users, pricing_status: f.pricing_status, is_active: f.is_active } }); onSaved() } catch (err: any) { setError(err.message) }
  }
  return (
    <Modal title={`Edit ${plan.name}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={save}>
        <ErrorBox error={error} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Name"><Input value={f.name} onChange={(e) => set('name', e.target.value)} /></Label>
          <Label text="Pricing"><Select value={f.pricing_status} onChange={(e) => set('pricing_status', e.target.value)}><option value="proposed">Proposed</option><option value="confirmed">Confirmed</option></Select></Label>
          <Label text={`Monthly price (${plan.currency})`}><Input type="number" step="0.01" min="0" value={f.monthly_price} onChange={(e) => set('monthly_price', e.target.value)} /></Label>
          <Label text={`Annual price (${plan.currency})`}><Input type="number" step="0.01" min="0" value={f.annual_price} onChange={(e) => set('annual_price', e.target.value)} /></Label>
          <Label text="Invoices per month" hint="Empty = unlimited"><Input type="number" min="0" value={f.max_invoices_per_month ?? ''} onChange={(e) => set('max_invoices_per_month', num(e.target.value))} /></Label>
          <Label text="Users" hint="Empty = unlimited"><Input type="number" min="0" value={f.max_users ?? ''} onChange={(e) => set('max_users', num(e.target.value))} /></Label>
        </div>
        <fieldset className="grid gap-1 sm:grid-cols-2"><legend className="mb-1 text-sm font-medium">Features</legend>
          {features.map((x) => <label key={x.key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.features.includes(x.key)} onChange={(e) => set('features', e.target.checked ? [...f.features, x.key] : f.features.filter((k) => k !== x.key))} />{x.label}</label>)}
        </fieldset>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => set('is_active', e.target.checked)} />Available for new assignments</label>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button>Save</Button></div>
      </form>
    </Modal>
  )
}

function AssignDialog({ target, plans, onClose, onDone }: { target: { id: number; name: string; current?: Sub }; plans: Plan[]; onClose(): void; onDone(): void }) {
  const [plan, setPlan] = useState(String(target.current?.plan ?? plans[0]?.id ?? ''))
  const [period, setPeriod] = useState(target.current?.billing_period ?? 'monthly')
  const [einvoicing, setEinvoicing] = useState(!!target.current?.einvoicing_addon)
  const [error, setError] = useState<string | null>(null)
  const go = async (e: FormEvent) => {
    e.preventDefault()
    try { await post(`${target.id}/${target.current ? 'change-plan' : 'assign'}/`, { plan, billing_period: period, einvoicing }); onDone() } catch (err: any) { setError(err.message) }
  }
  return (
    <Modal title={`${target.current ? 'Change plan' : 'Assign a plan'}: ${target.name}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={go}>
        <ErrorBox error={error} />
        {!target.current && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">From now on this organization is limited to what the plan includes. Check the plan first.</p>}
        <Label text="Plan"><Select value={plan} onChange={(e) => setPlan(e.target.value)}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Label>
        <Label text="Billing period"><Select value={period} onChange={(e) => setPeriod(e.target.value)}><option value="monthly">Monthly</option><option value="annual">Annual</option></Select></Label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={einvoicing} onChange={(e) => setEinvoicing(e.target.checked)} />Include the e-invoicing add-on</label>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button>Confirm</Button></div>
      </form>
    </Modal>
  )
}

function History({ sub, onClose }: { sub: Sub; onClose(): void }) {
  const h = useFetch(() => api<Ev[]>(`${BASE}/${sub.organization}/history/`), [sub.organization])
  return (
    <Drawer title={`History: ${sub.organization_name}`} onClose={onClose}>
      <ol className="space-y-2 border-l border-slate-200 pl-3 text-sm">
        {h.data?.map((e) => <li key={e.id}><div className="font-medium capitalize">{e.action.replace('_', ' ')}{e.to_plan_name ? ` → ${e.to_plan_name}` : ''}{e.from_plan_name ? ` (from ${e.from_plan_name})` : ''}</div>{e.note && <div className="text-slate-600">{e.note}</div>}<div className="text-xs text-slate-400">{formatDubai(e.created_at)}{e.actor_name ? ` · ${e.actor_name}` : ' · system'}</div></li>)}
      </ol>
    </Drawer>
  )
}


type Pay = { id: number; amount: string; currency: string; method: string; reference: string; paid_on: string; period_end: string; recorded_by: string | null }

function PaymentDialog({ sub, onClose, onDone }: { sub: Sub; onClose(): void; onDone(): void }) {
  const toast = useToast()
  const [v, setV] = useState({ amount: sub.price, paid_on: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' }), method: 'Bank transfer', reference: '' })
  const [error, setError] = useState<string | null>(null)
  const history = useFetch(() => api<Pay[]>(`${BASE}/${sub.organization}/payments/`), [])
  const set = (k: string) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null)
    try { await post(`${sub.organization}/record-payment/`, v); toast.success('Payment recorded'); onDone() } catch (err: any) { setError(err.message) }
  }
  return (
    <Modal title={`Record payment: ${sub.organization_name}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={submit}>
        <ErrorBox error={error} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text={`Amount (${sub.currency})`}><Input type="number" step="0.01" min="0" value={v.amount} onChange={set('amount')} required /></Label>
          <Label text="Date received"><Input type="date" value={v.paid_on} onChange={set('paid_on')} required /></Label>
          <Label text="Method"><Input value={v.method} onChange={set('method')} /></Label>
          <Label text="Reference"><Input value={v.reference} onChange={set('reference')} /></Label>
        </div>
        <p className="text-xs text-slate-500">Extends the subscription by one {sub.billing_period} period (currently covered until {sub.current_period_end}).</p>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button>Record payment</Button></div>
      </form>
      {!!history.data?.length && (
        <div className="mt-4 border-t border-slate-100 pt-3 text-sm">
          <div className="mb-1 font-semibold">Earlier payments</div>
          <ul className="space-y-1">{history.data.map((p) => <li key={p.id} className="flex justify-between"><span>{p.paid_on} · {p.method} {p.reference}</span><span>{p.currency} {p.amount} → {p.period_end}</span></li>)}</ul>
        </div>
      )}
    </Modal>
  )
}
