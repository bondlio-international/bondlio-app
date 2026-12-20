'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Check, Plus, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { fetchRates, type ExchangeRate } from '@/lib/rates'
import { askConfirm, notify } from '@/components/Dialogs'
import { C, tx, fmtDate } from '@/components/ui'

/** Admin → Kurlar (elle girilir, SMT'deki gibi). 1 [from] = rate [to]. */
export function ExchangeRates({ lang }: { lang: string }) {
  const supabase = createClient()
  const { lookups } = useLookups()
  const [rates, setRates] = useState<ExchangeRate[]>([])
  const [from, setFrom] = useState('USD')
  const [to, setTo] = useState('TRY')
  const [rate, setRate] = useState('')
  const [edits, setEdits] = useState<Record<number, string>>({})

  const load = useCallback(async () => setRates(await fetchRates()), [])
  useEffect(() => {
    let alive = true
    fetchRates().then(r => { if (alive) setRates(r) })
    return () => { alive = false }
  }, [])

  async function add() {
    const v = Number(rate.replace(',', '.'))
    if (!v || from === to) return notify(tx(lang, 'Geçerli bir kur ve iki farklı para birimi seçin.', 'Pick two currencies and a valid rate.'))
    const { error } = await supabase.from('exchange_rates')
      .upsert({ from_currency: from, to_currency: to, rate: v, updated_at: new Date().toISOString() }, { onConflict: 'from_currency,to_currency' })
    if (error) return notify(error.message)
    setRate(''); load()
  }
  async function save(r: ExchangeRate) {
    const v = Number((edits[r.id] ?? '').replace(',', '.'))
    if (!v) return
    const { error } = await supabase.from('exchange_rates').update({ rate: v, updated_at: new Date().toISOString() }).eq('id', r.id)
    if (error) return notify(error.message)
    setEdits(e => { const n = { ...e }; delete n[r.id]; return n }); load()
  }
  async function remove(r: ExchangeRate) {
    if (!await askConfirm(tx(lang, `${r.from_currency} → ${r.to_currency} kuru silinsin mi?`, 'Delete this rate?'))) return
    await supabase.from('exchange_rates').delete().eq('id', r.id); load()
  }

  const st = { background: C.bg, border: `1px solid ${C.border}`, color: C.text }
  const curSelect = (v: string, set: (s: string) => void) => (
    <select value={v} onChange={e => set(e.target.value)} className="px-2 py-1.5 rounded-lg text-sm outline-none" style={st}>
      {lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}
    </select>
  )

  return (
    <div className="bg-white rounded-2xl" style={{ border: `1px solid ${C.border}` }}>
      <div className="px-4 py-3 flex flex-wrap items-center gap-2" style={{ borderBottom: `1px solid ${C.border}`, background: C.bg }}>
        <div className="w-full mb-1">
          <p className="text-sm font-semibold" style={{ color: C.text }}>{tx(lang, 'Kurlar', 'Exchange rates')}</p>
          <p className="text-xs" style={{ color: C.muted }}>{tx(lang, 'Tahsilat ve dashboard toplamlarını tek para biriminde göstermek için. Ters yönü (TRY → USD) girmenize gerek yok.', 'Used to show totals in one currency. The reverse direction is calculated.')}</p>
        </div>
        <span className="text-sm" style={{ color: C.muted }}>1</span>
        {curSelect(from, setFrom)}
        <ArrowRight size={14} color={C.muted} />
        <input value={rate} onChange={e => setRate(e.target.value)} placeholder="32,50" className="w-24 px-2 py-1.5 rounded-lg text-sm outline-none" style={st}
          onKeyDown={e => e.key === 'Enter' && add()} />
        {curSelect(to, setTo)}
        <button onClick={add} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: C.brand }}>
          <Plus size={13} /> {tx(lang, 'Ekle / güncelle', 'Add / update')}
        </button>
      </div>
      {rates.length === 0 ? (
        <p className="p-4 text-xs" style={{ color: C.muted }}>{tx(lang, 'Henüz kur girilmedi.', 'No rates yet.')}</p>
      ) : (
        <div className="divide-y" style={{ borderColor: 'var(--line2)' }}>
          {rates.map(r => (
            <div key={r.id} className="flex items-center gap-3 px-4 py-2 text-sm" style={{ color: C.text }}>
              <span className="w-40">1 <b>{r.from_currency}</b> = </span>
              <input value={edits[r.id] ?? String(r.rate)} onChange={e => setEdits(x => ({ ...x, [r.id]: e.target.value }))}
                onKeyDown={e => e.key === 'Enter' && save(r)} className="w-28 px-2 py-1 rounded text-sm outline-none" style={st} />
              <b>{r.to_currency}</b>
              {edits[r.id] != null && <button onClick={() => save(r)}><Check size={15} color={C.green} /></button>}
              <span className="flex-1 text-xs" style={{ color: C.muted }}>{tx(lang, 'güncellendi', 'updated')} {fmtDate(r.updated_at)}</span>
              <button onClick={() => remove(r)} className="p-1 rounded hover:bg-red-50"><Trash2 size={14} color={C.red} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
