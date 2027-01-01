import { FormEvent, useState } from 'react'
import { api } from '../../api/client'
import { Badge, Button, Card, CardTitle, ErrorBox, Input, Label, Select, Spinner } from '../../components/ui'
import { formatDubai } from '../../lib/format'
import { useFetch } from '../../lib/useFetch'
import { useToast } from '../../lib/toast'

type Stage = { stage: number; title: string; status: 'pending' | 'done'; note: string; completed_at: string | null; completed_by: string | null }
type Cfg = Record<string, any>
type State = { settings: Cfg; stages: Stage[]; providers: { code: string; label: string }[]; production_enabled: boolean; spec: { verified: boolean; customization_id: string; profile_id: string } }

const HELP: Record<number, string> = {
  1: 'Done automatically: this company has an account in the software.',
  2: 'Save the tax profile below (trade licence, TRN/TIN, registered address), then confirm it.',
  3: 'Appoint your ASP in EmaraTax (outside this software), then record the appointment reference or date here.',
  4: 'Your ASP registers this company’s Peppol participant ID. Enter it below, then confirm.',
  5: 'Choose the provider, the API address and the credentials below, save, then confirm.',
  6: 'Runs a connection test and a sandbox exchange through the provider. Both must succeed.',
  7: 'Switches e-invoicing on for this company. Production stays blocked until the installation is verified and certified.',
}

/** E-invoicing setup for one business, used by the platform team. `base` is that business's admin endpoint. */
export function EInvoicingSettings({ base }: { base: string }) {
  const call = (path: string, body: unknown = {}) => api<State>(`${base}${path}`, { method: 'POST', body })
  const toast = useToast()
  const [version, setVersion] = useState(0)
  const { data, loading, error } = useFetch(() => api<State>(base), [base, version])
  const [form, setForm] = useState<Cfg | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [apiSecret, setApiSecret] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (loading && !data) return <Spinner />
  if (!data) return <ErrorBox error={error} />
  const cfg = form ?? data.settings
  const set = (k: string, v: string) => setForm({ ...cfg, [k]: v })
  const run = async (fn: () => Promise<State>, ok: string) => {
    setBusy(true); setErr(null)
    try { await fn(); toast.success(ok); setForm(null); setApiKey(''); setApiSecret(''); setVersion((v) => v + 1) } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  const save = (e: FormEvent) => {
    e.preventDefault()
    const fields = ['provider', 'environment', 'api_base_url', 'legal_name', 'legal_entity_type', 'trade_licence_no', 'licence_authority', 'trn', 'address_line', 'city', 'emirate', 'peppol_scheme', 'peppol_participant_id']
    run(() => call('save/', { ...Object.fromEntries(fields.map((f) => [f, cfg[f] ?? ''])), credentials: { api_key: apiKey, api_secret: apiSecret } }), 'Saved')
  }
  const f = (k: string, text: string, hint?: string) => <Label text={text} hint={hint}><Input name={`einvoice-${k}`} autoComplete="off" value={cfg[k] ?? ''} onChange={(e) => set(k, e.target.value)} /></Label>
  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        {data.providers.length ? 'Supported providers are listed below.' : 'No ASP provider integration is installed yet, so stages 5–7 cannot be completed: each accredited provider needs its own adapter, built from that provider’s API documentation.'}{' '}
        PINT-AE output ({data.spec.customization_id}) is <strong>{data.spec.verified ? 'verified' : 'not yet verified'}</strong> against the official specification. This software is not FTA-certified.
      </p>
      <Card>
        <CardTitle title="Onboarding" />
        <ol className="space-y-3">
          {data.stages.map((s) => (
            <li key={s.stage} className="flex flex-wrap items-start gap-3 rounded-xl bg-slate-50 p-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white text-sm font-bold text-indigo-800 shadow-sm">{s.stage}</span>
              <div className="min-w-0 flex-1 text-sm">
                <div className="flex items-center gap-2 font-semibold">{s.title} <Badge value={s.status === 'done' ? 'Done' : 'Pending'} tone={s.status === 'done' ? 'paid' : 'pending'} /></div>
                <p className="text-slate-600">{HELP[s.stage]}</p>
                {s.status === 'done' && <p className="text-xs text-slate-500">{s.note}{s.completed_at ? ` · ${formatDubai(s.completed_at)}` : ''}{s.completed_by ? ` · ${s.completed_by}` : ''}</p>}
              </div>
              {s.status === 'pending' && s.stage >= 2 && s.stage <= 5 && <Button variant="ghost" disabled={busy} onClick={() => run(() => call('stage/', { stage: s.stage, note: s.stage === 3 ? note : '' }), `Stage ${s.stage} confirmed`)}>Confirm</Button>}
              {s.stage === 3 && s.status === 'pending' && <Input className="!w-56" placeholder="EmaraTax reference / date" aria-label="Appointment reference" value={note} onChange={(e) => setNote(e.target.value)} />}
              {s.stage === 6 && s.status === 'pending' && <Button disabled={busy} onClick={() => run(() => call('run-tests/'), 'Tests finished')}>Run tests</Button>}
              {s.stage === 7 && s.status === 'pending' && <Button disabled={busy} onClick={() => run(() => call('activate/'), 'E-invoicing activated')}>Activate</Button>}
              {s.stage === 7 && s.status === 'done' && <Button variant="ghost" disabled={busy} onClick={() => run(() => call('deactivate/'), 'Deactivated')}>Deactivate</Button>}
            </li>
          ))}
        </ol>
        {data.settings.last_test_at && <p className={`mt-3 text-sm ${data.settings.last_test_ok ? 'text-emerald-700' : 'text-rose-700'}`}>Last test {formatDubai(data.settings.last_test_at)}: {data.settings.last_test_message}</p>}
        <ErrorBox error={err} />
      </Card>
      <form onSubmit={save} className="space-y-4">
        <Card className="space-y-3">
          <CardTitle title="Company tax profile" />
          <p className="text-sm text-slate-600">For this legal entity only. Each company needs its own TRN/TIN and Peppol participant ID; the same one cannot be used for two companies.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {f('legal_name', 'Legal name')}{f('legal_entity_type', 'Legal entity type', 'e.g. LLC, sole establishment')}
            {f('trade_licence_no', 'Trade licence number')}{f('licence_authority', 'Licensing authority')}
            {f('trn', 'TRN / TIN', '10 to 15 digits')}{f('address_line', 'Registered address')}
            {f('city', 'City')}{f('emirate', 'Emirate')}
          </div>
        </Card>
        <Card className="space-y-3">
          <CardTitle title="E-invoicing connection" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Label text="Provider"><Select value={cfg.provider ?? ''} onChange={(e) => set('provider', e.target.value)}><option value="">None selected</option>{data.providers.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}</Select></Label>
            <Label text="Environment"><Select value={cfg.environment ?? 'sandbox'} onChange={(e) => set('environment', e.target.value)}><option value="sandbox">Sandbox</option><option value="production">Production{data.production_enabled ? '' : ' (blocked)'}</option></Select></Label>
            {f('api_base_url', 'API address')}
            {f('peppol_scheme', 'Peppol scheme', 'As given by your ASP')}{f('peppol_participant_id', 'Peppol participant ID', 'Registered by your ASP for this company')}
            <Label text="API key" hint={cfg.has_credentials ? 'Saved. Leave empty to keep it.' : undefined}><Input type="password" name="asp-api-key" autoComplete="new-password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} /></Label>
            <Label text="API secret" hint={cfg.has_credentials ? 'Saved. Leave empty to keep it.' : undefined}><Input type="password" name="asp-api-secret" autoComplete="new-password" value={apiSecret} onChange={(e) => setApiSecret(e.target.value)} /></Label>
          </div>
          <p className="text-xs text-slate-500">Credentials are stored encrypted and are never shown again. Changing the identity or connection of a tested or active integration sends it back to testing. Integration status: <strong>{cfg.integration_status}</strong>.</p>
          <div className="flex justify-end"><Button disabled={busy}>Save settings</Button></div>
        </Card>
      </form>
    </div>
  )
}
