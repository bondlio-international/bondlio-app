'use client'

// Tahsilat planı: kalan borcu tarihlere böler. Ödenmemiş eski taksitlerin yerine geçer.

import { useState } from 'react'
import { CalendarClock, Plus, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { todayIso } from '@/lib/period'
import { cents, moneyError, parseAmount, showAmount } from '@/lib/money'
import { DateInput } from '@/components/DateInput'
import { Modal, fieldCls, fieldSt } from '@/components/Modal'
import { C, tx, fmtMoney } from '@/components/ui'

type Row = { due: string; amount: string }

/** Ayın son günü taşmaz: 31 Ocak + 1 ay = 28 Şubat */
function addMonths(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number)
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10)
}

export function PlanDialog({ matchId, title, remaining, currency, current, startDate, lang, onClose, onSaved }: {
  matchId: number; title: string; remaining: number; currency: string; current: { due: string | null; amount: number }[]
  startDate?: string | null; lang: string; onClose: () => void; onSaved: () => void
}) {
  const first = startDate && startDate > todayIso() ? startDate : todayIso()
  const split = (n: number, from: string): Row[] => {
    const base = Math.floor(remaining / n * 100) / 100
    return Array.from({ length: n }, (_, k) => ({ due: addMonths(from, k), amount: showAmount(k === n - 1 ? cents(remaining - base * (n - 1)) : base) }))
  }
  const [rows, setRows] = useState<Row[]>(() => current.length ? current.map(r => ({ due: r.due ?? '', amount: showAmount(r.amount) })) : split(1, first))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const total = cents(rows.reduce((s, r) => s + parseAmount(r.amount), 0))
  const diff = cents(remaining - total)
  const set = (i: number, patch: Partial<Row>) => setRows(list => list.map((r, k) => (k === i ? { ...r, ...patch } : r)))

  async function save() {
    if (rows.some(r => !r.due || parseAmount(r.amount) <= 0)) return setError(tx(lang, 'Her satıra tarih ve tutar girin.', 'Enter a date and an amount on every row.'))
    if (diff < -0.05) return setError(tx(lang, `Plan kalandan ${fmtMoney(-diff, currency)} fazla.`, `The plan is ${fmtMoney(-diff, currency)} over the balance.`))
    setSaving(true); setError('')
    const { error } = await createClient().rpc('set_collection_plan', { p_match: matchId, p_rows: rows.map(r => ({ due: r.due, amount: parseAmount(r.amount) })) })
    setSaving(false)
    if (error) return setError(moneyError(error.message, lang))
    onSaved()
  }

  return (
    <Modal lang={lang} title={tx(lang, 'Tahsilat planı', 'Payment plan')} icon={<CalendarClock size={17} color={C.brand} />} saving={saving} onClose={onClose} onSave={save}>
      <p className="text-sm" style={{ color: C.text }}><b>{title}</b> · {tx(lang, 'kalan', 'due')} <b>{fmtMoney(remaining, currency)}</b></p>
      <div className="flex flex-wrap items-center gap-1.5 text-xs" style={{ color: C.muted }}>
        {tx(lang, 'Eşit böl:', 'Split equally:')}
        {[1, 2, 3, 4, 5, 6].map(n => (
          <button key={n} type="button" onClick={() => setRows(split(n, rows[0]?.due || first))} className="px-2.5 py-1 rounded-lg font-semibold"
            style={rows.length === n ? { background: 'rgba(240,140,95,0.2)', color: C.text } : { background: C.bg, color: C.text }}>
            {n === 1 ? tx(lang, 'Tek ödeme', 'Single') : tx(lang, `${n} taksit`, `${n} parts`)}
          </button>
        ))}
      </div>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-5 text-xs font-semibold" style={{ color: C.muted }}>{i + 1}.</span>
            <DateInput value={r.due} onValueChange={v => set(i, { due: v })} aria-label={tx(lang, 'Vade', 'Due date')} className={fieldCls} style={fieldSt} />
            <input inputMode="decimal" aria-label={tx(lang, 'Tutar', 'Amount')} value={r.amount} onChange={e => set(i, { amount: e.target.value })} className={`${fieldCls} text-right tabular-nums`} style={fieldSt} />
            <span className="text-xs w-8" style={{ color: C.muted }}>{currency}</span>
            <button type="button" disabled={rows.length === 1} onClick={() => setRows(list => list.filter((_, k) => k !== i))} aria-label={tx(lang, 'Satırı sil', 'Remove row')} className="p-1 disabled:opacity-30"><Trash2 size={14} color={C.red} /></button>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 text-xs">
        <button type="button" onClick={() => setRows(list => [...list, { due: list.length ? addMonths(list[list.length - 1].due || first, 1) : first, amount: diff > 0 ? showAmount(diff) : '' }])}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold" style={{ background: C.bg, color: C.text }}><Plus size={12} /> {tx(lang, 'Satır ekle', 'Add row')}</button>
        <span className="flex-1" />
        <span style={{ color: Math.abs(diff) <= 0.05 ? C.green : diff > 0 ? C.amber : C.red }}>
          {Math.abs(diff) <= 0.05 ? tx(lang, 'Kalanın tamamı planlı', 'Fully planned')
            : diff > 0 ? tx(lang, `${fmtMoney(diff, currency)} plansız kalır`, `${fmtMoney(diff, currency)} stays unplanned`)
              : tx(lang, `${fmtMoney(-diff, currency)} fazla`, `${fmtMoney(-diff, currency)} over`)}
        </span>
      </div>
      {error && <p role="alert" className="text-sm font-medium" style={{ color: C.red }}>{error}</p>}
    </Modal>
  )
}
