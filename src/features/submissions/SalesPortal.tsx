import { FormEvent, useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/icons'
import { Button, Card, Drawer, EmptyState, ErrorBox, Input, KpiCard, Label, Modal, PageHeader, Pagination, Select, Spinner } from '../../components/ui'
import { formatDubai } from '../../lib/format'
import { useDebounced } from '../../lib/useDebounced'
import { useFetch } from '../../lib/useFetch'
import { useToast } from '../../lib/toast'
import { useAuth } from '../auth/AuthContext'
import { amountText, MAX_BYTES, PortalInfo, Preview, StatusBadge, Submission, SubmissionBell, SubmissionFile, submissions } from './shared'

const TABS: [string, string][] = [['/', 'Dashboard'], ['/submit', 'Submit invoice'], ['/mine', 'My submissions']]

/** Everything a "sales" member sees. No accounting navigation, pages or data exist in this shell. */
export function SalesPortal() {
  const { org, orgs, selectOrg, logout } = useAuth()
  const navigate = useNavigate()
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-white/60 bg-[#f7f5fe]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="truncate font-bold text-slate-900">Sales Portal</div>
            {orgs.length > 1
              ? <select value={org?.id ?? ''} onChange={(e) => selectOrg(Number(e.target.value))} aria-label="Organization" className="max-w-full bg-transparent text-xs text-slate-500">{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
              : <div className="truncate text-xs text-slate-500">{org?.name}</div>}
          </div>
          {org && <SubmissionBell orgId={org.id} onOpen={() => navigate('/mine')} />}
          <Button variant="ghost" onClick={() => logout()}><Icon name="logout" size={16} />Sign out</Button>
        </div>
        <nav className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-4 pb-2">
          {TABS.map(([to, label]) => (
            <NavLink key={to} to={to} end className={({ isActive }) => `whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${isActive ? 'bg-btn-violet text-white' : 'text-slate-600 hover:bg-white'}`}>{label}</NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-5">
        <Routes>
          <Route index element={<PortalDashboard key={org?.id} />} />
          <Route path="submit" element={<SubmitInvoice key={org?.id} />} />
          <Route path="mine" element={<MySubmissions key={org?.id} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}

/** The number to use next, as big as it can be: this is the one thing a salesperson has to get right. */
function NextNumber({ info }: { info: PortalInfo }) {
  if (!info.managed) return null
  const exhausted = info.next_number === null
  return (
    <div className="bg-hero-violet rounded-3xl p-5 shadow-card ring-1 ring-fuchsia-200/50">
      <div className="text-sm font-semibold text-slate-700">{exhausted ? 'No invoice numbers left' : 'Your next invoice number'}</div>
      <div className="mt-1 text-5xl font-extrabold tracking-tight text-indigo-800 tabular-nums sm:text-6xl" aria-live="polite">{exhausted ? '—' : info.next_number}</div>
      <div className="mt-2 text-sm text-slate-600">
        {exhausted ? 'Ask accounting to allocate a new range.' : <>Assigned {info.ranges.map((r) => `${r.start}–${r.end}`).join(', ')} · {info.remaining} remaining</>}
      </div>
    </div>
  )
}

function PortalDashboard() {
  const navigate = useNavigate()
  const { data, loading, error } = useFetch(() => submissions.portal(), [])
  return (
    <div className="space-y-4">
      <PageHeader title="Dashboard" subtitle="Invoices you have sent to accounting" actions={<Button onClick={() => navigate('/submit')}><Icon name="plus" size={16} />Submit invoice</Button>} />
      <ErrorBox error={error} />
      {loading && !data && <Spinner />}
      {data && (
        <>
          <NextNumber info={data} />
          <div className="grid gap-3 sm:grid-cols-2">
            {data.managed && <>
              <KpiCard label="Assigned range" icon="file" tone="violet" value={data.ranges.map((r) => `${r.start}–${r.end}`).join(', ') || '—'} />
              <KpiCard label="Remaining numbers" icon="clock" tone="amber" value={data.remaining} />
              <KpiCard label="Used numbers" icon="checkCircle" tone="green" value={data.used} />
              <KpiCard label="Cancelled numbers" icon="ban" tone="rose" value={data.cancelled_numbers} />
            </>}
            <div className="sm:col-span-2"><KpiCard label="Total submissions" icon="invoice" tone="violet" value={data.submissions.total} /></div>
            <KpiCard label="Pending" icon="clock" tone="amber" value={data.submissions.pending + data.submissions.in_review} foot={data.submissions.in_review ? <span>{data.submissions.in_review} in review</span> : undefined} />
            <KpiCard label="Processed" icon="checkCircle" tone="green" value={data.submissions.processed} />
            <div className="sm:col-span-2"><KpiCard label="Rejected" icon="alert" tone="rose" value={data.submissions.rejected} /></div>
          </div>
        </>
      )}
    </div>
  )
}

function CustomerPicker({ value, name, onChange }: { value: string; name: string; onChange(id: string, name: string): void }) {
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const list = useFetch(() => submissions.customers(dq), [dq])
  return (
    <div className="space-y-2">
      {value ? (
        <div className="flex items-center justify-between rounded-xl bg-indigo-50 px-3 py-2 text-sm"><span className="font-semibold text-indigo-900">{name}</span>
          <button type="button" className="text-xs font-semibold text-indigo-700 underline" onClick={() => onChange('', '')}>Change</button></div>
      ) : (
        <>
          <Input placeholder="Search customers…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
          <ul role="listbox" aria-label="Customers" className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
            {list.data?.map((c) => <li key={c.id}><button type="button" role="option" aria-selected={false} onClick={() => onChange(String(c.id), c.name)} className="block w-full px-3 py-2.5 text-left text-sm hover:bg-indigo-50">{c.name}</button></li>)}
            {list.data && !list.data.length && <li className="px-3 py-3 text-sm text-slate-500">No customers found. Ask accounting to add the customer.</li>}
            {list.loading && !list.data && <li className="px-3 py-3 text-sm text-slate-500">Loading…</li>}
          </ul>
          <ErrorBox error={list.error} />
        </>
      )}
    </div>
  )
}

function CancelNumber({ number, onClose, onDone }: { number: number; onClose(): void; onDone(): void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const go = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { await submissions.cancelNumber(reason); toast.success(`Invoice ${number} marked as cancelled`); onDone() } catch (err: any) { setError(err.message); setBusy(false) }
  }
  return (
    <Modal title={`Cancel invoice ${number}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={go}>
        <p className="text-sm text-slate-600">This number is recorded as cancelled and never used again. Your next number moves on.</p>
        <ErrorBox error={error} />
        <Label text="Reason (required)"><Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required /></Label>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Keep it</Button><Button variant="danger" disabled={busy || reason.trim().length < 3}>{busy ? 'Cancelling…' : 'Cancel this number'}</Button></div>
      </form>
    </Modal>
  )
}

function SubmitInvoice() {
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const resubmit = params.get('resubmit') ?? ''
  const [version, setVersion] = useState(0)
  const info = useFetch(() => submissions.portal(), [version])
  const [number, setNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [amount, setAmount] = useState('')
  const [customer, setCustomer] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [branch, setBranch] = useState('')
  const [branches, setBranches] = useState<{ id: number; name: string }[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  useEffect(() => {
    if (!file) return setUrl(null)
    const made = URL.createObjectURL(file)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [file])
  useEffect(() => { submissions.myBranches().then(setBranches).catch(() => setBranches([])) }, [])
  const p = info.data
  const managed = !!p?.managed
  const assigned = resubmit ? Number(resubmit) : p?.next_number ?? null
  const pick = (f: File | undefined) => {
    setError(null)
    if (!f) return
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(f.type)) return setError('Choose a JPG, PNG or PDF file.')
    if (f.size > MAX_BYTES) return setError('The file is larger than 10 MB.')
    setFile(f)
  }
  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (!file) return setError('Attach a photo or PDF of the invoice.')
    if (!customer) return setError('Choose the customer.')
    setBusy(true); setError(null)
    try {
      await submissions.create(file, {
        invoice_number: managed ? String(assigned ?? '') : number, customer, amount, notes,
        ...(resubmit ? { resubmit } : {}), ...(branch ? { branch } : {}),
      })
      toast.success('Sent to accounting')
      navigate('/mine')
    } catch (err: any) { setError(err.message); setBusy(false); setVersion((v) => v + 1) }
  }
  const choose = 'inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm focus-within:ring-2 focus-within:ring-indigo-500'
  if (info.loading && !p) return <Spinner />
  const blocked = managed && assigned === null
  return (
    <form className="max-w-xl space-y-4" onSubmit={send}>
      <PageHeader title="Submit invoice" subtitle="Check the details. They cannot be changed after sending." />
      <ErrorBox error={error ?? info.error} />
      {managed && p && (
        <>
          <NextNumber info={resubmit ? { ...p, next_number: Number(resubmit) } : p} />
          {resubmit && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">You are sending invoice {resubmit} again after accounting rejected it.</p>}
        </>
      )}
      <Card className="space-y-4">
        {!managed && <Label text="Invoice number"><Input value={number} onChange={(e) => setNumber(e.target.value)} maxLength={64} required autoFocus /></Label>}
        <Label text="Customer"><CustomerPicker value={customer} name={customerName} onChange={(id, n) => { setCustomer(id); setCustomerName(n) }} /></Label>
        <Label text={`Invoice amount${p?.currency ? ` (${p.currency})` : ''}`} hint="The total shown on your invoice, including tax.">
          <Input type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </Label>
        <div>
          <div className="mb-1 text-sm font-medium text-slate-700">Invoice photo or document</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={choose}><Icon name="eye" size={17} />Take photo<input type="file" accept="image/jpeg,image/png" capture="environment" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} /></label>
            <label className={choose}><Icon name="file" size={17} />Choose file<input type="file" accept="image/jpeg,image/png,application/pdf" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} /></label>
          </div>
          <p className="mt-1 text-xs text-slate-500">JPG, PNG or PDF, up to 10 MB.</p>
        </div>
        {file && url && <div className="space-y-1"><Preview url={url} type={file.type} name={file.name} /><p className="text-xs text-slate-500">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</p></div>}
        {branches.length > 1 && <Label text="Branch"><Select required value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">Select…</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Label>}
        <Label text="Notes (optional)"><Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} /></Label>
      </Card>
      <div className="flex flex-wrap items-center gap-3">
        <Button className="w-full sm:w-auto" disabled={busy || blocked || !customer || !amount || !file || (!managed && !number.trim())}>{busy ? 'Sending…' : managed && assigned ? `Send invoice ${assigned} to accounting` : 'Send to accounting'}</Button>
        {managed && !resubmit && assigned !== null && <Button type="button" variant="ghost" onClick={() => setCancelling(true)}><Icon name="ban" size={16} />Mark invoice {assigned} as cancelled</Button>}
      </div>
      {cancelling && assigned !== null && <CancelNumber number={assigned} onClose={() => setCancelling(false)} onDone={() => { setCancelling(false); setVersion((v) => v + 1) }} />}
    </form>
  )
}

function MySubmissions() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<Submission | null>(null)
  const { data, loading, error } = useFetch(() => submissions.list({ mine: 1, page, page_size: 20 }), [page])
  const portal = useFetch(() => submissions.portal(), [])
  const currency = portal.data?.currency
  const again = (s: Submission) => portal.data?.resubmittable.includes(Number(s.invoice_number)) ? Number(s.invoice_number) : null
  return (
    <div>
      <PageHeader title="My submissions" />
      <ErrorBox error={error} />
      {loading && !data && <Spinner />}
      {data && !data.results.length && <EmptyState title="Nothing submitted yet" text="Invoices you send to accounting appear here." />}
      <ul className="space-y-2">
        {data?.results.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => setOpen(s)} className="w-full rounded-2xl bg-white/90 p-4 text-left shadow-card ring-1 ring-slate-200/60 hover:ring-indigo-200">
              <span className="flex items-center justify-between gap-3"><span className="min-w-0 truncate font-bold text-indigo-800">{s.invoice_number}</span><StatusBadge status={s.status} /></span>
              <span className="block text-sm text-slate-700">{s.customer_name ?? '—'} · {amountText(s.amount, currency)}</span>
              <span className="block text-xs text-slate-500">{formatDubai(s.submitted_at)} · {s.file_name}</span>
              {s.feedback && <span className="mt-1 block text-sm text-slate-700">Accounting: {s.feedback}</span>}
            </button>
          </li>
        ))}
      </ul>
      {!!data && data.count > 20 && <div className="mt-3 flex justify-center"><Pagination page={page} pages={Math.ceil(data.count / 20)} onPage={setPage} /></div>}
      {open && (
        <Drawer title={open.invoice_number} onClose={() => setOpen(null)}>
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2"><StatusBadge status={open.status} /><span className="text-slate-500">{formatDubai(open.submitted_at)}</span></div>
            <p className="text-slate-700">Customer: <strong>{open.customer_name ?? '—'}</strong> · Amount: <strong>{amountText(open.amount, currency)}</strong></p>
            {open.feedback && <p className="rounded-xl bg-amber-50 p-3 text-amber-900">Accounting: {open.feedback}</p>}
            {open.status === 'rejected' && (again(open) !== null
              ? <Button onClick={() => navigate(`/submit?resubmit=${open.invoice_number}`)}>Send {open.invoice_number} again, corrected</Button>
              : <p className="text-slate-600">To correct it, submit the invoice again.</p>)}
            {open.notes && <p className="text-slate-700">Your notes: {open.notes}</p>}
            <SubmissionFile row={open} />
          </div>
        </Drawer>
      )}
    </div>
  )
}
