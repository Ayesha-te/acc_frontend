import { useEffect, useState } from 'react'
import { Item, resource } from '../api/endpoints'
import { useAuth } from '../features/auth/AuthContext'
import { Select } from './ui'

type Kind = Item['kind']
const GROUPS: Record<Kind, string> = { raw_material: 'Raw materials', finished_good: 'Finished goods' }

/** Value of the "no item" choice where a line must say either which item it is or that it is something else. */
export const OTHER = 'other'

/** Active raw materials and finished goods of the current organization. */
export function useItems() {
  const { org } = useAuth()
  const [items, setItems] = useState<Item[] | null>(null)
  useEffect(() => {
    resource<Item>('inventory/items').list({ is_active: 'true' }).then(setItems).catch(() => setItems([]))
  }, [org?.id])
  return items
}

export function ItemSelect({ items, kinds, value, onChange, required, emptyLabel, allowOther }: {
  items: Item[] | null
  kinds: Kind[]
  value: string
  onChange(value: string, item?: Item): void
  required?: boolean
  emptyLabel?: string
  allowOther?: boolean
}) {
  const what = kinds.length > 1 ? 'raw material or finished good' : GROUPS[kinds[0]].toLowerCase().slice(0, -1)
  const shown = items?.filter((i) => kinds.includes(i.kind)) ?? []
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value, shown.find((i) => String(i.id) === e.target.value))} required={required} aria-label={what}>
      <option value="">{!items ? 'Loading…' : emptyLabel ?? (shown.length || allowOther ? `Select ${what}…` : `No ${what} yet - add one under Inventory`)}</option>
      {/* a line may point to an item that has since been deactivated: keep showing it */}
      {value && value !== OTHER && items && !shown.some((i) => String(i.id) === value) && <option value={value}>Current item (inactive)</option>}
      {kinds.map((k) => (
        <optgroup key={k} label={GROUPS[k]}>
          {shown.filter((i) => i.kind === k).map((i) => <option key={i.id} value={i.id}>{i.name} ({i.sku})</option>)}
        </optgroup>
      ))}
      {allowOther && <option value={OTHER}>Other / service (type a description)</option>}
    </Select>
  )
}
