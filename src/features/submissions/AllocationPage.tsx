import { FormEvent, useState } from 'react'
import { team } from '../../api/endpoints'
import { Badge, Button, Card, Drawer, EmptyState, ErrorBox, Input, KpiCard, Label, Modal, PageHeader, Select, Spinner } from '../../components/ui'
import { formatDubai } from '../../lib/format'
import { useFetch } from '../../lib/useFetch'
import { useToast } from '../../lib/toast'
import { useAuth, useCan } from '../auth/AuthContext'
import { amountText, NumberRange, ranges, StatusBadge } from './shared'

/** Admin: hand blocks of invoice numbers to salespeople and see what became of every number. */
export function AllocationPage() {
  const { org } = useAuth()
  const canManage = useCan()('sales_submissions', 'manage')
  const toast = useToast()
  const [version, setVersion] = useState(0)
  const reload = () => setVersion((v) => v + 1)
  const list = useFetch(() => ranges.list(), [org?.id, version])
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<NumberRange | null>(null)
  const [viewing, setViewing] = useState<NumberRange | null>(null)
  const rows = list.data ?? []
  const sum = (k: 'used' | 'cancelled' | 'remaining') => rows.reduce((n, r) => n + r.stats[k], 0)
  return (
    <div className="animate-fade-in">
      <PageHeader title="Invoice number allocation" subtitle="Each salesperson gets their own block of numbers and uses them in order"
        actions={canManage && <Button onClick={() => setAdding(true)}>+ Allocate numbers</Button>} />
      <ErrorBox error={list.error} />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <KpiCard label="Used numbers" icon="checkCircle" tone="green" value={sum('used')} loading={list.loading && !list.data} />
        <KpiCard label="Cancelled numbers" icon="ban" tone="rose" value={sum('cancelled')} loading={list.loading && !list.data} />
        <KpiCard label="Remaining numbers" icon="clock" tone="amber" value={sum('remaining')} loading={list.loading && !list.data} />
      </div>
      <Card className="overflow-x-auto !rounded-3xl !p-0">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="bg-slate-50 text-left"><th className="px-4 py-3">Salesperson</th><th className="px-4 py-3">Range</th><th className="px-4 py-3 text-right">Used</th><th className="px-4 py-3 text-right">Cancelled</th><th className="px-4 py-3 text-right">Remaining</th><th className="px-4 py-3">Last used</th><th className="px-4 py-3">Next number</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-semibold text-slate-900">{r.salesperson_name}</td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{r.start_no} – {r.end_no}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.stats.used}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.stats.cancelled}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.stats.remaining}</td>
                <td className="px-4 py-3 tabular-nums">{r.stats.last_used ?? '—'}</td>
                <td className="px-4 py-3 font-bold tabular-nums text-indigo-800">{r.stats.next ?? <Badge value="used up" tone="void" />}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <Button variant="subtle" onClick={() => setViewing(r)}>Numbers</Button>
                  {canManage && <Button variant="subtle" onClick={() => setEditing(r)}>Edit</Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.loading && !list.data && <Spinner />}
        {list.data && !rows.length && <EmptyState title="No numbers allocated yet" text="Allocate a range to a salesperson so they get their next invoice number automatically." />}
      </Card>
      {adding && <RangeModal onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); toast.success('Numbers allocated') }} />}
      {editing && <RangeModal range={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); toast.success('Range updated') }} />}
      {viewing && <NumbersDrawer range={viewing} onClose={() => setViewing(null)} />}
    </div>
  )
}

function RangeModal({ range, onClose, onSaved }: { range?: NumberRange; onClose(): void; onSaved(): void }) {
  const members = useFetch(() => team.members(), [])
  const [person, setPerson] = useState('')
  const [start, setStart] = useState(range ? String(range.start_no) : '')
  const [end, setEnd] = useState(range ? String(range.end_no) : '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sales = (members.data ?? []).filter((m) => m.role === 'sales' && m.is_active)
  const used = range ? range.next_no > range.start_no : false
  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try {
      if (range) await ranges.update(range.id, { ...(used ? {} : { start_no: Number(start) }), end_no: Number(end) })
      else await ranges.create({ salesperson: Number(person), start_no: Number(start), end_no: Number(end) })
      onSaved()
    } catch (err: any) { setError(err.message); setBusy(false) }
  }
  return (
    <Modal title={range ? `Edit ${range.salesperson_name}'s range` : 'Allocate invoice numbers'} onClose={onClose}>
      <form className="space-y-3" onSubmit={save}>
        <ErrorBox error={error ?? members.error} />
        {!range && (
          <Label text="Salesperson" hint="Only active members with the Sales role. Add them under Users & permissions first.">
            <Select required value={person} onChange={(e) => setPerson(e.target.value)}>
              <option value="">Select…</option>{sales.map((m) => <option key={m.id} value={m.user}>{m.full_name || m.username} ({m.email || m.username})</option>)}
            </Select>
          </Label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Label text="Starting number"><Input type="number" min={1} required disabled={used} value={start} onChange={(e) => setStart(e.target.value)} /></Label>
          <Label text="Ending number"><Input type="number" min={1} required value={end} onChange={(e) => setEnd(e.target.value)} /></Label>
        </div>
        {range && <p className="text-xs text-slate-500">{used ? `Numbers up to ${range.next_no - 1} are already used, so the start is fixed and the end cannot go below that.` : 'No number has been used yet, so both ends can change.'} Ranges cannot overlap another person's.</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={busy || (!range && !person)}>{busy ? 'Saving…' : range ? 'Save' : 'Allocate'}</Button></div>
      </form>
    </Modal>
  )
}

function NumbersDrawer({ range, onClose }: { range: NumberRange; onClose(): void }) {
  const { org } = useAuth()
  const data = useFetch(() => ranges.numbers(range.id), [range.id])
  const cur = org?.base_currency
  return (
    <Drawer title={`${range.salesperson_name}: ${range.start_no}–${range.end_no}`} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <ErrorBox error={data.error} />
        {data.loading && !data.data && <Spinner />}
        <ul className="divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-200">
          {data.data?.map((u) => (
            <li key={u.number} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <span className="w-14 font-bold tabular-nums text-indigo-800">{u.number}</span>
              {u.kind === 'cancelled' ? <Badge value="Cancelled" tone="void" /> : u.status ? <StatusBadge status={u.status} /> : <Badge value="Used" tone="open" />}
              <span className="min-w-0 flex-1 text-slate-600">{u.kind === 'cancelled' ? u.reason : `${u.customer ?? '—'} · ${amountText(u.amount, cur)}`}</span>
              <span className="text-xs text-slate-400">{formatDubai(u.at)}</span>
            </li>
          ))}
        </ul>
        {range.stats.next !== null
          ? <p className="rounded-xl bg-slate-50 p-3 text-slate-700"><strong>Unused:</strong> {range.stats.next} – {range.end_no} ({range.stats.remaining} numbers)</p>
          : <p className="rounded-xl bg-slate-50 p-3 text-slate-700">Every number in this range has been used.</p>}
      </div>
    </Drawer>
  )
}
