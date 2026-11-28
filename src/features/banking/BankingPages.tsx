import { FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Account, accounts, BankCandidate, BankLine, banking, bankRules, BankRuleRow, BankSuggestion } from '../../api/endpoints'
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Label, Modal, PageHeader, Select, Spinner, StatCard } from '../../components/ui'
import { money } from '../../lib/format'
import { useFetch } from '../../lib/useFetch'
import { useToast } from '../../lib/toast'
import { useAuth } from '../auth/AuthContext'
import { useCan } from '../auth/AuthContext'
import { EditModal } from '../../components/EditModal'

const tone = (s: string) => (s === 'reconciled' || s === 'matched' ? 'posted' : s === 'partial' ? 'draft' : s === 'unmatched' ? 'void' : undefined)

/** Statement list and CSV import. Importing only records the bank's own lines; nothing is posted to the ledger. */
export function BankStatementsPage() {
  const { org } = useAuth()
  const nav = useNavigate()
  const toast = useToast()
  const list = useFetch(() => banking.list(), [org?.id])
  const [accts, setAccts] = useState<Account[]>([])
  const [account, setAccount] = useState('')
  const [opening, setOpening] = useState('')
  const [closing, setClosing] = useState('')
  const [fmt, setFmt] = useState('iso')
  const [skip, setSkip] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rowErrors, setRowErrors] = useState<{ row: number; error: string }[]>([])
  useEffect(() => { accounts.list().then((a) => setAccts(a.filter((x) => x.is_cash_bank))) }, [org?.id])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!file) return
    setBusy(true); setError(null); setRowErrors([])
    try {
      const st = await banking.import(file, { account, opening_balance: opening, closing_balance: closing, date_format: fmt, skip_duplicates: String(skip) })
      toast.success(`Imported ${st.summary?.line_count ?? 0} lines${st.skipped_duplicates ? `, skipped ${st.skipped_duplicates} duplicates` : ''}`)
      st.warnings?.forEach((w) => toast.error(w))
      nav(`/banking/${st.id}`)
    } catch (err: any) {
      setError(err.message); setRowErrors(err.body?.errors ?? [])
    } finally { setBusy(false) }
  }

  return (
    <div className="max-w-5xl space-y-4">
      <PageHeader title="Bank statements" subtitle="Import a CSV, OFX or QIF file from your bank, match its lines to what is already in your books, then reconcile. Nothing is posted by importing or matching." />
      <Card>
        <h2 className="mb-3 text-sm font-semibold">Import a statement</h2>
        <ErrorBox error={error} />
        {rowErrors.length > 0 && <ul className="mb-3 list-disc pl-5 text-sm text-red-700">{rowErrors.map((r) => <li key={r.row}>Row {r.row}: {r.error}</li>)}</ul>}
        <form className="grid gap-3 sm:grid-cols-3" onSubmit={submit}>
          <Label text="Bank or cash account">
            <Select value={account} onChange={(e) => setAccount(e.target.value)} required>
              <option value="">Choose…</option>
              {accts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
            </Select>
          </Label>
          <Label text="Opening balance" hint="Balance printed at the start of the statement"><Input type="number" step="0.01" value={opening} onChange={(e) => setOpening(e.target.value)} required /></Label>
          <Label text="Closing balance" hint="Balance printed at the end"><Input type="number" step="0.01" value={closing} onChange={(e) => setClosing(e.target.value)} required /></Label>
          <Label text="Date format in the file">
            <Select value={fmt} onChange={(e) => setFmt(e.target.value)}>
              <option value="iso">2026-03-31 (year-month-day)</option><option value="dmy">31/03/2026 (day/month/year)</option><option value="mdy">03/31/2026 (month/day/year)</option>
            </Select>
          </Label>
          <div className="sm:col-span-2"><Label text="Statement file (CSV, OFX/QFX or QIF)" hint="CSV columns: Date, Description, Reference, and Amount (or Debit and Credit). OFX/QIF carry their own dates. Up to 2 MB.">
            <Input type="file" accept=".csv,.ofx,.qfx,.qif,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
          </Label></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-3">
            <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} /> This file overlaps an earlier statement: skip lines already imported (then enter the balance at the start of the new lines)
          </label>
          <div><Button disabled={busy || !file || !account}>{busy ? 'Importing…' : 'Import'}</Button></div>
        </form>
      </Card>
      {list.loading ? <Spinner /> : list.error ? <ErrorBox error={list.error} /> : !list.data?.results.length ? (
        <EmptyState title="No statements yet" text="Import your first bank statement above." />
      ) : (
        <Card className="overflow-x-auto !p-0">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-slate-500"><th className="px-4 py-2">Account</th><th>Period</th><th className="text-right">Opening</th><th className="text-right">Closing</th><th>Lines</th><th>Status</th><th /></tr></thead>
            <tbody>{list.data.results.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <td className="px-4 py-2">{s.account_name}</td><td>{s.period_start} → {s.period_end}</td>
                <td className="text-right">{money(s.opening_balance)}</td><td className="text-right">{money(s.closing_balance)}</td>
                <td>{s.line_count}</td><td><Badge value={s.status} tone={tone(s.status)} /></td>
                <td className="pr-4 text-right"><Link className="text-indigo-600 underline" to={`/banking/${s.id}`}>Open</Link></td>
              </tr>))}</tbody>
          </table>
        </Card>
      )}
    </div>
  )
}

/** One statement: summary with the difference, the lines, and matching. */
export function BankStatementPage() {
  const { id } = useParams()
  const sid = Number(id)
  const { org } = useAuth()
  const nav = useNavigate()
  const toast = useToast()
  const st = useFetch(() => banking.get(sid), [org?.id, sid])
  const lines = useFetch(() => banking.lines(sid), [org?.id, sid])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState<BankLine | null>(null)
  const [creating, setCreating] = useState<BankLine | null>(null)
  const reload = () => { st.reload(); lines.reload() }

  const run = async (fn: () => Promise<unknown>, ok?: (r: any) => string) => {
    setBusy(true); setError(null)
    try { const r = await fn(); if (ok) toast.success(ok(r)); reload() } catch (e: any) { setError(e.message) } finally { setBusy(false) }
  }

  if (st.loading && !st.data) return <Spinner />
  if (st.error || !st.data) return <ErrorBox error={st.error ?? 'Statement not found'} />
  const s = st.data, sum = s.summary!
  const done = s.status === 'reconciled'
  const diff = Number(sum.difference)

  return (
    <div className="max-w-6xl space-y-4">
      <PageHeader title={`${s.account_name}: ${s.period_start} → ${s.period_end}`} subtitle={s.file_name}
        actions={<Link className="text-sm text-indigo-600 underline" to="/banking">All statements</Link>} />
      <ErrorBox error={error} />
      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Difference" value={money(diff)} tone={diff === 0 ? 'text-green-700' : 'text-red-600'} hint="Closing balance minus opening balance minus everything matched" />
        <StatCard label="Matched / Partial / Unmatched" value={`${sum.matched_lines} / ${sum.partial_lines} / ${sum.unmatched_lines}`} />
        <StatCard label="Books at period end" value={money(sum.book_balance_at_period_end)} hint={`${sum.uncleared_book_items} entries not on this statement (${money(sum.uncleared_book_net)})`} />
        <StatCard label="Status" value={done ? 'Reconciled' : 'In progress'} hint={done ? `by ${s.reconciled_by_name ?? ''}` : sum.stale_matches ? `${sum.stale_matches} matched entries were voided` : undefined} />
      </div>
      <div className="flex flex-wrap gap-2">
        {!done && <Button variant="subtle" disabled={busy} onClick={() => run(() => banking.autoMatch(sid), (r) => `Matched ${r.matched}; ${r.ambiguous} ambiguous, ${r.no_candidate} with no candidate`)}>Auto-match</Button>}
        {!done && <Button disabled={busy || !sum.can_complete} onClick={() => run(() => banking.complete(sid), () => 'Statement reconciled')}>Mark as reconciled</Button>}
        <Button variant="subtle" disabled={busy} onClick={() => run(() => banking.reportCsv(sid))}>Report (CSV)</Button>
        <Button variant="subtle" disabled={busy} onClick={() => run(() => banking.reportPdf(sid))}>Report (PDF)</Button>
        {done && <Button variant="subtle" disabled={busy} onClick={() => run(() => banking.reopen(sid), () => 'Reconciliation reopened')}>Reopen</Button>}
        {!done && <Button variant="ghost" disabled={busy} onClick={() => { if (confirm('Discard this imported statement and its matches? Your books are not affected.')) run(() => banking.discard(sid)).then(() => nav('/banking')) }}>Discard import</Button>}
      </div>
      {!done && !sum.can_complete && <p className="text-sm text-slate-600">To reconcile, every line must be fully matched and the difference must be zero. If the bank shows something your books do not (a fee, interest), record it first (for example as an expense paid through this account), then match it here.</p>}
      <Card className="overflow-x-auto !p-0">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-slate-500"><th className="px-4 py-2">Date</th><th>Description</th><th>Reference</th><th className="text-right">Amount</th><th className="text-right">Matched</th><th>Status</th><th>Matched to</th></tr></thead>
          <tbody>{(lines.data ?? []).map((l) => (
            <tr key={l.id} className="border-b align-top last:border-0">
              <td className="px-4 py-2 whitespace-nowrap">{l.date}</td><td>{l.description}</td><td>{l.reference}</td>
              <td className={`text-right ${Number(l.amount) < 0 ? 'text-red-700' : ''}`}>{money(l.amount)}</td><td className="text-right">{money(l.matched_amount)}</td>
              <td><Badge value={l.status} tone={tone(l.status)} /></td>
              <td className="py-2 pr-4">
                {l.matches.map((m) => (
                  <div key={m.id} className="flex items-center gap-2">
                    <span className={m.stale ? 'text-red-600 line-through' : ''}>{m.reference} {m.ledger_date} · {money(m.amount)}{m.stale ? ' (voided)' : ''}</span>
                    {!done && <button type="button" className="text-xs text-indigo-600 underline" disabled={busy} onClick={() => run(() => banking.unmatch(sid, m.id))}>Unmatch</button>}
                  </div>))}
                {!done && l.status !== 'matched' && <Button variant="subtle" className="mt-1" onClick={() => setPicking(l)}>Match…</Button>}
                {!done && l.status === 'unmatched' && <Button variant="subtle" className="mt-1 ml-2" onClick={() => setCreating(l)}>Create…</Button>}
              </td>
            </tr>))}</tbody>
        </table>
      </Card>
      {creating && <CreateModal statementId={sid} line={creating} onClose={() => setCreating(null)} onDone={() => { setCreating(null); reload() }} />}
      {picking && <CandidateModal statementId={sid} line={picking} onClose={() => setPicking(null)} onDone={() => { setPicking(null); reload() }} />}
    </div>
  )
}

function CandidateModal({ statementId, line, onClose, onDone }: { statementId: number; line: BankLine; onClose(): void; onDone(): void }) {
  const [days, setDays] = useState(30)
  const cands = useFetch<BankCandidate[]>(() => banking.candidates(statementId, line.id, days), [line.id, days])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const left = Math.abs(Number(line.amount)) - Number(line.matched_amount)
  const pick = async (c: BankCandidate) => {
    setBusy(true); setError(null)
    try { await banking.match(statementId, line.id, c.journal_line); onDone() } catch (e: any) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={`Match ${money(line.amount)} on ${line.date}`} onClose={onClose} wide>
      <ErrorBox error={error} />
      <p className="mb-3 text-sm text-slate-600">Still to match: {money(left)}. If an entry is smaller than the line, only its amount is matched and the rest stays open.</p>
      <div className="mb-3 w-40"><Label text="Look within (days)"><Input type="number" min={0} max={366} value={days} onChange={(e) => setDays(Number(e.target.value))} /></Label></div>
      {cands.loading ? <Spinner /> : !cands.data?.length ? <p className="text-sm text-slate-500">No unmatched entries on this account in that window. Record the transaction first, then match it.</p> : (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-slate-500"><th>Date</th><th>Reference</th><th>Party</th><th className="text-right">Left to clear</th><th /></tr></thead>
          <tbody>{cands.data.map((c) => (
            <tr key={c.journal_line} className="border-t">
              <td>{c.date}</td><td>{c.reference} <span className="text-slate-400">{c.source_type}</span></td><td>{c.party ?? ''}</td>
              <td className="text-right">{money(c.remaining)}{c.exact && <span className="ml-2 text-green-700">exact</span>}</td>
              <td className="text-right"><Button variant="subtle" disabled={busy} onClick={() => pick(c)}>Match</Button></td>
            </tr>))}</tbody>
        </table>
      )}
    </Modal>
  )
}

/** Records the bank's own line (a fee, interest, a direct payment) as an expense or income entry and matches it. Branch comes from the account. */
function CreateModal({ statementId, line, onClose, onDone }: { statementId: number; line: BankLine; onClose(): void; onDone(): void }) {
  const [cats, setCats] = useState<Account[]>([])
  const sug = useFetch<BankSuggestion[]>(() => banking.suggestions(statementId), [statementId])
  const [category, setCategory] = useState('')
  const [tax, setTax] = useState('0')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const out = Number(line.amount) < 0
  useEffect(() => { accounts.list().then((a) => setCats(a.filter((x) => !x.is_cash_bank && (out ? x.type === 'expense' : x.type === 'income')))) }, [out])
  useEffect(() => {
    const s = sug.data?.find((x) => x.line === line.id)
    if (s?.category) { setCategory(String(s.category)); setTax(String(s.tax_rate)) }
  }, [sug.data, line.id])
  const go = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { await banking.createFromLine(statementId, { line: line.id, category: Number(category), tax_rate: tax }); onDone() } catch (err: any) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={`Record ${money(line.amount)} from ${line.date}`} onClose={onClose}>
      <ErrorBox error={error} />
      <p className="mb-3 text-sm text-slate-600">This posts a {out ? 'cash expense' : 'cash income'} entry for "{line.description}" to this bank account and matches it to the line. A bank rule, if one fits, pre-fills the category.</p>
      <form className="space-y-3" onSubmit={go}>
        <Label text={out ? 'Expense account' : 'Income account'}>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} required>
            <option value="">Choose…</option>{cats.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
          </Select>
        </Label>
        <Label text="VAT rate % (amount is VAT-inclusive)"><Input type="number" step="0.01" min={0} value={tax} onChange={(e) => setTax(e.target.value)} /></Label>
        <Button disabled={busy || !category}>{busy ? 'Posting…' : 'Record and match'}</Button>
      </form>
    </Modal>
  )
}

/** Bank rules: category (and VAT) suggestions for statement lines. They only pre-fill; nothing posts without a click. */
export function BankRulesPage() {
  const { org } = useAuth()
  const toast = useToast()
  const list = useFetch(() => bankRules.list(), [org?.id])
  const canEdit = useCan()('banking', 'edit')
  const [editing, setEditing] = useState<BankRuleRow | null>(null)
  const [cats, setCats] = useState<Account[]>([])
  const [f, setF] = useState({ name: '', contains: '', direction: 'any', category: '', tax_rate: '0', priority: '100' })
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { accounts.list().then((a) => { setCats(a.filter((x) => !x.is_cash_bank && (x.type === 'expense' || x.type === 'income'))) }) }, [org?.id])
  const add = async (e: FormEvent) => {
    e.preventDefault(); setError(null)
    try { await bankRules.create({ ...f, category: Number(f.category), priority: Number(f.priority) }); toast.success('Rule added'); setF({ ...f, name: '', contains: '' }); list.reload() } catch (err: any) { setError(err.message) }
  }
  const toggle = async (r: BankRuleRow) => { try { await bankRules.update(r.id, { is_active: !r.is_active }); list.reload() } catch (err: any) { setError(err.message) } }
  return (
    <div className="max-w-5xl space-y-4">
      <PageHeader title="Bank rules" subtitle="If a statement line's description contains the text, suggest this category and VAT rate. Lowest priority number wins." />
      <ErrorBox error={error} />
      <Card>
        <form className="grid gap-3 sm:grid-cols-3" onSubmit={add}>
          <Label text="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Label>
          <Label text="Description contains"><Input value={f.contains} onChange={(e) => setF({ ...f, contains: e.target.value })} required /></Label>
          <Label text="Applies to"><Select value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value })}><option value="any">Money in or out</option><option value="out">Money out</option><option value="in">Money in</option></Select></Label>
          <Label text="Category"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} required><option value="">Choose…</option>{cats.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</Select></Label>
          <Label text="VAT rate %"><Input type="number" step="0.01" min={0} value={f.tax_rate} onChange={(e) => setF({ ...f, tax_rate: e.target.value })} /></Label>
          <Label text="Priority"><Input type="number" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} /></Label>
          <div><Button>Add rule</Button></div>
        </form>
      </Card>
      {list.loading ? <Spinner /> : !list.data?.length ? <EmptyState title="No rules yet" text="Add one above." /> : (
        <Card className="overflow-x-auto !p-0"><table className="w-full text-sm">
          <thead><tr className="border-b text-left text-slate-500"><th className="px-4 py-2">Name</th><th>Contains</th><th>Direction</th><th>Category</th><th>VAT %</th><th>Priority</th><th /></tr></thead>
          <tbody>{list.data.map((r) => (
            <tr key={r.id} className={`border-b last:border-0 ${r.is_active ? '' : 'text-slate-400'}`}>
              <td className="px-4 py-2">{r.name}</td><td>{r.contains}</td><td>{r.direction}</td><td>{r.category_name}</td><td>{r.tax_rate}</td><td>{r.priority}</td>
              <td className="whitespace-nowrap pr-4 text-right">{canEdit && <><button type="button" className="mr-3 text-indigo-600 underline" onClick={() => setEditing(r)}>Edit</button><button type="button" className="text-indigo-600 underline" onClick={() => toggle(r)}>{r.is_active ? 'Disable' : 'Enable'}</button></>}</td>
            </tr>))}</tbody>
        </table></Card>
      )}
      {editing && <EditModal title={`Edit ${editing.name}`} record={editing} onClose={() => setEditing(null)}
        onSave={async (patch) => { await bankRules.update(editing.id, { ...patch, category: Number(patch.category), priority: Number(patch.priority) }); list.reload() }}
        fields={[{ key: 'name', label: 'Name', required: true }, { key: 'contains', label: 'Description contains', required: true },
          { key: 'direction', label: 'Applies to', type: 'select', options: [['any', 'Money in or out'], ['out', 'Money out'], ['in', 'Money in']] },
          { key: 'category', label: 'Category', type: 'select', options: cats.map((a) => [a.id, `${a.code} ${a.name}`]) },
          { key: 'tax_rate', label: 'VAT rate %', type: 'number' }, { key: 'priority', label: 'Priority', type: 'number' }]} />}
    </div>
  )
}
