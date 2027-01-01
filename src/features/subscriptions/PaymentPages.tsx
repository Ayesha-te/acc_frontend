import { useEffect, useRef, useState } from 'react'
import { session } from '../../api/client'
import { billing, Org } from '../../api/endpoints'
import { Button, Card, CardTitle, ErrorBox, Select, Spinner } from '../../components/ui'
import { useAuth } from '../auth/AuthContext'
import { PlanPicker } from '../auth/LoginPage'

/** Package choice and "Pay with Stripe". Redirects to Stripe's payment page. */
export function PayForPackage({ org, autoStart = false }: { org: Org; autoStart?: boolean }) {
  const [plan, setPlan] = useState(org.requested_plan ?? '')
  const [period, setPeriod] = useState(org.requested_billing_period || 'monthly')
  const [einvoicing, setEinvoicing] = useState(!!org.requested_einvoicing)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const started = useRef(false)
  const pay = async () => {
    setError(null)
    if (!plan) return setError('Choose a plan.')
    setBusy(true)
    session.orgId = String(org.id)
    try {
      window.location.assign((await billing.checkout(plan, period, einvoicing && plan !== 'einvoicing')).url)
    } catch (e: any) { setError(e.message); setBusy(false) }
  }
  useEffect(() => {
    if (!autoStart || started.current) return
    started.current = true
    sessionStorage.removeItem('payNow')
    pay()
  }, [autoStart]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-3">
      <ErrorBox error={error} />
      <PlanPicker value={plan} period={period} einvoicing={einvoicing} onChange={setPlan} onPeriod={setPeriod} onEinvoicing={setEinvoicing} />
      <Button className="w-full" onClick={pay} disabled={busy}>{busy ? 'Opening Stripe…' : 'Pay with Stripe'}</Button>
    </div>
  )
}

/** Signed in, but this organization's package has not been paid for yet. */
export function PaymentRequired({ org }: { org: Org }) {
  const { orgs, selectOrg, logout } = useAuth()
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-4xl space-y-3">
        <CardTitle title={`Pay for your package: ${org.name}`} />
        {new URLSearchParams(window.location.search).get('payment') === 'cancelled' && <p className="text-sm text-amber-700">The payment was cancelled. You have not been charged.</p>}
        {org.role === 'owner' ? <PayForPackage org={org} autoStart={sessionStorage.getItem('payNow') === '1'} />
          : <p className="text-sm text-slate-600">The owner of this organization has not paid for a package yet.</p>}
        {orgs.length > 1 && <Select aria-label="Organization" value={org.id} onChange={(e) => selectOrg(Number(e.target.value))}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select>}
        <Button variant="ghost" onClick={logout}>Sign out</Button>
      </Card>
    </div>
  )
}

/** Back from Stripe (?session_id=...): the server checks the payment with Stripe and opens the package. */
export function PaymentReturn({ sessionId }: { sessionId: string }) {
  const { logout } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)
  const confirm = async () => {
    setError(null)
    try {
      session.orgId = String((await billing.confirm(sessionId)).organization)
      window.location.replace('/')
    } catch (e: any) { setError(e.message) }
  }
  useEffect(() => {
    if (started.current) return
    started.current = true
    confirm()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md space-y-3 text-center">
        <CardTitle title="Confirming your payment" />
        <ErrorBox error={error} />
        {error ? <><Button className="w-full" onClick={confirm}>Try again</Button><Button variant="ghost" onClick={() => window.location.replace('/')}>Continue</Button><Button variant="ghost" onClick={logout}>Sign out</Button></> : <Spinner />}
      </Card>
    </div>
  )
}
