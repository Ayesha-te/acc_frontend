import { ReactNode, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../../api/client'
import { Badge, Card, CardTitle, EmptyState, ErrorBox, PageHeader, SearchInput, Spinner } from '../../components/ui'
import { formatDubai } from '../../lib/format'
import { useFetch } from '../../lib/useFetch'
import { EInvoicingSettings } from '../einvoicing/EInvoicingSettings'

/** Everything a business entered when it registered. */
export type Client = {
  id: number; name: string; created_at: string; self_registered: boolean; base_currency: string
  owner: string | null; owner_name: string; owner_email: string | null
  requested_plan_name: string; requested_plan_price: string; requested_billing_period: string; requested_einvoicing: boolean
  subscription: { plan: string; status: string; valid_until: string; billing_period: string } | null
  last_payment: { amount: string; currency: string; paid_on: string; reference: string } | null
  tax_profile: Record<string, string>; einvoicing_status: string
}
const PROFILE: [string, string][] = [['legal_name', 'Legal business name'], ['legal_entity_type', 'Legal entity type'], ['trade_licence_no', 'Trade licence number'], ['licence_authority', 'Licensing authority'], ['trn', 'TRN / TIN'], ['address_line', 'Registered address'], ['city', 'City'], ['emirate', 'Emirate']]
const load = () => api<Client[]>('/platform/organizations/').then((list) => list.map((c) => ({ ...c, tax_profile: c.tax_profile ?? {} }))) // tolerate an API that is not updated yet
const status = (c: Client) => (c.subscription ? <Badge value={c.subscription.status} tone={c.subscription.status === 'active' ? 'paid' : 'overdue'} /> : <Badge value={c.self_registered ? 'Awaiting payment' : 'No plan'} tone="pending" />)
const plan = (c: Client) => c.requested_plan_name || c.subscription?.plan || '—'

export function Clients() {
  const rows = useFetch(load, [])
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const shown = (rows.data ?? []).filter((c) => [c.name, c.owner, c.owner_name, c.owner_email, ...Object.values(c.tax_profile)].join(' ').toLowerCase().includes(needle))
  return (
    <div className="space-y-4">
      <PageHeader title="Clients" subtitle="Every business and the details it gave when registering." />
      <SearchInput className="max-w-md" placeholder="Business, person, email, TRN…" aria-label="Search clients" value={q} onChange={(e) => setQ(e.target.value)} />
      <ErrorBox error={rows.error} />
      <Card className="overflow-x-auto !p-0">
        <table className="w-full min-w-[900px] text-sm">
          <thead><tr className="bg-slate-50 text-left"><th className="px-4 py-3">Business</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">TRN / TIN</th><th className="px-4 py-3">Package</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Registered</th></tr></thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.id} className="border-t border-slate-100 hover:bg-indigo-50">
                <td className="px-4 py-3"><Link to={`/admin/clients/${c.id}`} className="font-bold text-indigo-800 underline">{c.name}</Link></td>
                <td className="px-4 py-3">{c.owner_name || c.owner}<div className="text-xs text-slate-500">{c.owner_email}</div></td>
                <td className="px-4 py-3 tabular-nums">{c.tax_profile.trn || '—'}</td>
                <td className="px-4 py-3">{plan(c)}</td>
                <td className="px-4 py-3">{status(c)}</td>
                <td className="whitespace-nowrap px-4 py-3">{formatDubai(c.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.loading && !rows.data && <Spinner />}
        {rows.data && !shown.length && <EmptyState title="No clients" text="Nothing matches." />}
      </Card>
    </div>
  )
}

function Facts({ title, items }: { title: string; items: [string, ReactNode][] }) {
  return (
    <Card>
      <CardTitle title={title} />
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {items.map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="break-words font-semibold text-slate-900">{v || '—'}</dd></div>)}
      </dl>
    </Card>
  )
}

export function ClientDetail() {
  const { id } = useParams()
  const rows = useFetch(load, [id])
  const c = rows.data?.find((x) => String(x.id) === id)
  if (!c) return rows.loading ? <Spinner /> : <ErrorBox error={rows.error ?? 'This client does not exist.'} />
  const period = c.requested_billing_period === 'annual' ? 'year' : 'month'
  return (
    <div className="space-y-4">
      <Link to="/admin/clients" className="text-sm font-semibold underline">← All clients</Link>
      <PageHeader title={c.name} subtitle={`Registered ${formatDubai(c.created_at)}`} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Facts title="Contact" items={[['Full name', c.owner_name], ['Username', c.owner], ['Email', c.owner_email && <a className="underline" href={`mailto:${c.owner_email}`}>{c.owner_email}</a>], ['Business name', c.name]]} />
        <Facts title="Package and payment" items={[
          ['Package chosen', plan(c)],
          ['Price', c.requested_plan_price && `AED ${c.requested_plan_price} / ${period}`],
          ['E-invoicing', c.requested_einvoicing || /e-invoicing/i.test(plan(c)) ? 'Chosen' : 'Not chosen'],
          ['Status', status(c)],
          ['Covered until', c.subscription?.valid_until],
          ['Last payment', c.last_payment && `${c.last_payment.currency} ${c.last_payment.amount} on ${c.last_payment.paid_on}`],
        ]} />
      </div>
      <Facts title="E-invoicing registration details" items={PROFILE.map(([k, label]) => [label, c.tax_profile[k]])} />
      <h2 className="pt-2 text-xl font-bold">E-invoicing setup</h2>
      <EInvoicingSettings base={`/platform/organizations/${c.id}/einvoicing/`} />
    </div>
  )
}
