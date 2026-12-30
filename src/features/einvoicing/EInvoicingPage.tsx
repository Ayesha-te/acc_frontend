import { FormEvent, useState } from 'react'
import { api, Page } from '../../api/client'
import { Badge, Button, Card, DateRange, Drawer, EmptyState, ErrorBox, Input, KpiCard, Label, Modal, PageHeader, Pagination, SearchInput, Select, Spinner, Tabs } from '../../components/ui'
import { formatDubai, money } from '../../lib/format'
import { useDebounced } from '../../lib/useDebounced'
import { useFetch } from '../../lib/useFetch'
import { useToast } from '../../lib/toast'
import { useAuth, useCan } from '../auth/AuthContext'
import { EInvoicingSettings } from './EInvoicingSettings'

type Leg = 'na' | 'pending' | 'ok' | 'rejected' | 'failed'
export type EInv = {
  id: number; direction: 'out' | 'in'; kind: 'invoice' | 'credit_note'; number: string; issue_date: string; counterparty: string; currency: string
  amount: string; tax_amount: string; status: string; asp_status: Leg; delivery_status: Leg; fta_status: Leg; error_code: string; error_message: string
  attempts: number; next_retry_at: string | null; external_id: string; created_at: string
}
type Summary = { total: number; reported: number; pending: number; rejected: number; failed: number; received: number; outgoing: number; incoming: number; integration_status: string }
type SalesDoc = { id: number; number: string; kind: 'invoice' | 'return'; date: string; party_name: string; total: string }
type Event = { id: number; leg: string; status: string; message: string; actor_name: string | null; created_at: string }

const STATUSES: [string, string][] = [['queued', 'Pending transmission'], ['transmitting', 'Transmitting'], ['sent', 'Sent to ASP'], ['delivered', 'Delivered'], ['reported', 'Reported to FTA'], ['rejected', 'Rejected'], ['failed', 'Failed'], ['received', 'Received']]
const label = (v: string) => STATUSES.find(([s]) => s === v)?.[1] ?? v
const tone = (v: string) => (v === 'reported' || v === 'received' || v === 'delivered' ? 'paid' : v === 'rejected' || v === 'failed' ? 'overdue' : 'pending')
const LEGS: Record<Leg, string> = { na: 'n/a', pending: 'Pending', ok: 'Done', rejected: 'Rejected', failed: 'Failed' }

const api2 = {
  list: (query: Record<string, string | number>) => api<Page<EInv>>('/einvoices/', { query }),
  summary: () => api<Summary>('/einvoices/summary/'),
  events: (id: number) => api<Event[]>(`/einvoices/${id}/events/`),
  act: (id: number, what: 'retry' | 'refresh') => api<EInv>(`/einvoices/${id}/${what}/`, { method: 'POST', body: {} }),
  salesDocs: (search: string) => api<Page<SalesDoc>>('/sales/invoices/', { query: { status: 'posted', search, page_size: 50 } }),
  queue: (sales_invoice: string) => api<EInv>('/einvoices/queue/', { method: 'POST', body: { sales_invoice } }),
  receive: (xml: string) => api<EInv>('/einvoices/receive/', { method: 'POST', body: { xml } }),
}

export function EInvoicingPage() {
  const [tab, setTab] = useState('centre')
  const can = useCan()
  return (
    <div>
      <PageHeader title="E-Invoicing Centre" subtitle="Outgoing and incoming electronic invoices, and their transmission, delivery and tax-reporting status." />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: 'centre', label: 'Invoices' }, ...(can('einvoicing', 'manage') ? [{ value: 'settings', label: 'Settings & onboarding' }] : [])]} /></div>
      {tab === 'centre' ? <Centre /> : <EInvoicingSettings />}
    </div>
  )
}

function LegBadge({ name, v }: { name: string; v: Leg }) {
  return <span className="inline-flex items-center gap-1 text-xs"><span className="text-slate-500">{name}</span><Badge value={LEGS[v]} tone={v === 'ok' ? 'paid' : v === 'rejected' || v === 'failed' ? 'overdue' : 'pending'} /></span>
}

function Centre() {
  const { org } = useAuth()
  const can = useCan()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [direction, setDirection] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [min, setMin] = useState('')
  const [max, setMax] = useState('')
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [open, setOpen] = useState<EInv | null>(null)
  const [dialog, setDialog] = useState<'queue' | 'receive' | null>(null)
  const q = useDebounced(search)
  const sum = useFetch(() => api2.summary(), [org?.id, version])
  const list = useFetch(() => api2.list({ page, page_size: 25, search: q, status, direction, issue_date__gte: from, issue_date__lte: to, amount__gte: min, amount__lte: max }),
    [org?.id, page, q, status, direction, from, to, min, max, version])
  const reset = () => setPage(1)
  const s = sum.data
  return (
    <div className="space-y-4">
      {s && s.integration_status !== 'active' && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">E-invoicing is <strong>not active</strong> for this organization, so nothing can be transmitted yet. Finish the onboarding stages in Settings &amp; onboarding. This software is not FTA-certified and needs an accredited ASP connection before it can be used for compliance.</p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Total e-invoices" icon="invoice" tone="violet" value={s?.total ?? '—'} foot={s ? <span>{s.outgoing} out · {s.incoming} in</span> : undefined} />
        <KpiCard label="Successfully reported" icon="checkCircle" tone="green" value={s?.reported ?? '—'} onClick={() => { setStatus('reported'); reset() }} />
        <KpiCard label="Pending transmission" icon="clock" tone="amber" value={s?.pending ?? '—'} />
        <KpiCard label="Rejected" icon="alert" tone="rose" value={s ? s.rejected + s.failed : '—'} foot={s?.failed ? <span>{s.failed} failed</span> : undefined} onClick={() => { setStatus('rejected'); reset() }} />
      </div>
      <Card className="flex flex-wrap items-center gap-2">
        <SearchInput className="min-w-[12rem] flex-1" placeholder="Invoice number or customer / supplier…" aria-label="Search" value={search} onChange={(e) => { setSearch(e.target.value); reset() }} />
        <Select className="!w-48" aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); reset() }}><option value="">All statuses</option>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Select className="!w-40" aria-label="Direction" value={direction} onChange={(e) => { setDirection(e.target.value); reset() }}><option value="">In and out</option><option value="out">Outgoing</option><option value="in">Incoming</option></Select>
        <DateRange from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); reset() }} />
        <Input className="!w-28" type="number" placeholder="Min amount" aria-label="Minimum amount" value={min} onChange={(e) => { setMin(e.target.value); reset() }} />
        <Input className="!w-28" type="number" placeholder="Max amount" aria-label="Maximum amount" value={max} onChange={(e) => { setMax(e.target.value); reset() }} />
        {can('einvoicing', 'create') && <><Button onClick={() => setDialog('queue')}>Send an invoice</Button><Button variant="ghost" onClick={() => setDialog('receive')}>Record incoming</Button></>}
      </Card>
      <ErrorBox error={list.error} />
      <h2 className="text-base font-bold text-slate-900">Recent transactions</h2>
      <Card className="overflow-x-auto !p-0">
        <table className="w-full min-w-[900px] text-sm">
          <thead><tr className="bg-slate-50 text-left"><th className="px-4 py-3">Invoice</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Customer / supplier</th><th className="px-4 py-3">Date</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">ASP · Delivery · FTA</th></tr></thead>
          <tbody>
            {list.data?.results.map((e) => (
              <tr key={e.id} onClick={() => setOpen(e)} className="cursor-pointer border-t border-slate-100 hover:bg-indigo-50/50">
                <td className="px-4 py-3 font-bold text-indigo-800">{e.number}</td>
                <td className="px-4 py-3">{e.direction === 'out' ? 'Sales' : 'Purchase'} {e.kind === 'credit_note' ? 'credit note' : 'invoice'}</td>
                <td className="px-4 py-3">{e.counterparty}</td>
                <td className="whitespace-nowrap px-4 py-3">{e.issue_date}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{e.currency} {money(e.amount)}</td>
                <td className="px-4 py-3"><Badge value={label(e.status)} tone={tone(e.status)} />{e.error_message && <div className="mt-1 max-w-xs truncate text-xs text-rose-700" title={e.error_message}>{e.error_message}</div>}</td>
                <td className="space-y-0.5 px-4 py-3"><LegBadge name="ASP" v={e.asp_status} /><br /><LegBadge name="Buyer" v={e.delivery_status} /><br /><LegBadge name="FTA" v={e.fta_status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.loading && !list.data && <Spinner />}
        {list.data && !list.data.results.length && <EmptyState title="No e-invoices" text="Nothing matches these filters." />}
      </Card>
      {!!list.data && list.data.count > 25 && <div className="flex justify-end"><Pagination page={page} pages={Math.ceil(list.data.count / 25)} onPage={setPage} /></div>}
      {open && <Detail row={open} onClose={() => setOpen(null)} onChanged={(e) => { setOpen(e); setVersion((v) => v + 1) }} />}
      {dialog && <ActionDialog kind={dialog} onClose={() => setDialog(null)} onDone={() => { setDialog(null); setVersion((v) => v + 1) }} />}
    </div>
  )
}

function Detail({ row, onClose, onChanged }: { row: EInv; onClose(): void; onChanged(e: EInv): void }) {
  const can = useCan()
  const toast = useToast()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const events = useFetch(() => api2.events(row.id), [row.id, row.status, row.attempts])
  const act = async (what: 'retry' | 'refresh') => {
    setBusy(true); setError(null)
    try { onChanged(await api2.act(row.id, what)); toast.success(what === 'retry' ? 'Retried' : 'Status refreshed') } catch (e: any) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <Drawer title={row.number} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2"><Badge value={label(row.status)} tone={tone(row.status)} /><span className="text-slate-500">{row.direction === 'out' ? 'Outgoing' : 'Incoming'} · {row.kind === 'credit_note' ? 'Credit note' : 'Invoice'}</span></div>
        <p>{row.counterparty} · <strong>{row.currency} {money(row.amount)}</strong> (tax {money(row.tax_amount)}) · {row.issue_date}</p>
        <div className="space-y-1"><LegBadge name="ASP transmission" v={row.asp_status} /><br /><LegBadge name="Buyer delivery" v={row.delivery_status} /><br /><LegBadge name="FTA tax reporting" v={row.fta_status} /></div>
        {row.error_message && <p className="rounded-xl bg-rose-50 p-3 text-rose-900"><strong>{row.error_code || 'Error'}</strong>: {row.error_message}</p>}
        {row.external_id && <p className="text-slate-500">ASP reference: {row.external_id}</p>}
        {row.status === 'queued' && row.next_retry_at && <p className="text-slate-600">Attempt {row.attempts} failed. Next automatic retry {formatDubai(row.next_retry_at)}.</p>}
        <ErrorBox error={error} />
        <div className="flex flex-wrap gap-2">
          {can('einvoicing', 'edit') && (row.status === 'failed' || row.status === 'rejected') && row.direction === 'out' && <Button disabled={busy} onClick={() => act('retry')}>{row.status === 'rejected' ? 'Regenerate and resend' : 'Retry now'}</Button>}
          {can('einvoicing', 'edit') && (row.status === 'sent' || row.status === 'delivered') && <Button variant="ghost" disabled={busy} onClick={() => act('refresh')}>Check status</Button>}
        </div>
        <section><h3 className="mb-2 font-semibold text-slate-700">Status history</h3><ErrorBox error={events.error} />
          <ol className="space-y-2 border-l border-slate-200 pl-3">
            {events.data?.map((e) => <li key={e.id}><div className="font-medium">{label(e.status)} <span className="text-xs font-normal text-slate-500">({e.leg})</span></div><div className="text-slate-600">{e.message}</div><div className="text-xs text-slate-400">{formatDubai(e.created_at)}{e.actor_name ? ` · ${e.actor_name}` : ''}</div></li>)}
          </ol>
        </section>
      </div>
    </Drawer>
  )
}

function ActionDialog({ kind, onClose, onDone }: { kind: 'queue' | 'receive'; onClose(): void; onDone(): void }) {
  const toast = useToast()
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const docs = useFetch(() => (kind === 'queue' ? api2.salesDocs(q) : Promise.resolve(null)), [kind, q])
  const go = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { if (kind === 'queue') await api2.queue(value); else await api2.receive(value); toast.success(kind === 'queue' ? 'Queued for transmission' : 'Recorded'); onDone() } catch (err: any) { setError(err.message); setBusy(false) }
  }
  return (
    <Modal title={kind === 'queue' ? 'Send a sales invoice or credit note' : 'Record an incoming invoice'} onClose={onClose}>
      <form className="space-y-3" onSubmit={go}>
        <ErrorBox error={error} />
        {kind === 'queue'
          ? <>
              <SearchInput placeholder="Invoice number or customer…" aria-label="Search sales invoices" value={search} onChange={(e) => { setSearch(e.target.value); setValue('') }} />
              <ErrorBox error={docs.error} />
              <Label text="Sales invoice" hint="Posted sales invoices and returns. Search to find an older one.">
                <Select value={value} onChange={(e) => setValue(e.target.value)} required>
                  <option value="">{docs.loading ? 'Loading…' : docs.data?.results.length ? 'Choose an invoice…' : 'No posted invoices found'}</option>
                  {docs.data?.results.map((d) => <option key={d.id} value={d.id}>{d.number}{d.kind === 'return' ? ' (return)' : ''} · {d.party_name} · {money(d.total)} · {d.date}</option>)}
                </Select>
              </Label>
            </>
          : <Label text="Invoice XML (UBL)" hint="Paste the received UBL invoice or credit note."><textarea className="h-48 w-full rounded-xl border border-slate-200 p-2 font-mono text-xs" value={value} onChange={(e) => setValue(e.target.value)} required /></Label>}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={busy || !value.trim()}>{busy ? 'Working…' : kind === 'queue' ? 'Send' : 'Record'}</Button></div>
      </form>
    </Modal>
  )
}
