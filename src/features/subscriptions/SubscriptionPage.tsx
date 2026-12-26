import { api } from '../../api/client'
import { Badge, Card, CardTitle, ErrorBox, KpiCard, PageHeader, Spinner } from '../../components/ui'
import { formatDubai } from '../../lib/format'
import { useFetch } from '../../lib/useFetch'
import { useAuth } from '../auth/AuthContext'

export type MySub = {
  subscribed: boolean; message?: string; plan_name?: string; billing_period?: string; effective_status?: string; current_period_end?: string; price?: string; currency?: string
  features?: { key: string; label: string }[]; limits?: { invoices_per_month: number | null; users: number | null }; usage?: { invoices_this_month: number; users: number }; warning?: string
}
export const mySubscription = () => api<MySub>('/subscription/')
const TONE: Record<string, string> = { active: 'paid', grace: 'pending', expired: 'overdue', suspended: 'overdue', cancelled: 'overdue' }

/** The organization's own plan, status, limits and usage. Plans are assigned by the platform administrator. */
export function SubscriptionPage() {
  const { org } = useAuth()
  const { data, loading, error } = useFetch(() => mySubscription(), [org?.id])
  return (
    <div className="space-y-4">
      <PageHeader title="Subscription" subtitle="Your plan, limits and renewal date. Plans are managed by the platform administrator." />
      <ErrorBox error={error} />
      {loading && !data && <Spinner />}
      {data && !data.subscribed && <Card><p className="text-sm text-slate-700">{data.message}</p></Card>}
      {data?.subscribed && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <KpiCard label="Plan" icon="file" tone="violet" value={data.plan_name} foot={<span>{data.billing_period} · {data.currency} {data.price}</span>} />
            <KpiCard label="Status" icon="checkCircle" tone="green" value={<Badge value={data.effective_status ?? ''} tone={TONE[data.effective_status ?? ''] ?? 'pending'} />} foot={<span>Covered until {data.current_period_end}</span>} />
            <KpiCard label="Users" icon="users" tone="amber" value={`${data.usage?.users} / ${data.limits?.users ?? '∞'}`} foot={<span>Invoices this month: {data.usage?.invoices_this_month} / {data.limits?.invoices_per_month ?? '∞'}</span>} />
          </div>
          <Card><CardTitle title="Included" /><ul className="grid gap-1 text-sm sm:grid-cols-2">{data.features?.map((f) => <li key={f.key}>✓ {f.label}</li>)}</ul></Card>
        </>
      )}
    </div>
  )
}

export function SubscriptionBanner() {
  const { org } = useAuth()
  const { data } = useFetch(() => mySubscription().catch(() => null), [org?.id])
  if (!data?.warning) return null
  return <p role="status" className="no-print mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{data.warning}</p>
}

export { formatDubai }
