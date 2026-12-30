'use client'

// Maaş pencereleri + ortak tipler

import { useState } from 'react'
import { CheckCircle2, HandCoins, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { cents, moneyError, parseAmount, showAmount } from '@/lib/money'
import { Modal, Field, fieldCls, fieldSt } from '@/components/Modal'
import { SearchSelect } from '@/components/SearchSelect'
import { DateInput } from '@/components/DateInput'
import { C, tx } from '@/components/ui'

export type Payable = {
  id: number; kind: 'salary' | 'candidate' | 'refund' | 'other'; staff_id: number | null; candidate_id: number | null; employer_id: number | null
  party: string; period: string | null; amount: number; currency: string; due_date: string | null; note: string | null
}
export type Staff = { id: number; full_name: string; monthly_salary: number | null; salary_currency: string; active: boolean }
/** Borçtan kalan; paid = bu borca bağlı ödemeler */
export const payableLeft = (p: Payable, paid: { payable_id: number | null; debt_amount: number | null }[]) =>
  Math.max(0, cents(Number(p.amount) - paid.filter(e => e.payable_id === p.id).reduce((s, e) => s + Number(e.debt_amount ?? 0), 0)))

export const monthName = (ym: string, lang: string) =>
  new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ym}-01T00:00:00Z`))

/** Bir ayın maaş kaydını düzeltir. */
export function DebtDialog({ debt, lang, onClose, onSaved }: { debt: Payable; lang: string; onClose: () => void; onSaved: () => void }) {
  const { lookups } = useLookups()
  const [f, setF] = useState({ amount: showAmount(Number(debt.amount)), currency: debt.currency, due: debt.due_date ?? '', note: debt.note ?? '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (p: Partial<typeof f>) => setF(s => ({ ...s, ...p }))

  async function save() {
    const amount = parseAmount(f.amount)
    if (amount <= 0) return setError(tx(lang, 'Tutarı yazın.', 'Enter the amount.'))
    setSaving(true); setError('')
    const { data, error } = await createClient().from('payables').update({ amount, currency: f.currency, due_date: f.due || null, note: f.note.trim() || null }).eq('id', debt.id).select('id')
    setSaving(false)
    if (error || !data?.length) return setError(error ? moneyError(error.message, lang) : tx(lang, 'Kaydedilemedi.', 'Not saved.'))
    onSaved()
  }
  return (
    <Modal lang={lang} saving={saving} onClose={onClose} onSave={save} icon={<HandCoins size={17} color={C.brand} />} title={tx(lang, 'Ayın maaşını düzelt', 'Edit month salary')}>
      <p className="text-sm" style={{ color: C.text }}><b>{debt.party}</b>{debt.period && <> · {monthName(debt.period.slice(0, 7), lang)}</>}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tx(lang, 'Tutar', 'Amount')}><input inputMode="decimal" value={f.amount} onChange={e => set({ amount: e.target.value })} className={`${fieldCls} text-right tabular-nums`} style={fieldSt} /></Field>
        <Field label={tx(lang, 'Para birimi', 'Currency')}>
          <SearchSelect disabled={!!debt} value={f.currency} onChange={e => set({ currency: e.target.value })} className={fieldCls} style={fieldSt}>{lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}</SearchSelect>
        </Field>
        <Field label={tx(lang, 'Vade', 'Due date')}><DateInput value={f.due} onValueChange={v => set({ due: v })} className={fieldCls} style={fieldSt} /></Field>
        <Field label={tx(lang, 'Notlar', 'Notes')}><input value={f.note} onChange={e => set({ note: e.target.value })} className={fieldCls} style={fieldSt} /></Field>
      </div>
      {error && <p role="alert" className="text-sm font-medium" style={{ color: C.red }}>{error}</p>}
    </Modal>
  )
}

export function StaffDialog({ staff, lang, onClose, onSaved }: { staff: Staff; lang: string; onClose: () => void; onSaved: () => void }) {
  const { lookups } = useLookups()
  const [f, setF] = useState({ name: staff.full_name, salary: staff.monthly_salary ? showAmount(Number(staff.monthly_salary)) : '', currency: staff.salary_currency, active: staff.active })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function save() {
    if (!f.name.trim()) return setError(tx(lang, 'İsim girin.', 'Enter a name.'))
    setSaving(true); setError('')
    const { data, error } = await createClient().from('staff_members').update({ full_name: f.name.trim(), monthly_salary: parseAmount(f.salary) || null, salary_currency: f.currency, active: f.active }).eq('id', staff.id).select('id')
    setSaving(false)
    if (error || !data?.length) return setError(error?.message ?? tx(lang, 'Kaydedilemedi.', 'Not saved.'))
    onSaved()
  }
  return (
    <Modal lang={lang} saving={saving} onClose={onClose} onSave={save} title={tx(lang, 'Aylık maaş', 'Monthly salary')} icon={<Users size={17} color={C.brand} />}>
      <Field label={tx(lang, 'Ad soyad', 'Full name')}><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} className={fieldCls} style={fieldSt} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tx(lang, 'Aylık tutar', 'Monthly amount')}><input inputMode="decimal" value={f.salary} onChange={e => setF({ ...f, salary: e.target.value })} className={`${fieldCls} text-right tabular-nums`} style={fieldSt} /></Field>
        <Field label={tx(lang, 'Para birimi', 'Currency')}><SearchSelect value={f.currency} onChange={e => setF({ ...f, currency: e.target.value })} className={fieldCls} style={fieldSt}>{lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}</SearchSelect></Field>
      </div>
      <label className="flex items-center gap-2 text-sm" style={{ color: C.text }}><input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} /> {tx(lang, 'Maaş alıyor', 'On payroll')} {f.active && <CheckCircle2 size={14} color={C.green} />}</label>
      <p className="text-xs" style={{ color: C.muted }}>{tx(lang, 'Oluşturulmuş ayların tutarı değişmez; yeni aylar bu tutarla açılır.', 'Months already created keep their amount; new months use this one.')}</p>
      {error && <p role="alert" className="text-sm font-medium" style={{ color: C.red }}>{error}</p>}
    </Modal>
  )
}
