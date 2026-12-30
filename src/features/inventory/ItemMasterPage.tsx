import { FormEvent, useState } from 'react'
import { api } from '../../api/client'
import { Item, resource } from '../../api/endpoints'
import { Button, Card, EmptyState, ErrorBox, Input, Label, Modal, PageHeader, Spinner } from '../../components/ui'
import { todayDubai } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { useFetch } from '../../lib/useFetch'
import { useAuth, useCan } from '../auth/AuthContext'

type Row = Item & { opening_quantity: string | null; opening_date: string | null }
const items = resource<Row>('inventory/items')
const qty = (v: string) => Number(v).toLocaleString(undefined, { maximumFractionDigits: 4 })

/** Inventory -> Raw materials / Finished goods: the item master for one kind. */
export function ItemMasterPage({ kind }: { kind: Item['kind'] }) {
  const { org } = useAuth()
  const can = useCan()
  const [editing, setEditing] = useState<Row | 'new' | null>(null)
  const raw = kind === 'raw_material'
  const title = raw ? 'Raw materials' : 'Finished goods'
  const one = raw ? 'raw material' : 'finished good'
  const { data, loading, error, reload } = useFetch(() => items.list({ kind }), [org?.id, kind])
  const add = can('inventory', 'create') && <Button onClick={() => setEditing('new')}>+ Add {one}</Button>

  return (
    <div>
      <PageHeader title={title} subtitle={raw ? 'Materials you buy and consume' : 'Products you make or sell'} actions={add} />
      <ErrorBox error={error} />
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="px-4 py-3">ID</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Unit</th><th className="px-4 py-3 text-right">Opening stock</th><th className="px-4 py-3">As on date</th><th /></tr>
          </thead>
          <tbody>
            {data?.map((it) => (
              <tr key={it.id} className={`border-t border-slate-100 ${it.is_active ? '' : 'text-slate-400'}`}>
                <td className="px-4 py-3 font-mono text-xs">{it.sku}</td>
                <td className="px-4 py-3 font-medium">{it.name}{!it.is_active && ' (inactive)'}</td>
                <td className="px-4 py-3">{it.unit}</td>
                <td className="px-4 py-3 text-right tabular-nums">{it.opening_quantity === null ? '—' : qty(it.opening_quantity)}</td>
                <td className="px-4 py-3">{it.opening_date ?? '—'}</td>
                <td className="px-4 py-3 text-right">{can('inventory', 'edit') && <Button variant="subtle" onClick={() => setEditing(it)}>Edit</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && !data && <Spinner />}
        {data && !data.length && <EmptyState title={`No ${title.toLowerCase()} yet`} text={`Add your first ${one}.`} action={add} />}
      </Card>
      {editing && <ItemModal kind={kind} one={one} row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
    </div>
  )
}

function ItemModal({ kind, one, row, onClose, onSaved }: { kind: Item['kind']; one: string; row: Row | null; onClose(): void; onSaved(): void }) {
  const toast = useToast()
  const [name, setName] = useState(row?.name ?? '')
  const [unit, setUnit] = useState(row?.unit ?? (kind === 'raw_material' ? 'kg' : 'pcs'))
  const [opening, setOpening] = useState('')
  const [asOn, setAsOn] = useState(todayDubai())
  const [cost, setCost] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const costing = useFetch(() => api<{ enabled: boolean }>('/inventory/costing/'), [])
  const recorded = !!row && row.opening_quantity !== null

  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    const body = { name, unit, ...(Number(opening) > 0 ? { opening_quantity: opening, opening_date: asOn, unit_cost: cost || undefined } : {}) }
    try {
      if (row) await items.update(row.id, body)
      else await items.create({ ...body, kind })
      toast.success(row ? `${name} updated` : `${name} added`)
      onSaved()
    } catch (err: any) { setError(err.message); setBusy(false) }
  }

  return (
    <Modal title={row ? `Edit ${row.name}` : `New ${one}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={save}>
        <ErrorBox error={error} />
        <Label text="ID" hint={row ? undefined : 'Generated automatically when you save'}><Input value={row?.sku ?? 'Auto'} disabled /></Label>
        <Label text="Name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} required /></Label>
        <Label text="Unit" hint="kg, pcs, box…"><Input value={unit} onChange={(e) => setUnit(e.target.value)} required /></Label>
        {recorded
          ? <p className="text-sm text-slate-600">Opening stock: {qty(row.opening_quantity!)} {row.unit} as on {row.opening_date}. Use Stock on hand to adjust stock.</p>
          : <div className="grid grid-cols-2 gap-3">
              <Label text="Opening stock"><Input type="number" step="any" min="0" value={opening} onChange={(e) => setOpening(e.target.value)} /></Label>
              <Label text="As on date"><Input type="date" value={asOn} onChange={(e) => setAsOn(e.target.value)} required={Number(opening) > 0} /></Label>
              {costing.data?.enabled && Number(opening) > 0 && <Label text="Unit cost" hint="Needed because inventory costing is on"><Input type="number" step="any" min="0" value={cost} onChange={(e) => setCost(e.target.value)} required /></Label>}
            </div>}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={busy}>{busy ? 'Saving…' : row ? 'Save' : `Add ${one}`}</Button></div>
      </form>
    </Modal>
  )
}
