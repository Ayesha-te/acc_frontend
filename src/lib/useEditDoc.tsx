import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { documents } from '../api/endpoints'
import { Card, ErrorBox, Input, Label, Spinner } from '../components/ui'
import { useFetch } from './useFetch'

/**
 * Edit mode for a document form, switched on by ?edit=<id>. A posted document is corrected and reposted (the server
 * voids it and posts the new version in one step); one still waiting for approval is saved in place.
 */
export function useEditDoc(path: string) {
  const [params] = useSearchParams()
  const id = params.get('edit')
  const { data, loading, error } = useFetch<any>(() => (id ? documents(path).get(Number(id)) : Promise.resolve(null)), [path, id])
  const [reason, setReason] = useState('')
  const doc = id && data && String(data.id) === id ? data : null
  return {
    id, doc, error, loading: !!id && loading, reason, setReason,
    /** False while the form must not be submitted: record not loaded, not editable, or no reason given. */
    ready: !id || (!!doc && (doc.status === 'pending' || (doc.status === 'posted' && !!reason.trim()))),
    save: (body: any): Promise<any> => (id
      ? api<any>(`/${path}/${id}/correct/`, { method: 'POST', body: { ...body, reason } })
      : documents(path).create(body)),
    done: (saved: any) => (saved.replaced ? `${saved.replaced.number} corrected: replaced by ${saved.number}` : `${saved.number} updated`),
  }
}

export function EditNotice({ edit }: { edit: ReturnType<typeof useEditDoc> }) {
  if (!edit.id) return null
  if (edit.loading) return <Spinner />
  if (!edit.doc) return <ErrorBox error={edit.error ?? 'This record could not be loaded.'} />
  const { status, number } = edit.doc
  if (status !== 'posted' && status !== 'pending') return <ErrorBox error={`${number} is ${status} and cannot be edited.`} />
  return (
    <Card className="space-y-2 !bg-indigo-50/70">
      <p className="text-sm text-indigo-900">
        {status === 'pending'
          ? <>You are editing <strong>{number}</strong>, which is still waiting for approval. Nothing is posted yet.</>
          : <>You are correcting <strong>{number}</strong>. Saving reverses it in the books and posts the corrected version under a <strong>new number</strong>. The original and its entries stay on record.</>}
      </p>
      <Label text={status === 'posted' ? 'Reason for the correction' : 'Reason (optional)'}>
        <Input value={edit.reason} onChange={(e) => edit.setReason(e.target.value)} maxLength={300} required={status === 'posted'} />
      </Label>
    </Card>
  )
}
