import { FormEvent, useState } from 'react'
import { Button, ErrorBox, Input, Label, Modal, Select } from './ui'

export type Field = {
  key: string
  label: string
  type?: 'text' | 'email' | 'number' | 'date' | 'select' | 'checkbox' | 'lines'
  options?: [value: string | number, label: string][]
  required?: boolean
  hint?: string
}
type LineRow = { description: string; quantity: string; unit_price: string; tax_rate: string }
const LINE_COLS: [keyof LineRow, string, string][] = [['description', 'Description', 'col-span-12 sm:col-span-5'], ['quantity', 'Qty', 'col-span-4 sm:col-span-2'], ['unit_price', 'Unit price', 'col-span-4 sm:col-span-2'], ['tax_rate', 'Tax %', 'col-span-4 sm:col-span-2']]

/** One edit dialog for every setup / master record. Only the listed fields are sent; the server validates and logs them. */
export function EditModal({ title, record, fields, onSave, onClose }: {
  title: string; record: Record<string, any>; fields: Field[]; onSave(patch: Record<string, any>): Promise<unknown>; onClose(): void
}) {
  const [v, setV] = useState<Record<string, any>>(() => Object.fromEntries(fields.map((f) => [f.key,
    f.type === 'checkbox' ? !!record[f.key]
      : f.type === 'lines' ? (record[f.key] ?? []).map((l: any) => ({ description: l.description, quantity: l.quantity, unit_price: l.unit_price, tax_rate: l.tax_rate }))
      : record[f.key] ?? ''])))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (key: string, value: any) => setV((x) => ({ ...x, [key]: value }))
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    const patch = Object.fromEntries(fields.map((f) => [f.key, f.type === 'date' && v[f.key] === '' ? null : v[f.key]]))
    try { await onSave(patch); onClose() } catch (err: any) { setError(err.message); setBusy(false) }
  }
  return (
    <Modal title={title} onClose={onClose} wide={fields.some((f) => f.type === 'lines')}>
      <form className="space-y-3" onSubmit={submit}>
        <ErrorBox error={error} />
        {fields.map((f) => f.type === 'checkbox' ? (
          <label key={f.key} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={v[f.key]} onChange={(e) => set(f.key, e.target.checked)} /> {f.label}</label>
        ) : f.type === 'lines' ? (
          <div key={f.key} className="space-y-2">
            <div className="text-sm font-medium text-slate-700">{f.label}</div>
            {(v[f.key] as LineRow[]).map((row, i) => (
              <div key={i} className="grid grid-cols-12 gap-2">
                {LINE_COLS.map(([k, label, cls]) => (
                  <Input key={k} className={cls} aria-label={label} placeholder={label} required={k !== 'tax_rate'} type={k === 'description' ? 'text' : 'number'} step="any"
                    value={row[k]} onChange={(e) => set(f.key, (v[f.key] as LineRow[]).map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)))} />
                ))}
                <Button type="button" variant="ghost" className="col-span-12 sm:col-span-1" aria-label="Remove line" disabled={v[f.key].length === 1} onClick={() => set(f.key, (v[f.key] as LineRow[]).filter((_, j) => j !== i))}>×</Button>
              </div>
            ))}
            <Button type="button" variant="ghost" onClick={() => set(f.key, [...v[f.key], { description: '', quantity: '1', unit_price: '', tax_rate: '0' }])}>+ Add line</Button>
          </div>
        ) : (
          <Label key={f.key} text={f.label} hint={f.hint}>
            {f.type === 'select'
              ? <Select value={v[f.key]} required={f.required} onChange={(e) => set(f.key, e.target.value)}>{(f.options ?? []).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
              : <Input type={f.type ?? 'text'} step={f.type === 'number' ? 'any' : undefined} required={f.required} value={v[f.key]} onChange={(e) => set(f.key, e.target.value)} />}
          </Label>
        ))}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button></div>
      </form>
    </Modal>
  )
}
