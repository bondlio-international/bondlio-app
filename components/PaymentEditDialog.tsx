'use client'

// Alınmış bir ödemeyi düzeltir: tutar, ödeme tarihi, hesap, not.

import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { cents, moneyError, parseAmount, showAmount } from '@/lib/money'
import { gcalSyncSoon } from '@/lib/gcal-client'
import { DateInput } from '@/components/DateInput'
import { SearchSelect } from '@/components/SearchSelect'
import { Modal, Field, fieldCls, fieldSt } from '@/components/Modal'
import { C, tx } from '@/components/ui'

export type PaidRow = { id: number; amount: number; currency: string; fee_equiv: number | null; paid_date: string | null; account: string | null; note: string | null }

export function PaymentEditDialog({ payment: p, title, feeCur, lang, onClose, onSaved }: {
  payment: PaidRow; title: string; feeCur: string; lang: string; onClose: () => void; onSaved: () => void
}) {
  const { lookups } = useLookups()
  const [f, setF] = useState({ amount: showAmount(Number(p.amount)), equiv: p.fee_equiv != null ? showAmount(Number(p.fee_equiv)) : '', date: p.paid_date ?? '', account: p.account ?? '', note: p.note ?? '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (x: Partial<typeof f>) => { setF(s => ({ ...s, ...x })); setError('') }
  const foreign = p.currency !== feeCur
  // Dövizli ödemede tutar değişince borçtan düşen karşılık aynı kurla yenilenir
  const scaled = (v: string) => (p.fee_equiv != null && Number(p.amount) ? cents(parseAmount(v) * Number(p.fee_equiv) / Number(p.amount)) : null)

  async function save() {
    const amount = parseAmount(f.amount), equiv = parseAmount(f.equiv)
    if (amount <= 0) return setError(tx(lang, 'Tutarı yazın.', 'Enter the amount.'))
    if (foreign && equiv <= 0) return setError(tx(lang, `${feeCur} karşılığını yazın.`, `Enter the ${feeCur} equivalent.`))
    if (!f.date) return setError(tx(lang, 'Ödeme tarihini girin.', 'Enter the payment date.'))
    if (!f.account) return setError(tx(lang, 'Hesabı seçin.', 'Choose the account.'))
    const sameAmount = amount === Number(p.amount)
    setSaving(true); setError('')
    const { data, error } = await createClient().from('installments').update({
      amount, paid_date: f.date, account: f.account, note: f.note.trim() || null,
      // Tutar aynıysa karşılık korunur (borcu kapatan ödemede tutardan farklı olabilir)
      ...(foreign ? { fee_equiv: equiv, ...(equiv === scaled(f.amount) ? {} : { fx_rate: null }) } : sameAmount ? {} : { fee_equiv: amount }),
    }).eq('id', p.id).select('id')
    setSaving(false)
    if (error || !data?.length) return setError(error ? moneyError(error.message, lang) : tx(lang, 'Kaydedilemedi.', 'Not saved.'))
    gcalSyncSoon()
    onSaved()
  }

  return (
    <Modal lang={lang} title={tx(lang, 'Ödemeyi düzenle', 'Edit payment')} icon={<Pencil size={16} color={C.brand} />} saving={saving} onClose={onClose} onSave={save}>
      <p className="text-sm font-semibold" style={{ color: C.text }}>{title}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tx(lang, `Gelen tutar (${p.currency})`, `Amount (${p.currency})`)}>
          <input inputMode="decimal" value={f.amount} onChange={e => { const s = scaled(e.target.value); set({ amount: e.target.value, ...(foreign && s != null ? { equiv: showAmount(s) } : {}) }) }} className={`${fieldCls} text-right tabular-nums`} style={fieldSt} />
        </Field>
        {foreign && <Field label={tx(lang, `Borçtan düşen (${feeCur})`, `Off the balance (${feeCur})`)}>
          <input inputMode="decimal" value={f.equiv} onChange={e => set({ equiv: e.target.value })} className={`${fieldCls} text-right tabular-nums`} style={fieldSt} />
        </Field>}
        <Field label={tx(lang, 'Ödeme tarihi', 'Paid on')}><DateInput value={f.date} onValueChange={v => set({ date: v })} className={fieldCls} style={fieldSt} /></Field>
        <Field label={tx(lang, 'Hangi hesaba girdi', 'Into account')}>
          <SearchSelect value={f.account} onChange={e => set({ account: e.target.value })} className={fieldCls} style={fieldSt}>
            <option value="">{tx(lang, 'Hesap seçin', 'Choose account')}</option>
            {lookups.accounts.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
          </SearchSelect>
        </Field>
      </div>
      <Field label={tx(lang, 'Notlar', 'Notes')}><input value={f.note} onChange={e => set({ note: e.target.value })} className={fieldCls} style={fieldSt} /></Field>
      {error && <p role="alert" className="text-sm font-medium" style={{ color: C.red }}>{error}</p>}
    </Modal>
  )
}
