import { FormEvent, useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { Icon } from '../../components/icons'
import { Button, Card, Drawer, EmptyState, ErrorBox, Input, KpiCard, Label, PageHeader, Pagination, Select, Spinner } from '../../components/ui'
import { formatDubai } from '../../lib/format'
import { useFetch } from '../../lib/useFetch'
import { useToast } from '../../lib/toast'
import { useAuth } from '../auth/AuthContext'
import { MAX_BYTES, Preview, StatusBadge, Submission, SubmissionBell, SubmissionFile, submissions } from './shared'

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

function PortalDashboard() {
  const navigate = useNavigate()
  const { data, loading, error } = useFetch(() => submissions.summary({ mine: '1' }), [])
  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Invoices you have sent to accounting" actions={<Button onClick={() => navigate('/submit')}><Icon name="plus" size={16} />Submit invoice</Button>} />
      <ErrorBox error={error} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><KpiCard label="Total submitted" icon="invoice" tone="violet" value={data?.total ?? 0} loading={loading && !data} /></div>
        <KpiCard label="Pending" icon="clock" tone="amber" value={data?.pending ?? 0} loading={loading && !data} />
        <KpiCard label="In review" icon="eye" tone="violet" value={data?.in_review ?? 0} loading={loading && !data} />
        <KpiCard label="Processed" icon="checkCircle" tone="green" value={data?.processed ?? 0} loading={loading && !data} />
        <KpiCard label="Rejected" icon="alert" tone="rose" value={data?.rejected ?? 0} loading={loading && !data} />
      </div>
    </div>
  )
}

function SubmitInvoice() {
  const navigate = useNavigate()
  const toast = useToast()
  const [number, setNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [branch, setBranch] = useState('')
  const [branches, setBranches] = useState<{ id: number; name: string }[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!file) return setUrl(null)
    const made = URL.createObjectURL(file)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [file])
  // Only the caller's own branches: the server picks automatically when there is at most one.
  useEffect(() => { submissions.myBranches().then(setBranches).catch(() => setBranches([])) }, [])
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
    setBusy(true); setError(null)
    try {
      await submissions.create(file, { invoice_number: number, notes, ...(branch ? { branch } : {}) })
      toast.success('Sent to accounting')
      navigate('/mine')
    } catch (err: any) { setError(err.message); setBusy(false) }
  }
  const choose = 'inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm focus-within:ring-2 focus-within:ring-indigo-500'
  return (
    <form className="max-w-xl space-y-4" onSubmit={send}>
      <PageHeader title="Submit invoice" subtitle="Enter the number and attach the invoice. It cannot be changed after sending." />
      <ErrorBox error={error} />
      <Card className="space-y-4">
        <Label text="Invoice number"><Input value={number} onChange={(e) => setNumber(e.target.value)} maxLength={64} required autoFocus /></Label>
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
      <Button className="w-full sm:w-auto" disabled={busy || !number.trim() || !file}>{busy ? 'Sending…' : 'Send to accounting'}</Button>
    </form>
  )
}

function MySubmissions() {
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<Submission | null>(null)
  const { data, loading, error } = useFetch(() => submissions.list({ mine: 1, page, page_size: 20 }), [page])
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
            {open.feedback && <p className="rounded-xl bg-amber-50 p-3 text-amber-900">Accounting: {open.feedback}</p>}
            {open.status === 'rejected' && <p className="text-slate-600">To correct it, submit the invoice again.</p>}
            {open.notes && <p className="text-slate-700">Your notes: {open.notes}</p>}
            <SubmissionFile row={open} />
          </div>
        </Drawer>
      )}
    </div>
  )
}
