'use client'

// Yerleşen kişi ayrıldı, aynı talebe yenisi geldi: eski yerleşme bitiş tarihiyle saklanır, yenisi ayrı kayıt olur.
// Tahsil edilmemiş ücret, taksitleriyle yeni kişiye geçer. Para alınmışsa ilk yerleşmede kalır; ikinci kez ücret açılmaz.

import { useState } from 'react'
import { UserCheck, UserMinus, X } from 'lucide-react'
import { Section } from '@/components/FormParts'
import { createClient } from '@/lib/supabase/client'
import { C, tx } from '@/components/ui'
import { DateInput } from '@/components/DateInput'
import { notify } from '@/components/Dialogs'
import { showName } from '@/lib/i18n'
import type { useLookups } from '@/lib/useLookups'

const LEFT_WORKER = 'Ayrıldı - Çalışan Kaynaklı'

export function SwapPlacement({ old, next, job, rowOf, lookups, lang, onClose, onSaved }: {
  old: { id: number; candidateId: number | null; name: string; start: string | null; before: { end_date: string | null; is_active: boolean | null; status: string | null; replacement_requested: boolean | null; replacement_requested_on: string | null } }
  next: { id: number; name: string; agentId: number | null }
  job: { id: number; employer_id: number; service: string | null; work_type: string | null; salary_currency: string | null }
  rowOf: (candidateId: number | null) => number | undefined
  lookups: ReturnType<typeof useLookups>['lookups']; lang: string; onClose: () => void; onSaved: () => void
}) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' })
  const [end, setEnd] = useState(old.before.end_date ?? today)
  const [start, setStart] = useState(today)
  const [status, setStatus] = useState(LEFT_WORKER)
  const [salary, setSalary] = useState('')
  const [currency, setCurrency] = useState(job.salary_currency ?? 'USD')
  const [busy, setBusy] = useState(false)

  async function save() {
    if (!end || !start) return notify(tx(lang, 'İki tarihi de girin.', 'Enter both dates.'))
    if (old.start && end < old.start) return notify(tx(lang, 'Ayrılma tarihi başlama tarihinden önce olamaz.', 'The leaving date cannot be before the start date.'))
    setBusy(true)
    const sb = createClient(), now = new Date().toISOString()
    const { data: was, error: closing } = await sb.from('matches').update({ end_date: end, is_active: false, status, replacement_requested: false, replacement_requested_on: null }).eq('id', old.id).select('id')
    if (closing || !was?.length) { setBusy(false); return notify(closing?.message ?? tx(lang, 'Bunun için yetkiniz yok.', 'You do not have permission for this.')) }
    const { data: made, error } = await sb.from('matches').insert({
      request_id: job.id, employer_id: job.employer_id, candidate_id: next.id, service_type: job.service, work_type: job.work_type,
      start_date: start, status: 'Devam Ediyor', is_active: true, salary: salary ? Number(salary) : null, salary_currency: currency, candidate_agent_id: next.agentId,
    }).select('id').single()
    if (error) {
      // Yeni kayıt açılamadı: eski yerleşme olduğu gibi geri gelir
      await sb.from('matches').update(old.before).eq('id', old.id)
      setBusy(false)
      return notify(error.message)
    }
    const { error: moving } = await sb.rpc('move_open_fee', { p_from: old.id, p_to: made.id })
    const oldRow = rowOf(old.candidateId), newRow = rowOf(next.id)
    const activeElsewhere = old.candidateId == null ? null
      : await sb.from('matches').select('id').eq('candidate_id', old.candidateId).eq('is_active', true).limit(1)
    const returnToPool = old.candidateId != null && activeElsewhere && !activeElsewhere.error && activeElsewhere.data.length === 0
    const results = await Promise.all([
      ...(oldRow ? [sb.from('request_candidates').update({ status: 'Ayrıldı', updated_at: now }).eq('id', oldRow)] : []),
      ...(newRow ? [sb.from('request_candidates').update({ status: 'Yerleşti', updated_at: now }).eq('id', newRow)] : []),
      ...(returnToPool ? [sb.from('candidates').update({ availability: 'Havuzda' }).eq('id', old.candidateId).in('availability', ['Yerleşti', 'Eşleşti'])] : []),
      sb.from('candidates').update({ availability: 'Yerleşti' }).eq('id', next.id),
    ])
    setBusy(false)
    const failed = moving ?? activeElsewhere?.error ?? results.find(r => r.error)?.error
    if (failed) await notify(failed.message)
    onSaved()
  }

  const input = 'w-full min-w-0 rounded-lg px-3 py-2 text-sm outline-none', st = { border: `1px solid ${C.border}`, color: C.text }
  const lbl = 'mb-1 block text-xs text-[var(--muted)]'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.4)' }} onMouseDown={onClose}>
      <div className="pop w-full max-w-lg" onMouseDown={e => e.stopPropagation()}>
        <div className="pop-head">
          <h3>{tx(lang, 'Çalışan değişti', 'Worker replaced')}</h3>
          <button type="button" onClick={onClose} aria-label={tx(lang, 'Kapat', 'Close')}><X size={18} color={C.muted} /></button>
        </div>
        <div className="pop-body space-y-5">
          <Section icon={<UserMinus size={15} strokeWidth={1.5} color="var(--brand)" />} title={`${tx(lang, 'Ayrılan', 'Left')}: ${old.name}`}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><label className={lbl}>{tx(lang, 'Ayrılma tarihi', 'Leaving date')}</label><DateInput value={end} onValueChange={setEnd} className={input} style={st} /></div>
              <div><label className={lbl}>{tx(lang, 'Nedeni', 'Reason')}</label>
                <select value={status} onChange={e => setStatus(e.target.value)} className={input} style={st}>
                  {lookups.matchStatus.filter(s => !['Devam Ediyor', 'Tehlike Çanları'].includes(s.name)).map(s => <option key={s.id} value={s.name}>{showName(s.name, lookups.matchStatus, lang)}</option>)}
                </select></div>
            </div>
          </Section>
          <Section icon={<UserCheck size={15} strokeWidth={1.5} color="var(--brand)" />} title={`${tx(lang, 'Yerine gelen', 'Replacement')}: ${next.name}`}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><label className={lbl}>{tx(lang, 'Başlama tarihi', 'Start date')}</label><DateInput value={start} onValueChange={setStart} className={input} style={st} /></div>
              <div><label className={lbl}>{tx(lang, 'Maaş', 'Salary')}</label>
                <div className="flex gap-2">
                  <input type="number" value={salary} onChange={e => setSalary(e.target.value)} className={input} style={st} />
                  <select value={currency} onChange={e => setCurrency(e.target.value)} className="rounded-lg px-2 text-sm outline-none" style={st}>{lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}</select>
                </div></div>
            </div>
          </Section>
          <p className="text-xs" style={{ color: C.muted }}>{tx(lang, 'Tahsil edilmemiş ücret yeni kişiye geçer. Ödeme alınmışsa ilk yerleşmede kalır; yeni ücret açılmaz.', 'An uncollected fee moves to the new worker. If a payment was received it stays on the first placement; no second fee is opened.')}</p>
        </div>
        <div className="pop-foot">
          <button type="button" onClick={onClose} className="pop-cancel">{tx(lang, 'İptal', 'Cancel')}</button>
          <button type="button" onClick={save} disabled={busy} className="pop-save">{tx(lang, 'Kaydet', 'Save')}</button>
        </div>
      </div>
    </div>
  )
}
