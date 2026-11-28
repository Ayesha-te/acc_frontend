import { api } from '../api/client'
import { formatDubai } from '../lib/format'
import { useFetch } from '../lib/useFetch'
import { ErrorBox } from './ui'

export type AuditRow = { id: number; at: string; by: string | null; action: 'edit' | 'correct'; record_type: string; record: string; replacement: string; reason: string; changes: Record<string, [unknown, unknown]> }

const show = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '—'
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' && x ? Object.entries(x).filter(([, y]) => y !== null && y !== '').map(([k, y]) => `${k.replace(/_/g, ' ')}: ${y}`).join(', ') : String(x))).join(' | ') || '—'
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}

export function AuditList({ rows, showRecord }: { rows: AuditRow[]; showRecord?: boolean }) {
  return (
    <ul className="space-y-3">
      {rows.map((e) => (
        <li key={e.id} className="rounded-xl p-3 text-sm ring-1 ring-slate-200">
          <div className="font-semibold text-slate-900">
            {e.action === 'correct' ? `${e.record} corrected → ${e.replacement}` : `${showRecord ? `${e.record_type.split('.')[1]} “${e.record}” ` : ''}edited`}
          </div>
          <div className="text-xs text-slate-500">{e.by ?? 'unknown'} · {formatDubai(e.at)}{e.reason ? ` · ${e.reason}` : ''}</div>
          <dl className="mt-1 space-y-0.5 text-xs">
            {Object.entries(e.changes).map(([k, [a, b]]) => (
              <div key={k} className="break-words"><dt className="inline font-semibold text-slate-700">{k.replace(/_/g, ' ')}: </dt><dd className="inline text-slate-600"><span className="line-through decoration-slate-400">{show(a)}</span> → {show(b)}</dd></div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  )
}

/** "Who changed what" for one document, including the versions it replaced or was replaced by. */
export function EditHistory({ path, id }: { path: string; id: number }) {
  const { data, error } = useFetch(() => api<AuditRow[]>(`/${path}/${id}/history/`), [path, id])
  if (error) return <ErrorBox error={error} />
  if (!data?.length) return null
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-slate-700">Edit history</h3>
      <AuditList rows={data} />
    </section>
  )
}
