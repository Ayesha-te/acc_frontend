import { Link } from 'react-router-dom'
import { api } from '../../api/client'
import { Badge, Card, CardTitle, ErrorBox, KpiCard, PageHeader, Spinner } from '../../components/ui'
import { formatDubai } from '../../lib/format'
import { useFetch } from '../../lib/useFetch'
import { useAuth } from '../auth/AuthContext'
import { PayForPackage } from './PaymentPages'

export type MySub = {
  subscribed: boolean; message?: string; plan_name?: string; billing_period?: string; effective_status?: string; current_period_end?: string; price?: string; currency?: string
  features?: { key: string; label: string }[]; limits?: { invoices_per_month: number | null; users: number | null }; usage?: { invoices_this_month: number; users: number }; warning?: string; is_trial?: boolean; priority_support?: boolean; payments?: { amount: string; currency: string; paid_on: string; reference: string; valid_until: string }[]
}
export const mySubscription = () => api<MySub>('/subscription/')
const TONE: Record<string, string> = { active: 'paid', grace: 'pending', expired: 'overdue', suspended: 'overdue', cancelled: 'overdue' }

/** The organization's own plan, status, limits and usage. Packages are paid through Stripe. */
export function SubscriptionPage() {
  const { org } = useAuth()
  const { data, loading, error } = useFetch(() => mySubscription(), [org?.id])
  return (
    <div className="space-y-4">
      <PageHeader title="Subscription" subtitle="Your plan, limits and renewal date." />
      <ErrorBox error={error} />
      {loading && !data && <Spinner />}
      {data && !data.subscribed && <Card><p className="text-sm text-slate-700">{data.message}</p></Card>}
      {data?.subscribed && (
        <>
          {org?.role === 'owner' && (data.is_trial || data.effective_status === 'expired' || data.effective_status === 'cancelled') && <Card><CardTitle title="Pay for your package" /><PayForPackage org={org} /></Card>}
          <div className="grid gap-3 sm:grid-cols-3">
            <KpiCard label="Plan" icon="file" tone="violet" value={data.plan_name} foot={<span>{data.billing_period} · {data.currency} {data.price}</span>} />
            <KpiCard label="Status" icon="checkCircle" tone="green" value={<Badge value={`${data.effective_status ?? ''}${data.is_trial ? ' (trial)' : ''}`} tone={TONE[data.effective_status ?? ''] ?? 'pending'} />} foot={<span>Covered until {data.current_period_end}</span>} />
            <KpiCard label="Users" icon="users" tone="amber" value={`${data.usage?.users} / ${data.limits?.users ?? '∞'}`} foot={<span>Invoices this month: {data.usage?.invoices_this_month} / {data.limits?.invoices_per_month ?? '∞'}</span>} />
          </div>
          <Card><CardTitle title="Included" /><ul className="grid gap-1 text-sm sm:grid-cols-2">{data.features?.map((f) => <li key={f.key}>✓ {f.label}</li>)}</ul>{data.priority_support && <p className="mt-3 text-xs text-slate-500">Priority support is recorded as part of your plan. Its terms and contact channel are agreed with the operator; the software itself has no support desk.</p>}</Card>
          {!!data.payments?.length && <Card><CardTitle title="Payments recorded" /><ul className="divide-y divide-slate-100 text-sm">{data.payments.map((p, i) => <li key={i} className="flex justify-between py-2"><span>{p.paid_on}{p.reference && ` · ${p.reference}`}</span><span>{p.currency} {p.amount} · covers until {p.valid_until}</span></li>)}</ul></Card>}
        </>
      )}
    </div>
  )
}

export function SubscriptionBanner() {
  const { org } = useAuth()
  const { data } = useFetch(() => mySubscription().catch(() => null), [org?.id])
  if (!data?.warning) return null
  return <p role="status" className="no-print mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{data.warning}{org?.role === 'owner' && <> <Link to="/settings/subscription" className="font-semibold underline">Subscription and payment</Link></>}</p>
}

export { formatDubai }
