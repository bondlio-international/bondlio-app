'use client'

// Aracı komisyonu ödemesi: tarih, tutar ve hesap sorulur; ödeme Giderler'e aracı adına
// "Aracı Komisyonu" olarak yazılır ve yerleşmedeki komisyon "ödendi" işaretlenir.
// Böylece hem kasadan düşer hem aracının "Yapılan ödemeler" sekmesinde tarihiyle görünür.

import { useEffect, useState } from 'react'
import { Handshake, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { DateInput } from '@/components/DateInput'
import { C, tx, fmtMoney } from '@/components/ui'
import { notify } from '@/components/Dialogs'

export type CommissionPayRequest = {
  matchId: number
  side: 'employer' | 'candidate'
  agentId: number
  agentName: string
  amount: number
  currency: string
  /** Gider açıklamasında görünür: aday / işveren adı */
  about?: string
}

type Req = CommissionPayRequest & { resolve: (ok: boolean) => void }
let push: ((r: Req) => void) | null = null

/** Ödeme penceresini açar. Kaydedilirse true döner (gider yazıldı, komisyon ödendi işaretlendi). */
export function payCommission(r: CommissionPayRequest): Promise<boolean> {
  return new Promise(resolve => {
    if (!push) { resolve(false); return }
    push({ ...r, resolve })
  })
}

const today = () => new Date().toISOString().slice(0, 10)

/** Dashboard düzeninde bir kez yerleştirilir. */
export function CommissionPayHost({ lang }: { lang: string }) {
  const [req, setReq] = useState<Req | null>(null)
  useEffect(() => {
    push = r => setReq(r)
    return () => { push = null }
  }, [])
  if (!req) return null
  return <PayDialog key={`${req.matchId}-${req.side}`} req={req} lang={lang} onDone={ok => { req.resolve(ok); setReq(null) }} />
}

function PayDialog({ req, lang, onDone }: { req: Req; lang: string; onDone: (ok: boolean) => void }) {
  const supabase = createClient()
  const { lookups } = useLookups()
  const [f, setF] = useState({ date: today(), amount: String(req.amount || ''), currency: req.currency || 'USD', account: '', note: '' })
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof f, v: string) => setF(s => ({ ...s, [k]: v }))

  async function save() {
    const amount = Number(f.amount)
    if (!amount || amount <= 0) return notify(tx(lang, 'Ödenen tutarı girin.', 'Enter the amount paid.'))
    if (!f.date) return notify(tx(lang, 'Ödeme tarihini girin.', 'Enter the payment date.'))
    setSaving(true)
    const sideTr = req.side === 'employer' ? 'işveren aracısı' : 'aday aracısı'
    const description = [`Komisyon · ${req.agentName}`, req.about, `yerleşme #${req.matchId} (${sideTr})`].filter(Boolean).join(' · ')
    const exp = await supabase.from('expenses').insert({
      description, category: 'Aracı Komisyonu', agent_id: req.agentId,
      amount, currency: f.currency, expense_date: f.date, account: f.account || null, notes: f.note || null,
    })
    if (exp.error) { setSaving(false); return notify(exp.error.message) }
    const m = await supabase.from('matches').update({ [`${req.side}_agent_paid`]: true }).eq('id', req.matchId)
    setSaving(false)
    if (m.error) return notify(m.error.message)
    onDone(true)
  }

  const input = 'w-full px-3 py-2 rounded-lg text-sm outline-none'
  const st = { border: `1px solid ${C.border}`, color: C.text }
  const lbl = 'block text-xs font-medium text-gray-500 mb-1'
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.4)' }} onMouseDown={() => onDone(false)}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" onMouseDown={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: `1px solid ${C.border}` }}>
          <h3 className="font-bold inline-flex items-center gap-2" style={{ color: C.text }}>
            <Handshake size={16} color={C.green} /> {tx(lang, 'Komisyon ödemesi', 'Commission payment')}
          </h3>
          <button onClick={() => onDone(false)}><X size={18} color={C.muted} /></button>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-sm" style={{ color: C.text }}>
            <b>{req.agentName}</b>{req.about ? ` · ${req.about}` : ''}
            {req.amount > 0 && <span className="block text-xs mt-0.5" style={{ color: C.muted }}>{tx(lang, 'Hesaplanan komisyon', 'Calculated commission')}: {fmtMoney(req.amount, req.currency)}</span>}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={lbl}>{tx(lang, 'Ödeme tarihi', 'Paid on')}</label>
              <DateInput value={f.date} onValueChange={v => set('date', v)} className={input} style={st} />
            </div>
            <div>
              <label className={lbl}>{tx(lang, 'Hangi hesaptan', 'From account')}</label>
              <select value={f.account} onChange={e => set('account', e.target.value)} className={input} style={st}>
                <option value="">—</option>
                {lookups.accounts.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
              </select>
            </div>
            <div>
              <label className={lbl}>{tx(lang, 'Ödenen tutar', 'Amount paid')}</label>
              <input type="number" value={f.amount} onChange={e => set('amount', e.target.value)} className={input} style={st} autoFocus />
            </div>
            <div>
              <label className={lbl}>{tx(lang, 'Para birimi', 'Currency')}</label>
              <select value={f.currency} onChange={e => set('currency', e.target.value)} className={input} style={st}>
                {lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={lbl}>{tx(lang, 'Not', 'Note')}</label>
            <input value={f.note} onChange={e => set('note', e.target.value)} className={input} style={st} />
          </div>
          <p className="text-[11px]" style={{ color: C.muted }}>
            {tx(lang, 'Kaydedince ödeme Giderler\'e "Aracı Komisyonu" olarak yazılır ve aracının "Yapılan ödemeler" sekmesinde görünür.',
              'Saving adds it to Expenses as "Agent commission" and shows it on the agent\'s "Payments made" tab.')}
          </p>
        </div>
        <div className="flex gap-3 px-5 py-4" style={{ borderTop: `1px solid ${C.border}` }}>
          <button onClick={() => onDone(false)} className="flex-1 py-2 rounded-xl text-sm font-medium" style={{ background: C.bg, color: C.text, border: `1px solid ${C.border}` }}>{tx(lang, 'Vazgeç', 'Cancel')}</button>
          <button onClick={save} disabled={saving} className="flex-1 py-2 rounded-xl text-sm font-semibold text-white" style={{ background: C.green }}>
            {saving ? '…' : tx(lang, 'Ödendi olarak kaydet', 'Save as paid')}
          </button>
        </div>
      </div>
    </div>
  )
}
