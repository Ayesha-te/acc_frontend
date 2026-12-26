import { FormEvent, ReactNode, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { api } from '../../api/client'
import { Org } from '../../api/endpoints'
import { Badge, Button, Card, CardTitle, ErrorBox, Input, KpiCard, Label, Modal, PageHeader, Select, Spinner, Tabs } from '../../components/ui'
import { useFetch } from '../../lib/useFetch'
import { useToast } from '../../lib/toast'
import { PlatformSubscriptionsPage } from '../subscriptions/PlatformSubscriptionsPage'
import { useAuth } from '../auth/AuthContext'

type OrgRow = { id: number; name: string; legal_name: string; base_currency: string; approval_status: string; approval_note: string; requested_plan: string; requested_plan_name: string; requested_plan_price: string; requested_plan_confirmed: boolean; requested_billing_period: string; self_registered: boolean; activation_pending: boolean; owner: string | null; owner_email: string | null; members: number; created_at: string; subscription: { plan: string; status: string; is_trial: boolean; valid_until: string; billing_period: string } | null; last_payment: { amount: string; currency: string; paid_on: string; reference: string } | null }
type Setup = { setup_url: string; setup_path: string; emailed: boolean; username: string }
type UserRow = { id: number; username: string; email: string; full_name: string; approval_status: string; approval_note: string; is_admin: boolean; has_password: boolean; organizations: { id: number; name: string; role: string }[] }
type AdminRow = { id: number; username: string; email: string; full_name: string; is_main: boolean; removable: boolean }
type Plan = { id: number; code: string; name: string; pricing_status: string; is_active: boolean }
type AuditRow = { id: number; at: string; actor: string; action: string; target: string; detail: Record<string, string>; ip: string | null }
const TONE: Record<string, string> = { approved: 'paid', pending: 'pending', rejected: 'overdue' }
const ROLES = ['admin', 'accountant', 'viewer', 'sales']

function Shell({ children }: { children: ReactNode }) {
  const { logout, orgs } = useAuth()
  const link = 'block rounded-xl px-3 py-2 text-sm font-semibold text-indigo-100 hover:bg-white/10'
  const active = ({ isActive }: { isActive: boolean }) => `${link} ${isActive ? 'bg-white/15 text-white' : ''}`
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-indigo-950 p-4 text-white" aria-label="Administration menu">
        <div className="mb-4 px-2"><div className="text-lg font-bold">Administration</div><div className="text-xs text-indigo-200">Platform administrators only</div></div>
        <nav className="flex-1 space-y-1">
          <NavLink end to="/admin" className={active}>Overview</NavLink>
          <NavLink to="/admin/organizations" className={active}>Organizations</NavLink>
          <NavLink to="/admin/users" className={active}>Users</NavLink>
          <NavLink to="/admin/administrators" className={active}>Administrators</NavLink>
          <NavLink to="/admin/subscriptions" className={active}>Plans &amp; subscriptions</NavLink>
          <NavLink to="/admin/audit" className={active}>Audit log</NavLink>
        </nav>
        {orgs.length > 0 && <a href="/" className={link}>← Back to my organization</a>}
        <button type="button" onClick={logout} className={`${link} text-left text-rose-200`}>Sign out</button>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</main>
    </div>
  )
}

export function AdminApp() {
  return (
    <Shell>
      <Routes>
        <Route path="/admin" element={<Overview />} />
        <Route path="/admin/organizations" element={<Organizations />} />
        <Route path="/admin/users" element={<Users />} />
        <Route path="/admin/administrators" element={<Administrators />} />
        <Route path="/admin/subscriptions" element={<PlatformSubscriptionsPage />} />
        <Route path="/admin/audit" element={<AuditLog />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </Shell>
  )
}

function Overview() {
  const nav = useNavigate()
  const o = useFetch(() => api<{ organizations: Record<string, number>; users: Record<string, number>; admins: number }>('/platform/overview/'), [])
  const list = o.data
  return (
    <div className="space-y-4">
      <PageHeader title="Administration" subtitle="Approve organizations and users, manage administrators, plans and payments." />
      <ErrorBox error={o.error} />
      {list && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button type="button" className="text-left" onClick={() => nav('/admin/organizations')}><KpiCard label="Organizations awaiting approval" icon="building" tone="amber" value={list.organizations.pending} /></button>
          <KpiCard label="Approved organizations" icon="checkCircle" tone="green" value={list.organizations.approved} />
          <button type="button" className="text-left" onClick={() => nav('/admin/users')}><KpiCard label="Users awaiting approval" icon="users" tone="violet" value={list.users.pending} /></button>
          <KpiCard label="Administrators" icon="settings" tone="rose" value={list.admins} />
        </div>
      )}
    </div>
  )
}

function Organizations() {
  const toast = useToast()
  const [tab, setTab] = useState('pending')
  const [dlg, setDlg] = useState<{ kind: 'approve' | 'reject' | 'member'; org: OrgRow } | 'create' | null>(null)
  const [setup, setSetup] = useState<{ title: string; link: Setup } | null>(null)
  const rows = useFetch(() => api<OrgRow[]>(`/platform/organizations/${tab === 'all' ? '' : `?status=${tab}`}`), [tab])
  const plans = useFetch(() => api<Plan[]>('/plans/'), [])
  const done = () => { setDlg(null); rows.reload() }
  return (
    <div className="space-y-4">
      <PageHeader title="Organizations" subtitle="Only administrators create or approve organizations." actions={<Button onClick={() => setDlg('create')}>New organization</Button>} />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'pending', label: 'Awaiting approval' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: 'all', label: 'All' }]} />
      <ErrorBox error={rows.error} />
      <Card className="overflow-x-auto !p-0">
        <table className="w-full min-w-[1100px] text-sm">
          <thead><tr className="bg-slate-50 text-left"><th className="px-4 py-3">Organization</th><th className="px-4 py-3">Owner</th><th className="px-4 py-3">Approval</th><th className="px-4 py-3">Requested plan</th><th className="px-4 py-3">Subscription</th><th className="px-4 py-3">Payment</th><th className="px-4 py-3">Users</th><th /></tr></thead>
          <tbody>
            {rows.data?.map((o) => (
              <tr key={o.id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-semibold">{o.name}</td>
                <td className="px-4 py-3">{o.owner}<div className="text-xs text-slate-500">{o.owner_email}</div></td>
                <td className="px-4 py-3"><Badge value={o.approval_status} tone={TONE[o.approval_status]} />{o.approval_note && <div className="text-xs text-slate-500">{o.approval_note}</div>}</td>
                <td className="px-4 py-3">{o.requested_plan_name ? <>{o.requested_plan_name}<div className="text-xs text-slate-500">AED {o.requested_plan_price} / {o.requested_billing_period === 'annual' ? 'year' : 'month'}</div></> : '—'}</td>
                <td className="px-4 py-3">{o.subscription ? <><Badge value={o.subscription.is_trial ? `${o.subscription.status} (trial)` : o.subscription.status} tone={o.subscription.status === 'active' ? 'paid' : o.subscription.status === 'grace' ? 'pending' : 'overdue'} /><div className="text-xs text-slate-500">{o.subscription.plan} · until {o.subscription.valid_until}</div></> : o.activation_pending ? <Badge value="Awaiting activation" tone="pending" /> : <span className="text-xs text-slate-500">No plan (full access)</span>}</td>
                <td className="px-4 py-3 text-xs">{o.last_payment ? <>{o.last_payment.currency} {o.last_payment.amount}<div className="text-slate-500">{o.last_payment.paid_on}{o.last_payment.reference && ` · ${o.last_payment.reference}`}</div></> : <span className="text-slate-500">{o.subscription?.is_trial ? 'Trial: none yet' : 'None recorded'}</span>}</td>
                <td className="px-4 py-3">{o.members}</td>
                <td className="space-x-1 whitespace-nowrap px-4 py-3 text-right">
                  {(o.approval_status !== 'approved') && <Button onClick={() => setDlg({ kind: 'approve', org: o })}>Approve</Button>}
                  {o.approval_status === 'pending' && <Button variant="ghost" onClick={() => setDlg({ kind: 'reject', org: o })}>Reject</Button>}
                  {o.approval_status === 'approved' && <Button variant="ghost" onClick={() => setDlg({ kind: 'member', org: o })}>Add user</Button>}
                </td>
              </tr>
            ))}
            {rows.data?.length === 0 && <tr><td className="px-4 py-6 text-center text-slate-500" colSpan={8}>Nothing here.</td></tr>}
          </tbody>
        </table>
        {rows.loading && !rows.data && <Spinner />}
      </Card>
      {dlg === 'create' && <CreateOrg plans={plans.data ?? []} onClose={() => setDlg(null)} onDone={(r) => { toast.success('Organization created'); done(); if (r.owner_setup) setSetup({ title: `Owner of ${r.name}`, link: r.owner_setup }) }} />}
      {dlg && dlg !== 'create' && dlg.kind === 'approve' && <Decide org={dlg.org} plans={plans.data ?? []} onClose={() => setDlg(null)} onDone={() => { toast.success('Approved'); done() }} />}
      {dlg && dlg !== 'create' && dlg.kind === 'reject' && <Reject url={`/platform/organizations/${dlg.org.id}/reject/`} title={`Reject ${dlg.org.name}`} onClose={() => setDlg(null)} onDone={() => { toast.success('Rejected'); done() }} />}
      {dlg && dlg !== 'create' && dlg.kind === 'member' && <AddUser org={dlg.org} onClose={() => setDlg(null)} onDone={(r) => { toast.success('User added'); done(); if (r.setup) setSetup({ title: `New user for ${dlg.org.name}`, link: r.setup }) }} />}
      {setup && <SetupLinkDialog title={setup.title} link={setup.link} onClose={() => setSetup(null)} />}
    </div>
  )
}

function useSubmit<R = any>(url: string, build: () => unknown, onDone: (r: R) => void) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { onDone(await api<R>(url, { method: 'POST', body: build() })) } catch (err: any) { setError(err.message); setBusy(false) }
  }
  return { error, busy, submit }
}

function Decide({ org, plans, onClose, onDone }: { org: OrgRow; plans: Plan[]; onClose(): void; onDone(): void }) {
  const registered = org.self_registered && !org.subscription
  const [plan, setPlan] = useState(org.requested_plan)
  const [period, setPeriod] = useState(org.requested_billing_period || 'monthly')
  const [mode, setMode] = useState<'payment' | 'trial'>('payment')
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' })
  const [pay, setPay] = useState({ amount: org.requested_plan_price, paid_on: today, method: 'Bank transfer', reference: '' })
  const [trial, setTrial] = useState({ days: '14', reason: '' })
  const body = () => ({ plan, billing_period: period, ...(registered ? (mode === 'payment' ? { payment: pay } : { trial_days: Number(trial.days), note: trial.reason }) : {}) })
  const f = useSubmit(`/platform/organizations/${org.id}/approve/`, body, () => onDone())
  const setP = (k: string) => (e: { target: { value: string } }) => setPay({ ...pay, [k]: e.target.value })
  return (
    <Modal title={`Approve ${org.name}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={f.submit}>
        <ErrorBox error={f.error} />
        <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
          {org.requested_plan_name ? <>Requested: <b>{org.requested_plan_name}</b> ({org.requested_billing_period}, AED {org.requested_plan_price}){!org.requested_plan_confirmed && <span className="text-amber-700"> · price not confirmed yet</span>}.</> : 'No plan was requested.'}
          {' '}Approval only lets the owner in. {registered ? 'Accounting access starts when a payment is recorded or a trial is authorised below.' : ''}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Plan"><Select value={plan} onChange={(e) => setPlan(e.target.value)}>{!registered && <option value="">No plan (full access)</option>}{plans.filter((p) => p.is_active).map((p) => <option key={p.id} value={p.code}>{p.name}{p.pricing_status !== 'confirmed' ? ' (price not confirmed)' : ''}</option>)}</Select></Label>
          <Label text="Billing period"><Select value={period} onChange={(e) => setPeriod(e.target.value)}><option value="monthly">Monthly</option><option value="annual">Annual</option></Select></Label>
        </div>
        {registered && <>
          <Tabs value={mode} onChange={(v) => setMode(v as 'payment' | 'trial')} items={[{ value: 'payment', label: 'Payment received' }, { value: 'trial', label: 'Authorise a trial' }]} />
          {mode === 'payment' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Label text="Amount (AED)"><Input type="number" step="0.01" min="0" value={pay.amount} onChange={setP('amount')} required /></Label>
              <Label text="Date received"><Input type="date" value={pay.paid_on} onChange={setP('paid_on')} required /></Label>
              <Label text="Method"><Input value={pay.method} onChange={setP('method')} /></Label>
              <Label text="Reference" hint="Bank transfer or receipt number; a reference can be recorded only once"><Input value={pay.reference} onChange={setP('reference')} /></Label>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Label text="Trial length (days)"><Input type="number" min="1" max="365" value={trial.days} onChange={(e) => setTrial({ ...trial, days: e.target.value })} required /></Label>
              <Label text="Why is this trial authorised?"><Input value={trial.reason} onChange={(e) => setTrial({ ...trial, reason: e.target.value })} required minLength={3} /></Label>
            </div>
          )}
        </>}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={f.busy}>{registered ? (mode === 'payment' ? 'Approve and activate' : 'Approve with trial') : 'Approve'}</Button></div>
      </form>
    </Modal>
  )
}

function SetupLinkDialog({ title, link, onClose }: { title: string; link: Setup; onClose(): void }) {
  const full = link.setup_url || `${window.location.origin}${link.setup_path}`
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p>{link.emailed ? <>A password-setup email was sent. </> : <>Email is not configured, so nothing was sent. </>}Give this one-time link to the person: they choose their own password with it. It works once and expires.</p>
        <p className="text-slate-600">Username: <b>{link.username}</b></p>
        <input readOnly aria-label="Password setup link" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs" value={full} onFocus={(e) => e.target.select()} />
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => navigator.clipboard?.writeText(full)}>Copy link</Button><Button onClick={onClose}>Done</Button></div>
      </div>
    </Modal>
  )
}

function Reject({ url, title, onClose, onDone }: { url: string; title: string; onClose(): void; onDone(): void }) {
  const [reason, setReason] = useState('')
  const f = useSubmit(url, () => ({ reason }), onDone)
  return (
    <Modal title={title} onClose={onClose}>
      <form className="space-y-3" onSubmit={f.submit}>
        <ErrorBox error={f.error} />
        <Label text="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} /></Label>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={f.busy}>Reject</Button></div>
      </form>
    </Modal>
  )
}

function CreateOrg({ plans, onClose, onDone }: { plans: Plan[]; onClose(): void; onDone(r: any): void }) {
  const [v, setV] = useState({ name: '', email: '', full_name: '', plan: '' })
  const set = (k: string) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })
  const f = useSubmit('/platform/organizations/', () => ({ name: v.name, plan: v.plan, owner: { email: v.email, full_name: v.full_name } }), onDone)
  return (
    <Modal title="New organization" onClose={onClose}>
      <form className="space-y-3" onSubmit={f.submit}>
        <ErrorBox error={f.error} />
        <Label text="Organization name"><Input value={v.name} onChange={set('name')} required /></Label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Owner's full name"><Input value={v.full_name} onChange={set('full_name')} /></Label>
          <Label text="Owner's email" hint="They get a one-time link to choose their own password"><Input type="email" value={v.email} onChange={set('email')} required /></Label>
        </div>
        <Label text="Plan (optional)"><Select value={v.plan} onChange={set('plan')}><option value="">No plan (full access)</option>{plans.filter((p) => p.is_active && p.pricing_status === 'confirmed').map((p) => <option key={p.id} value={p.code}>{p.name}</option>)}</Select></Label>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={f.busy}>Create</Button></div>
      </form>
    </Modal>
  )
}

function AddUser({ org, onClose, onDone }: { org: OrgRow; onClose(): void; onDone(r: any): void }) {
  const [v, setV] = useState({ email: '', full_name: '', role: 'accountant' })
  const set = (k: string) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })
  const f = useSubmit(`/platform/organizations/${org.id}/members/`, () => v, onDone)
  return (
    <Modal title={`Add a user to ${org.name}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={f.submit}>
        <ErrorBox error={f.error} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Full name"><Input value={v.full_name} onChange={set('full_name')} /></Label>
          <Label text="Email" hint="They set their own password through a one-time link"><Input type="email" value={v.email} onChange={set('email')} required /></Label>
        </div>
        <Label text="Role"><Select value={v.role} onChange={set('role')}>{ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</Select></Label>
        <p className="text-xs text-slate-500">The organization's plan decides how many users it can have.</p>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={f.busy}>Add user</Button></div>
      </form>
    </Modal>
  )
}

function Users() {
  const toast = useToast()
  const [tab, setTab] = useState('pending')
  const [rej, setRej] = useState<UserRow | null>(null)
  const [link, setLink] = useState<{ title: string; link: Setup } | null>(null)
  const rows = useFetch(() => api<UserRow[]>(`/platform/users/${tab === 'all' ? '' : `?status=${tab}`}`), [tab])
  const approve = async (u: UserRow) => { try { await api(`/platform/users/${u.id}/approve/`, { method: 'POST', body: {} }); toast.success('Approved'); rows.reload() } catch (e: any) { toast.error(e.message) } }
  return (
    <div className="space-y-4">
      <PageHeader title="Users" subtitle="Accounts are approved by an administrator before they can sign in." />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'pending', label: 'Awaiting approval' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: 'all', label: 'All' }]} />
      <ErrorBox error={rows.error} />
      <Card className="overflow-x-auto !p-0">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="bg-slate-50 text-left"><th className="px-4 py-3">User</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Organizations</th><th className="px-4 py-3">Status</th><th /></tr></thead>
          <tbody>
            {rows.data?.map((u) => (
              <tr key={u.id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-semibold">{u.username}{u.is_admin && <span className="ml-2 text-xs text-indigo-700">admin</span>}<div className="text-xs font-normal text-slate-500">{u.full_name}</div></td>
                <td className="px-4 py-3">{u.email}</td>
                <td className="px-4 py-3">{u.organizations.map((o) => `${o.name} (${o.role})`).join(', ') || '—'}</td>
                <td className="px-4 py-3"><Badge value={u.approval_status} tone={TONE[u.approval_status]} />{u.approval_note && <div className="text-xs text-slate-500">{u.approval_note}</div>}</td>
                <td className="space-x-1 whitespace-nowrap px-4 py-3 text-right">
                  {u.approval_status !== 'approved' && <Button onClick={() => approve(u)}>Approve</Button>}
                  {u.approval_status === 'pending' && <Button variant="ghost" onClick={() => setRej(u)}>Reject</Button>}
                  {u.approval_status === 'approved' && !u.is_admin && <Button variant="ghost" onClick={async () => { try { setLink({ title: `Password link for ${u.username}`, link: await api<Setup>(`/platform/users/${u.id}/setup-link/`, { method: 'POST', body: {} }) }) } catch (e: any) { toast.error(e.message) } }}>{u.has_password ? 'Password link' : 'Setup link'}</Button>}
                </td>
              </tr>
            ))}
            {rows.data?.length === 0 && <tr><td className="px-4 py-6 text-center text-slate-500" colSpan={5}>Nothing here.</td></tr>}
          </tbody>
        </table>
        {rows.loading && !rows.data && <Spinner />}
      </Card>
      {link && <SetupLinkDialog title={link.title} link={link.link} onClose={() => setLink(null)} />}
      {rej && <Reject url={`/platform/users/${rej.id}/reject/`} title={`Reject ${rej.username}`} onClose={() => setRej(null)} onDone={() => { setRej(null); toast.success('Rejected'); rows.reload() }} />}
    </div>
  )
}

function Administrators() {
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const [link, setLink] = useState<Setup | null>(null)
  const rows = useFetch(() => api<AdminRow[]>('/platform/admins/'), [])
  const remove = async (a: AdminRow) => {
    if (!window.confirm(`Remove ${a.username} as an administrator?`)) return
    try { await api(`/platform/admins/${a.id}/`, { method: 'DELETE' }); toast.success('Removed'); rows.reload() } catch (e: any) { toast.error(e.message) }
  }
  return (
    <div className="space-y-4">
      <PageHeader title="Administrators" subtitle="Every administrator has the same powers. The main administrator cannot be removed." actions={<Button onClick={() => setAdding(true)}>Add administrator</Button>} />
      <ErrorBox error={rows.error} />
      <Card className="!p-0">
        <ul className="divide-y divide-slate-100">
          {rows.data?.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div><span className="font-semibold">{a.username}</span> {a.is_main && <Badge value="Main administrator" tone="paid" />}<div className="text-xs text-slate-500">{a.full_name} {a.email}</div></div>
              {a.removable && <Button variant="ghost" onClick={() => remove(a)}>Remove</Button>}
            </li>
          ))}
        </ul>
        {rows.loading && !rows.data && <Spinner />}
      </Card>
      {adding && <AddAdmin onClose={() => setAdding(false)} onDone={(r) => { setAdding(false); toast.success('Administrator added'); rows.reload(); if (r.setup) setLink(r.setup) }} />}
      {link && <SetupLinkDialog title="New administrator" link={link} onClose={() => setLink(null)} />}
    </div>
  )
}

function AddAdmin({ onClose, onDone }: { onClose(): void; onDone(r: any): void }) {
  const [existing, setExisting] = useState(true)
  const [v, setV] = useState({ user: '', email: '', full_name: '' })
  const set = (k: string) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })
  const f = useSubmit('/platform/admins/', () => (existing ? { user: v.user } : { email: v.email, full_name: v.full_name }), onDone)
  return (
    <Modal title="Add administrator" onClose={onClose}>
      <form className="space-y-3" onSubmit={f.submit}>
        <ErrorBox error={f.error} />
        <Tabs value={existing ? 'e' : 'n'} onChange={(x) => setExisting(x === 'e')} items={[{ value: 'e', label: 'Existing user' }, { value: 'n', label: 'New account' }]} />
        {existing ? <Label text="Username or email"><Input value={v.user} onChange={set('user')} required /></Label> : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Label text="Full name"><Input value={v.full_name} onChange={set('full_name')} /></Label>
            <Label text="Email" hint="They set their own password through a one-time link"><Input type="email" value={v.email} onChange={set('email')} required /></Label>
          </div>
        )}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={f.busy}>Add</Button></div>
      </form>
    </Modal>
  )
}

function AuditLog() {
  const rows = useFetch(() => api<AuditRow[]>('/platform/audit/'), [])
  return (
    <div className="space-y-4">
      <PageHeader title="Audit log" subtitle="Every sensitive administrative action: who did what, to which record, and when. Passwords and links are never recorded." />
      <ErrorBox error={rows.error} />
      <Card className="overflow-x-auto !p-0">
        <table className="w-full min-w-[800px] text-sm">
          <thead><tr className="bg-slate-50 text-left"><th className="px-4 py-3">When</th><th className="px-4 py-3">Administrator</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Record</th><th className="px-4 py-3">Details</th></tr></thead>
          <tbody>
            {rows.data?.map((e) => (
              <tr key={e.id} className="border-t border-slate-100 align-top">
                <td className="whitespace-nowrap px-4 py-3">{new Date(e.at).toLocaleString()}</td>
                <td className="px-4 py-3">{e.actor}<div className="text-xs text-slate-500">{e.ip}</div></td>
                <td className="px-4 py-3 font-semibold">{e.action.replace(/_/g, ' ')}</td>
                <td className="px-4 py-3">{e.target}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{Object.entries(e.detail).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ')}</td>
              </tr>
            ))}
            {rows.data?.length === 0 && <tr><td className="px-4 py-6 text-center text-slate-500" colSpan={5}>Nothing recorded yet.</td></tr>}
          </tbody>
        </table>
        {rows.loading && !rows.data && <Spinner />}
      </Card>
    </div>
  )
}

/** Signed in, but there is nothing usable yet: the organization is awaiting approval, was rejected, or the user has none. */
export function PendingApproval({ org }: { org: Org | null }) {
  const { logout } = useAuth()
  const rejected = org?.approval_status === 'rejected'
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md space-y-3 text-center">
        <CardTitle title={org ? (rejected ? 'Registration not approved' : org.approval_status === 'approved' ? 'Waiting for activation' : 'Waiting for approval') : 'No organization yet'} />
        <p className="text-sm text-slate-600">
          {!org && 'Your account has no organization. Ask your administrator to add you to one.'}
          {org && !rejected && org.approval_status === 'approved' && <>Your organization <b>{org.name}</b> is approved. Its plan is activated once your administrator records your payment or authorises a trial; you can use it then.</>}
          {org && !rejected && org.approval_status !== 'approved' && <>Your organization <b>{org.name}</b> is waiting for administrator approval. You will be able to use it as soon as it is approved.</>}
          {org && rejected && <>Your organization <b>{org.name}</b> was not approved{org.approval_note ? `: ${org.approval_note}` : '.'}</>}
        </p>
        <Button variant="ghost" onClick={logout}>Sign out</Button>
      </Card>
    </div>
  )
}
