import { useEffect, useState } from 'react'
import { api, apiBlob, apiUpload, Page } from '../../api/client'
import { Icon } from '../../components/icons'
import { Badge, ErrorBox, Spinner, useDismiss } from '../../components/ui'
import { formatDubai } from '../../lib/format'

export type Status = 'pending' | 'in_review' | 'processed' | 'rejected'
export const STATUSES: [Status, string][] = [['pending', 'Pending'], ['in_review', 'In review'], ['processed', 'Processed'], ['rejected', 'Rejected']]
export type Submission = {
  id: number; invoice_number: string; notes: string; file_name: string; content_type: string; size: number; status: Status; feedback: string
  branch: number | null; customer: number | null; customer_name: string | null; amount: string | null; submitted_by: number | null; submitted_by_name: string | null; submitted_at: string
  // accounting only
  internal_notes?: string; reviewed_by_name?: string | null; reviewed_at?: string | null; processed_by_name?: string | null; processed_at?: string | null
  sales_invoice?: number | null; sales_invoice_number?: string | null; sales_invoice_status?: string | null
}
export type Summary = Record<Status | 'total', number>
export const MAX_BYTES = 10 * 1024 * 1024

export type PortalInfo = {
  managed: boolean; currency: string; next_number: number | null; allocated: number; used: number; cancelled_numbers: number; remaining: number
  ranges: { id: number; start: number; end: number; total: number; used: number; cancelled: number; remaining: number; last_used: number | null; next: number | null }[]
  resubmittable: number[]; submissions: Summary
}
export type NumberRange = {
  id: number; salesperson: number; salesperson_name: string; start_no: number; end_no: number; next_no: number
  stats: { total: number; used: number; cancelled: number; remaining: number; last_used: number | null; next: number | null }
}
export type NumberUse = { number: number; kind: 'submitted' | 'cancelled'; reason: string; used_by: string | null; at: string; submission: number | null; status: Status | null; customer: string | null; amount: string | null }

export const submissions = {
  list: (query: Record<string, string | number | undefined>) => api<Page<Submission>>('/sales-submissions/', { query }),
  summary: (query: Record<string, string | undefined> = {}) => api<Summary>('/sales-submissions/summary/', { query }),
  create: (file: File, fields: Record<string, string>) => apiUpload<Submission>('/sales-submissions/', file, fields),
  review: (id: number, body: Record<string, unknown>) => api<Submission>(`/sales-submissions/${id}/review/`, { method: 'POST', body }),
  options: (q: string) => api<{ salespeople: { id: number; name: string }[]; customers: { id: number; name: string }[]; invoices: { id: number; number: string; party: string; date: string; total: string }[] }>('/sales-submissions/reviewer-options/', { query: { q } }),
  process: (id: number) => api<Submission>(`/sales-submissions/${id}/process/`, { method: 'POST', body: {} }),
  get: (id: number) => api<Submission>(`/sales-submissions/${id}/`),
  portal: () => api<PortalInfo>('/sales-submissions/portal/'),
  cancelNumber: (reason: string) => api<{ number: number }>('/sales-submissions/cancel-number/', { method: 'POST', body: { reason } }),
  customers: (search: string) => api<{ id: number; name: string }[]>('/sales-submissions/customers/', { query: { search } }),
  myBranches: () => api<{ id: number; name: string }[]>('/sales-submissions/my-branches/'),
  file: (id: number) => apiBlob(`/sales-submissions/${id}/file/`),
}

export const ranges = {
  list: () => api<NumberRange[]>('/invoice-number-ranges/'),
  create: (body: { salesperson: number; start_no: number; end_no: number }) => api<NumberRange>('/invoice-number-ranges/', { method: 'POST', body }),
  update: (id: number, body: { start_no?: number; end_no?: number }) => api<NumberRange>(`/invoice-number-ranges/${id}/`, { method: 'PATCH', body }),
  numbers: (id: number) => api<NumberUse[]>(`/invoice-number-ranges/${id}/numbers/`),
}
export const amountText = (amount: string | null | undefined, currency?: string) => (amount == null ? '—' : `${currency ? currency + ' ' : ''}${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)

export const StatusBadge = ({ status }: { status: Status }) => (
  <Badge value={STATUSES.find(([s]) => s === status)?.[1] ?? status}
    tone={status === 'processed' ? 'paid' : status === 'rejected' ? 'overdue' : status === 'in_review' ? 'open' : 'pending'} />
)

export function Preview({ url, type, name }: { url: string; type: string; name: string }) {
  return type === 'application/pdf'
    ? <iframe src={url} title={name} className="h-[60vh] w-full rounded-xl border border-slate-200" />
    : <img src={url} alt={name} className="max-h-[60vh] w-full rounded-xl border border-slate-200 object-contain" />
}

/** The stored document, fetched with the login token (there is no public link to it). */
export function SubmissionFile({ row }: { row: Submission }) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    let made: string | null = null
    setUrl(null); setError(null)
    submissions.file(row.id).then((blob) => { if (live) { made = URL.createObjectURL(blob); setUrl(made) } }).catch((e) => live && setError(e.message))
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
  }, [row.id])
  if (error) return <ErrorBox error={error} />
  if (!url) return <Spinner />
  return (
    <div className="space-y-2">
      <Preview url={url} type={row.content_type} name={row.file_name} />
      <a href={url} download={row.file_name} className="text-sm font-semibold text-indigo-700 hover:underline">Download {row.file_name}</a>
    </div>
  )
}

type Note = { id: number; message: string; submission: number; at: string; read: boolean }

export function SubmissionBell({ orgId, onOpen }: { orgId: number; onOpen(): void }) {
  const [data, setData] = useState<{ unread: number; results: Note[] } | null>(null)
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  useEffect(() => {
    let live = true
    const load = () => api<{ unread: number; results: Note[] }>('/submission-notifications/').then((d) => live && setData(d)).catch(() => undefined)
    load()
    const t = window.setInterval(load, 60000)
    return () => { live = false; window.clearInterval(t) }
  }, [orgId])
  const toggle = () => {
    setOpen(!open)
    if (!open && data?.unread) api('/submission-notifications/mark-read/', { method: 'POST', body: {} }).then(() => setData((d) => d && { ...d, unread: 0 })).catch(() => undefined)
  }
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={toggle} aria-expanded={open} aria-label={`Submission notifications${data?.unread ? `: ${data.unread} new` : ''}`}
        className="relative grid h-10 w-10 place-items-center rounded-xl text-slate-600 hover:bg-white hover:text-indigo-700">
        <Icon name="file" size={21} />
        {!!data?.unread && <span className="absolute right-1 top-1 min-w-4 rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-4 text-white">{data.unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-30 max-h-96 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-float sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80">
          <div className="px-2 py-1 text-sm font-bold text-slate-900">Invoice submissions</div>
          {!data?.results.length ? <p className="px-2 py-4 text-sm text-slate-500">Nothing yet.</p> : data.results.map((n) => (
            <button key={n.id} type="button" onClick={() => { setOpen(false); onOpen() }} className="block w-full rounded-xl px-2 py-2 text-left text-sm hover:bg-indigo-50">
              <span className={n.read ? 'text-slate-600' : 'font-semibold text-slate-900'}>{n.message}</span>
              <span className="block text-xs text-slate-400">{formatDubai(n.at)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
