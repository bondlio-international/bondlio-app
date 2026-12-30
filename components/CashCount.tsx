'use client'

// Kasa sayımı: her banknottan kaç adet var → sayılan toplam, sistemdeki bakiye ve fark.
// Sayımlar tarihli geçmiş olarak saklanır (cash_counts + cash_count_lines).

import { useCallback, useEffect, useState } from 'react'
import { Coins, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { DateInput } from '@/components/DateInput'
import { askConfirm, notify } from '@/components/Dialogs'
import { C, tx, Card, fmtDate, fmtMoney } from '@/components/ui'

/** Tedavüldeki banknotlar, büyükten küçüğe. */
const NOTES: Record<string, number[]> = {
  TRY: [200, 100, 50, 20, 10, 5, 1],
  USD: [100, 50, 20, 10, 5, 2, 1],
  EUR: [500, 200, 100, 50, 20, 10, 5],
  GBP: [50, 20, 10, 5],
  AED: [1000, 500, 200, 100, 50, 20, 10, 5],
}
const CURRENCIES = ['TRY', 'USD', 'EUR', 'GBP', 'AED']
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(new Date())

type CountRow = {
  id: number; currency: string; counted_on: string; total: number; system_balance: number | null; notes: string | null
  cash_count_lines: { denomination: number; pieces: number }[]
}

export function CashCount({ account, accountLabel, systemBalance, lang, isAdmin }: {
  account: string; accountLabel: string
  /** para birimi → sistemdeki bakiye */
  systemBalance: (currency: string) => number
  lang: string; isAdmin: boolean
}) {
  const supabase = createClient()
  const [currency, setCurrency] = useState('TRY')
  const [pieces, setPieces] = useState<Record<number, string>>({})
  const [date, setDate] = useState(today())
  const [notes, setNotes] = useState('')
  const [history, setHistory] = useState<CountRow[]>([])
  const [open, setOpen] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.from('cash_counts')
      .select('id, currency, counted_on, total, system_balance, notes, cash_count_lines(denomination, pieces)')
      .eq('account', account).order('counted_on', { ascending: false }).order('id', { ascending: false }).limit(50)
    setHistory((data as CountRow[]) ?? [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  const notesList = NOTES[currency] ?? [100, 50, 20, 10, 5]
  const total = notesList.reduce((s, d) => s + d * (Number(pieces[d]) || 0), 0)
  const count = notesList.reduce((s, d) => s + (Number(pieces[d]) || 0), 0)
  const system = Math.round(systemBalance(currency) * 100) / 100
  const diff = total - system
  const lastOf = history.find(h => h.currency === currency)

  function pick(c: string) { setCurrency(c); setPieces({}) }
  function fromLast() {
    if (lastOf) setPieces(Object.fromEntries(lastOf.cash_count_lines.map(l => [Number(l.denomination), String(l.pieces)])))
  }

  async function save() {
    if (!total) return
    setSaving(true)
    const lines = notesList.map(d => ({ denomination: d, pieces: Number(pieces[d]) || 0 })).filter(l => l.pieces > 0)
    const { error } = await supabase.rpc('save_cash_count', {
      p_account: account, p_currency: currency, p_date: date, p_lines: lines, p_system: system, p_notes: notes,
    })
    setSaving(false)
    if (error) return notify(error.message)
    setPieces({}); setNotes('')
    await load()
    notify(tx(lang, `${accountLabel} ${currency} sayımı kaydedildi: ${fmtMoney(total, currency)}.`, `${accountLabel} ${currency} count saved: ${fmtMoney(total, currency)}.`))
  }

  async function remove(h: CountRow) {
    if (!await askConfirm(tx(lang, `${fmtDate(h.counted_on)} tarihli ${h.currency} sayımı silinsin mi?`, `Delete the ${h.currency} count of ${fmtDate(h.counted_on)}?`))) return
    const { error } = await supabase.from('cash_counts').delete().eq('id', h.id)
    if (error) return notify(error.message)
    load()
  }

  const ok = Math.abs(diff) < 0.005
  const inputSt = { border: `1px solid ${C.border}`, color: C.text }
  return (
    <Card title={tx(lang, 'Kasa sayımı', 'Cash count')} icon={<Coins size={15} color="#daa984" />} tint="rgba(255,251,235,0.13)">
      <div className="grid 2xl:grid-cols-2 2xl:divide-x 2xl:divide-[var(--line)]">
        {/* Sayım */}
        <div className="p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {CURRENCIES.map(c => (
              <button key={c} type="button" onClick={() => pick(c)} className="px-3 py-1.5 rounded-full text-xs font-semibold"
                style={currency === c ? { background: C.brand, color: '#fff' } : { background: C.bg, color: C.text }}>{c}</button>
            ))}
            {lastOf && (
              <button type="button" onClick={fromLast} className="ml-auto text-xs font-semibold hover:underline" style={{ color: C.brand }}>
                {tx(lang, 'Son sayımdan doldur', 'Fill from last count')}
              </button>
            )}
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs" style={{ background: 'rgba(250,247,242,0.13)', color: C.muted }}>
                <th className="text-left px-3 py-1.5 font-semibold">{tx(lang, 'Banknot', 'Note')}</th>
                <th className="text-right px-3 py-1.5 font-semibold">{tx(lang, 'Adet', 'Pieces')}</th>
                <th className="text-right px-3 py-1.5 font-semibold">{tx(lang, 'Toplam', 'Total')}</th>
              </tr>
            </thead>
            <tbody>
              {notesList.map(d => {
                const n = Number(pieces[d]) || 0
                return (
                  <tr key={d} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td className="px-3 py-1.5 font-semibold tabular-nums whitespace-nowrap" style={{ color: C.text }}>{fmtMoney(d, currency)}</td>
                    <td className="px-3 py-1.5 text-right">
                      <input inputMode="numeric" value={pieces[d] ?? ''} placeholder="0" aria-label={`${d} ${currency}`}
                        onChange={e => setPieces(p => ({ ...p, [d]: e.target.value.replace(/\D/g, '') }))}
                        className="w-20 px-2 py-1 rounded-lg text-right tabular-nums outline-none" style={inputSt} />
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap" style={{ color: n ? C.text : C.muted }}>{n ? fmtMoney(d * n, currency) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          <div className="rounded-xl px-4 py-3 text-sm space-y-1" style={{ background: C.bg }}>
            <p className="flex justify-between"><span>{tx(lang, 'Sayılan', 'Counted')} <span className="text-xs" style={{ color: C.muted }}>({count} {tx(lang, 'banknot', 'notes')})</span></span><b className="tabular-nums">{fmtMoney(total, currency)}</b></p>
            <p className="flex justify-between"><span>{tx(lang, 'Sistemdeki bakiye', 'System balance')}</span><b className="tabular-nums">{fmtMoney(system, currency)}</b></p>
            <p className="flex justify-between"><span>{tx(lang, 'Fark', 'Difference')}</span>
              <b className="tabular-nums" style={{ color: ok ? C.green : C.red }}>{ok ? tx(lang, 'tutuyor', 'matches') : `${diff > 0 ? '+' : ''}${fmtMoney(diff, currency)}`}</b></p>
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <DateInput value={date} onValueChange={setDate} className="px-2 py-1.5 rounded-lg text-sm w-36" style={inputSt} />
            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder={tx(lang, 'Notlar', 'Notes')}
              className="flex-1 min-w-32 px-2 py-1.5 rounded-lg text-sm outline-none" style={inputSt} />
            <button type="button" onClick={save} disabled={saving || total === 0}
              className="px-4 py-1.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50" style={{ background: C.brand }}>
              {saving ? '…' : tx(lang, 'Sayımı kaydet', 'Save count')}
            </button>
          </div>
          {!ok && total > 0 && (
            <p className="text-[11px]" style={{ color: C.muted }}>
              {tx(lang, 'Fark kalırsa eksik girilmiş gider / tahsilat var demektir; ya da "Transfer / mahsup" ile düzeltme girin.',
                'A difference means a missing expense or collection; or record a correction with "Transfer / settle".')}
            </p>
          )}
        </div>

        {/* Geçmiş */}
        <div className="p-4 border-t 2xl:border-t-0" style={{ borderColor: C.border }}>
          <p className="text-sm font-semibold mb-2" style={{ color: C.text }}>{tx(lang, 'Geçmiş sayımlar', 'Past counts')}</p>
          {history.length === 0 ? <p className="text-xs" style={{ color: C.muted }}>{tx(lang, 'Henüz sayım yok.', 'No counts yet.')}</p> : (
            <div className="divide-y divide-[var(--line)]">
              {history.map(h => {
                const d = Number(h.total) - Number(h.system_balance ?? 0)
                const match = Math.abs(d) < 0.005
                return (
                  <div key={h.id} className="py-2">
                    <div className="flex items-center gap-2 text-sm">
                      <button type="button" onClick={() => setOpen(open === h.id ? null : h.id)} className="flex-1 flex items-center gap-3 text-left">
                        <span className="text-xs w-20" style={{ color: C.muted }}>{fmtDate(h.counted_on)}</span>
                        <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold" style={{ background: C.bg, color: C.text }}>{h.currency}</span>
                        <b className="flex-1 tabular-nums" style={{ color: C.text }}>{fmtMoney(Number(h.total), h.currency)}</b>
                        <span className="text-xs tabular-nums" style={{ color: match ? C.green : C.red }}>
                          {match ? tx(lang, 'tutuyor', 'matches') : `${d > 0 ? '+' : ''}${fmtMoney(d, h.currency)}`}
                        </span>
                      </button>
                      {isAdmin && (
                        <button type="button" onClick={() => remove(h)} title={tx(lang, 'Sil', 'Delete')} className="p-1 rounded hover:bg-red-50">
                          <Trash2 size={12} color={C.red} />
                        </button>
                      )}
                    </div>
                    {open === h.id && (
                      <div className="mt-1 ml-[5.75rem] text-xs space-y-0.5" style={{ color: C.muted }}>
                        {[...h.cash_count_lines].sort((a, b) => b.denomination - a.denomination).map(l => (
                          <p key={l.denomination}>{fmtMoney(Number(l.denomination), h.currency)} × {l.pieces} = {fmtMoney(l.denomination * l.pieces, h.currency)}</p>
                        ))}
                        <p>{tx(lang, 'Sistemde', 'System')}: {fmtMoney(Number(h.system_balance ?? 0), h.currency)}</p>
                        {h.notes && <p className="italic">{h.notes}</p>}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}
