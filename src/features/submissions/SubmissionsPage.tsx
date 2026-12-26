import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api/client'
import { AuditList, AuditRow } from '../../components/EditHistory'
import { Button, Card, DateRange, Drawer, EmptyState, ErrorBox, Input, Label, PageHeader, Pagination, SearchInput, Select, Spinner } from '../../components/ui'
import { formatDubai, money } from '../../lib/format'
import { useDebounced } from '../../lib/useDebounced'
import { useFetch } from '../../lib/useFetch'
import { useToast } from '../../lib/toast'
import { useAuth, useCan } from '../auth/AuthContext'
import { amountText, STATUSES, StatusBadge, Submission, SubmissionFile, submissions } from './shared'

/** Accounting's inbox of invoices sent by the sales team. Nothing here posts to the books. */
export function SubmissionsPage() {
  const { org } = useAuth()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [person, setPerson] = useState('')
  const [customer, setCustomer] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [open, setOpen] = useState<Submission | null>(null)
  const q = useDebounced(search)
  const list = useFetch(() => submissions.list({ page, page_size: 25, search: q, status, submitted_by: person, customer, created_at__date__gte: from, created_at__date__lte: to }),
    [org?.id, page, q, status, person, customer, from, to, version])
  const people = useFetch(() => submissions.options(''), [org?.id, version])
  const reset = () => setPage(1)
  return (
    <div>
      <PageHeader title="Sales submissions" subtitle="Invoices sent by the sales team. Process creates and posts the sales invoice automatically." />
      <Card className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput className="min-w-[12rem] flex-1" placeholder="Search invoice number…" aria-label="Search invoice number" value={search} onChange={(e) => { setSearch(e.target.value); reset() }} />
        <Select className="!w-40" aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); reset() }}>
          <option value="">All statuses</option>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <Select className="!w-44" aria-label="Salesperson" value={person} onChange={(e) => { setPerson(e.target.value); reset() }}>
          <option value="">All salespeople</option>{people.data?.salespeople.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select className="!w-44" aria-label="Customer" value={customer} onChange={(e) => { setCustomer(e.target.value); reset() }}>
          <option value="">All customers</option>{people.data?.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <DateRange from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); reset() }} />
      </Card>
      <ErrorBox error={list.error} />
      <Card className="overflow-x-auto !p-0">
        <table className="w-full min-w-[820px] text-sm">
          <thead><tr className="bg-slate-50 text-left"><th className="px-4 py-3">Invoice number</th><th className="px-4 py-3">Customer</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Submitted by</th><th className="px-4 py-3">Submitted</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Sales invoice</th></tr></thead>
          <tbody>
            {list.data?.results.map((s) => (
              <tr key={s.id} onClick={() => setOpen(s)} className="cursor-pointer border-t border-slate-100 hover:bg-indigo-50/50">
                <td className="px-4 py-3"><button type="button" className="font-bold text-indigo-800">{s.invoice_number}</button></td>
                <td className="px-4 py-3">{s.customer_name ?? '—'}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{amountText(s.amount, org?.base_currency)}</td>
                <td className="px-4 py-3">{s.submitted_by_name ?? '—'}</td>
                <td className="whitespace-nowrap px-4 py-3">{formatDubai(s.submitted_at)}</td>
                <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                <td className="px-4 py-3">{s.sales_invoice_number ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.loading && !list.data && <Spinner />}
        {list.data && !list.data.results.length && <EmptyState title="No submissions" text="Nothing matches these filters." />}
      </Card>
      {!!list.data && list.data.count > 25 && <div className="mt-3 flex justify-end"><Pagination page={page} pages={Math.ceil(list.data.count / 25)} onPage={setPage} /></div>}
      {open && <ReviewDrawer row={open} onClose={() => setOpen(null)} onSaved={(s) => { setOpen(s); setVersion((v) => v + 1) }} />}
    </div>
  )
}

function ReviewDrawer({ row, onClose, onSaved }: { row: Submission; onClose(): void; onSaved(s: Submission): void }) {
  const can = useCan()
  const { org } = useAuth()
  const toast = useToast()
  const canProcess = can('sales_submissions', 'edit') && can('sales_invoices', 'create')
  const canEdit = can('sales_submissions', 'edit')
  const canLink = canEdit && can('sales_invoices', 'view')
  const [feedback, setFeedback] = useState(row.feedback)
  const [notes, setNotes] = useState(row.internal_notes ?? '')
  const [q, setQ] = useState('')
  const [invoice, setInvoice] = useState(String(row.sales_invoice ?? ''))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const dq = useDebounced(q)
  const options = useFetch(() => submissions.options(dq), [dq])
  const history = useFetch(() => api<AuditRow[]>(`/sales-submissions/${row.id}/history/`), [row.id, row.status, row.reviewed_at])
  const final = row.status === 'processed' || row.status === 'rejected'
  const save = async (status?: string) => {
    setBusy(true); setError(null)
    try {
      const body: Record<string, unknown> = { status, feedback, internal_notes: notes }
      if (canLink && row.status !== 'rejected' && status !== 'rejected' && invoice !== String(row.sales_invoice ?? '')) body.sales_invoice = invoice ? Number(invoice) : null
      onSaved(await submissions.review(row.id, body))
      toast.success('Saved')
    } catch (e: any) { setError(e.message) } finally { setBusy(false) }
  }
  const process = async () => {
    setBusy(true); setError(null)
    try {
      const done = await submissions.process(row.id)
      onSaved(done)
      toast.success(`Processed: sales invoice ${done.sales_invoice_number} created and posted`)
    } catch (e: any) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <Drawer title={row.invoice_number} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2 text-slate-600"><StatusBadge status={row.status} /><span>by {row.submitted_by_name ?? '—'} · {formatDubai(row.submitted_at)}</span></div>
        <p className="text-slate-700">Customer: <strong>{row.customer_name ?? '—'}</strong> · Amount: <strong>{amountText(row.amount, org?.base_currency)}</strong></p>
        {row.sales_invoice_number && <p>Sales invoice: <Link className="font-semibold text-indigo-700 underline" to={`/sales?search=${encodeURIComponent(row.sales_invoice_number)}`}>{row.sales_invoice_number}</Link>{row.sales_invoice_status === 'void' && ' (void)'}</p>}
        {row.notes && <p className="rounded-xl bg-slate-50 p-3">Salesperson’s notes: {row.notes}</p>}
        <SubmissionFile row={row} />
        <ErrorBox error={error} />
        {canEdit ? (
          <>
            <Label text="Feedback to the salesperson" hint="Required when rejecting"><Input value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={500} /></Label>
            <Label text="Internal notes (accounting only)"><Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></Label>
            {canLink && row.status !== 'rejected' && (
              <div className="space-y-2">
                <Label text="Linked sales invoice" hint="Optional. Link it once the invoice has been entered.">
                  <Input placeholder="Search by invoice number or customer…" value={q} onChange={(e) => setQ(e.target.value)} />
                </Label>
                <Select aria-label="Linked sales invoice" value={invoice} onChange={(e) => setInvoice(e.target.value)}>
                  <option value="">Not linked</option>
                  {row.sales_invoice && !options.data?.invoices.some((i) => i.id === row.sales_invoice) && <option value={row.sales_invoice}>{row.sales_invoice_number} ({row.sales_invoice_status})</option>}
                  {options.data?.invoices.map((i) => <option key={i.id} value={i.id}>{i.number} · {i.party} · {money(i.total)}</option>)}
                </Select>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} variant="ghost" onClick={() => save()}>Save</Button>
              {!final && row.status !== 'in_review' && <Button disabled={busy} variant="ghost" onClick={() => save('in_review')}>Start review</Button>}
              {!final && row.status === 'in_review' && <Button disabled={busy} variant="ghost" onClick={() => save('pending')}>Back to pending</Button>}
              {!final && canProcess && <Button disabled={busy} onClick={process}>Process (create and post invoice)</Button>}
              {!final && <Button disabled={busy} variant="ghost" onClick={() => save('processed')}>Mark processed without invoice</Button>}
              {!final && <Button disabled={busy || !feedback.trim()} variant="danger" onClick={() => save('rejected')}>Reject</Button>}
            </div>
          </>
        ) : (
          <>
            {row.feedback && <p>Feedback: {row.feedback}</p>}
            {row.internal_notes && <p>Internal notes: {row.internal_notes}</p>}
          </>
        )}
        {row.processed_by_name && <p className="text-slate-500">Processed by {row.processed_by_name} · {formatDubai(row.processed_at!)}</p>}
        <section><h3 className="mb-2 font-semibold text-slate-700">History</h3><ErrorBox error={history.error} /><AuditList rows={history.data ?? []} /></section>
      </div>
    </Drawer>
  )
}
