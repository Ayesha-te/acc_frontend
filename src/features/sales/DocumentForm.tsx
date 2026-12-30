import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Account, documents } from '../../api/endpoints'
import { ItemSelect, OTHER, useItems } from '../../components/ItemSelect'
import { Button, Card, ErrorBox, Input, Label, PageHeader, Select } from '../../components/ui'
import { BranchSelect } from '../../components/BranchSelect'
import { PartySelect } from '../../components/PartySelect'
import { TaxHint, TaxSelect, useTaxRates } from '../../components/TaxSelect'
import { EditNotice, useEditDoc } from '../../lib/useEditDoc'
import { useToast } from '../../lib/toast'
import { money, todayDubai } from '../../lib/format'
import { useSubmit } from '../../lib/useSubmit'

type Item = { description: string; quantity: string; unit_price: string; tax_rate: string; item?: string; income_account?: string }
const blank = (income_account = ''): Item => ({ description: '', quantity: '1', unit_price: '', tax_rate: '0', income_account })
/** Accounts a sales line may credit: active income accounts, except the Sales Returns contra account (server enforces the same). */
export const eligibleIncome = (list: Account[]) => list.filter((a) => a.type === 'income' && a.is_active !== false && a.system_code !== 'SALES_RETURNS')

/**
 * Invoice / return entry form, parameterised by API path. Sales and purchases pass different props;
 * neither module imports the other. Totals shown here are a preview - the server computes the real ones.
 */
export function InvoiceForm({ path, partyKind, kind, backTo, title }: {
  path: string
  partyKind: 'customer' | 'supplier'
  kind: 'invoice' | 'return'
  backTo: string
  title: string
}) {
  const nav = useNavigate()
  const toast = useToast()
  const isSales = path === 'sales/invoices'
  // Invoice lines can name an item (sales: a finished good; purchases: a raw material or finished good), which moves stock.
  // Sales lines may leave it out. A purchase line is either an item or "Other" with a typed description.
  // Sales revenue posts to the organization's income account (Sales Revenue), chosen by the server. Sales descriptions are optional.
  const salesInvoice = isSales && kind === 'invoice'
  const purchaseInvoice = !isSales && kind === 'invoice'
  const descOptional = isSales
  const itemList = useItems()
  const rates = useTaxRates().data
  const [party, setParty] = useState('')
  const [date, setDate] = useState(todayDubai())
  const [original, setOriginal] = useState('')
  const [branch, setBranch] = useState('')
  const [narration, setNarration] = useState('')
  const [dueDate, setDueDate] = useState('')
  const edit = useEditDoc(path)
  useEffect(() => {
    const d = edit.doc
    if (!d) return
    setParty(String(d.party)); setDate(d.date); setDueDate(d.due_date ?? ''); setNarration(d.narration ?? '')
    setBranch(d.branch ? String(d.branch) : ''); setOriginal(d.original ? String(d.original) : '')
    setItems(d.items.map((l: any) => ({
      description: l.description ?? '', quantity: String(Number(l.quantity)), unit_price: String(Number(l.unit_price)), tax_rate: String(Number(l.tax_rate)),
      item: l.item ? String(l.item) : purchaseInvoice && l.description ? OTHER : undefined, income_account: salesInvoice && l.income_account ? String(l.income_account) : '',  // kept as posted when editing
    })))
  }, [edit.doc]) // eslint-disable-line react-hooks/exhaustive-deps
  const [items, setItems] = useState<Item[]>([blank()])
  // Sales invoices can pick up posted billable expenses of the chosen customer (charged once, at cost).
  const [billableList, setBillableList] = useState<{ id: number; number: string; total: string; narration: string }[]>([])
  const [billed, setBilled] = useState<number[]>([])
  useEffect(() => {
    setBilled([]); setBillableList([])
    if (path !== 'sales/invoices' || kind !== 'invoice' || !party) return
    documents('expenses').list({ customer: party, is_billable: 'true', status: 'posted', page_size: 200 }).then((r) => setBillableList(r.results.filter((e: any) => !e.billed_invoice))).catch(() => {})
  }, [party, path, kind])
  const [invoices, setInvoices] = useState<{ id: number; number: string; date: string; total: string; branch: number | null }[]>([])
  const [loadingInvoices, setLoadingInvoices] = useState(false)

  // Returns pick the original from the selected party's posted invoices (the server still validates the limit).
  useEffect(() => {
    setOriginal(edit.doc && String(edit.doc.party) === party ? String(edit.doc.original ?? '') : '')
    setInvoices([])
    if (kind !== 'return' || !party) return
    let live = true
    setLoadingInvoices(true)
    documents(path).list({ party, kind: 'invoice', status: 'posted', ordering: '-date', page_size: 200 })
      .then((r) => live && setInvoices(r.results))
      .finally(() => live && setLoadingInvoices(false))
    return () => { live = false }
  }, [kind, party, path, edit.doc])

  const set = (i: number, patch: Partial<Item>) => setItems(items.map((it, j) => (j === i ? { ...it, ...patch } : it)))
  const net = items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unit_price || 0), 0)
  const tax = items.reduce((s, it) => s + (Number(it.quantity || 0) * Number(it.unit_price || 0) * Number(it.tax_rate || 0)) / 100, 0)

  const { submit, busy, error } = useSubmit(
    (idempotency_key) =>
      edit.save({ kind, party: Number(party), date, narration, ...(edit.id && dueDate && dueDate >= date ? { due_date: dueDate } : {}), items: items.map(({ item, income_account, ...rest }) => ({ ...rest, item: item && item !== OTHER ? Number(item) : null, ...(salesInvoice && income_account ? { income_account: Number(income_account) } : {}) })), idempotency_key, branch: branch ? Number(branch) : null, original: kind === 'return' ? Number(original) : undefined, billable_expenses: billed.length ? billed : undefined }),
    (doc: any) => { toast.success(edit.id ? edit.done(doc) : `${doc.number} posted`); nav(backTo) },
  )

  return (
    <form className={`${salesInvoice ? 'max-w-5xl' : 'max-w-4xl'} space-y-4`} onSubmit={(e) => { e.preventDefault(); submit() }}>
      <PageHeader title={edit.id ? `Edit ${edit.doc?.number ?? ''}` : title} />
      <EditNotice edit={edit} />
      <ErrorBox error={error} />
      <Card className="grid gap-3 sm:grid-cols-3">
        <Label text={partyKind === 'customer' ? 'Customer' : 'Supplier'}><PartySelect kind={partyKind} value={party} onChange={setParty} /></Label>
        <Label text="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Label>
        {edit.id && kind === 'invoice' && <Label text="Due date"><Input type="date" value={dueDate} min={date} onChange={(e) => setDueDate(e.target.value)} /></Label>}
        <BranchSelect value={branch} onChange={setBranch} />
        {kind === 'return' && (
          <Label text="Original invoice">
            <Select value={original} onChange={(e) => { setOriginal(e.target.value); const inv = invoices.find((i) => String(i.id) === e.target.value); if (inv) setBranch(inv.branch ? String(inv.branch) : '') }} required disabled={!party || loadingInvoices}>
              <option value="">
                {!party ? `Select a ${partyKind} first` : loadingInvoices ? 'Loading…' : invoices.length ? 'Select invoice…' : `No posted invoices for this ${partyKind}`}
              </option>
              {invoices.map((inv) => <option key={inv.id} value={inv.id}>{inv.number} · {inv.date} · {money(inv.total)}</option>)}
            </Select>
          </Label>
        )}
        <div className="sm:col-span-3"><Label text="Narration"><Input value={narration} onChange={(e) => setNarration(e.target.value)} /></Label></div>
      </Card>
      <Card className="space-y-2">
        <div className="hidden grid-cols-12 gap-2 text-xs font-medium text-slate-500 sm:grid">
          {salesInvoice && <span className="col-span-3">Finished good <span className="font-normal text-slate-400">(optional)</span></span>}
          <span className={salesInvoice ? 'col-span-3' : 'col-span-4'}>{purchaseInvoice ? 'Raw material / finished good' : <>Description{descOptional && <span className="font-normal text-slate-400"> (optional)</span>}</>}</span>
          <span className={salesInvoice ? 'col-span-1' : 'col-span-2'}>Qty</span><span className="col-span-2">Unit price</span><span className={salesInvoice ? 'col-span-2' : 'col-span-3'}>Tax</span>
        </div>
        {items.map((it, i) => (
          <div key={i} className="grid grid-cols-12 gap-2 border-b border-slate-100 pb-2 last:border-0 sm:border-0 sm:pb-0">
            {salesInvoice && (
              <div className="col-span-12 sm:col-span-3">
                <ItemSelect items={itemList} kinds={['finished_good']} value={it.item ?? ''} emptyLabel="No item (service / other)"
                  onChange={(value, picked) => set(i, { item: value || undefined, ...(picked && (!it.description || itemList?.some((x) => x.name === it.description)) ? { description: picked.name } : {}) })} />
              </div>
            )}
            <div className={`col-span-12 space-y-1 ${salesInvoice ? 'sm:col-span-3' : 'sm:col-span-4'}`}>
              {purchaseInvoice ? (
                <>
                  <ItemSelect items={itemList} kinds={['raw_material', 'finished_good']} value={it.item ?? ''} required allowOther
                    onChange={(value, picked) => set(i, { item: value || undefined, description: picked?.name ?? '' })} />
                  {it.item === OTHER && <Input placeholder="Description" value={it.description} onChange={(e) => set(i, { description: e.target.value })} required aria-label="Description" />}
                </>
              ) : (
                <Input placeholder={descOptional ? 'Description (optional)' : 'Description'} value={it.description} onChange={(e) => set(i, { description: e.target.value })} required={!descOptional} aria-label="Description" />
              )}
              {kind === 'return' && (
                <ItemSelect items={itemList} kinds={isSales ? ['finished_good'] : ['raw_material', 'finished_good']} value={it.item ?? ''} emptyLabel="Not a stock item"
                  onChange={(value, picked) => set(i, { item: value || undefined, ...(picked && !it.description ? { description: picked.name } : {}) })} />
              )}
            </div>
            <Input className={`col-span-4 ${salesInvoice ? 'sm:col-span-1' : 'sm:col-span-2'}`} type="number" step="any" min="0" value={it.quantity} onChange={(e) => set(i, { quantity: e.target.value })} required aria-label="Quantity" placeholder="Qty" />
            <Input className="col-span-4 sm:col-span-2" type="number" step="any" min="0" value={it.unit_price} onChange={(e) => set(i, { unit_price: e.target.value })} required aria-label="Unit price" placeholder="Unit price" />
            <div className={`col-span-8 ${salesInvoice ? 'sm:col-span-2' : 'sm:col-span-3'}`}><TaxSelect rates={rates} value={it.tax_rate} onChange={(v) => set(i, { tax_rate: v })} /></div>
            <Button type="button" variant="ghost" className="col-span-1" disabled={items.length === 1} onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Remove line">×</Button>
          </div>
        ))}
        <Button type="button" variant="ghost" onClick={() => setItems([...items, blank()])}>+ Add line</Button>
        {billableList.length > 0 && (
          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
            <p className="mb-1 font-medium">Billable expenses for this customer (added at cost, once)</p>
            {billableList.map((e) => (
              <label key={e.id} className="flex items-center gap-2">
                <input type="checkbox" checked={billed.includes(e.id)} onChange={(ev) => setBilled(ev.target.checked ? [...billed, e.id] : billed.filter((x) => x !== e.id))} />
                {e.number} {e.narration} · {money(e.total)}
              </label>))}
          </div>)}
        <TaxHint rates={rates} />
        <div className="ml-auto w-56 space-y-1 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><span>{money(net)}</span></div>
          <div className="flex justify-between"><span>Tax</span><span>{money(tax)}</span></div>
          <div className="flex justify-between border-t pt-1 font-semibold"><span>Total</span><span>{money(net + tax)}</span></div>
        </div>
      </Card>
      <div className="flex gap-2">
        <Button disabled={busy || !edit.ready}>{busy ? 'Saving…' : edit.id ? 'Save changes' : 'Post'}</Button>
        <Button type="button" variant="ghost" onClick={() => nav(backTo)}>Cancel</Button>
      </div>
    </form>
  )
}
