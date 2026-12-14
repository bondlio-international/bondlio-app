'use client'

import { DateInput } from '@/components/DateInput'
import { C, tx, fmtDate } from '@/components/ui'
import { PERIODS, type PeriodKind, type Range } from '@/lib/period'

/** Dönem düğmeleri + "Özel" seçilince iki tarih kutusu + seçili aralığın yazısı. */
export function PeriodPicker({ kind, setKind, from, setFrom, to, setTo, range, lang }: {
  kind: PeriodKind; setKind: (k: PeriodKind) => void
  from: string; setFrom: (v: string) => void; to: string; setTo: (v: string) => void
  range: Range; lang: string
}) {
  const label = range.from || range.to ? `${range.from ? fmtDate(range.from) : '…'} – ${range.to ? fmtDate(range.to) : tx(lang, 'bugün', 'today')}` : ''
  return (
    <>
      <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-white" style={{ border: `1px solid ${C.border}` }}>
        {PERIODS.map(([k, trL, enL]) => (
          <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap"
            style={kind === k ? { background: C.brand, color: '#fff' } : { color: C.text }}>{tx(lang, trL, enL)}</button>
        ))}
      </div>
      {kind === 'custom' && (
        <div className="flex items-center gap-1.5 text-xs">
          <DateInput value={from} onValueChange={setFrom} aria-label={tx(lang, 'Başlangıç', 'From')}
            className="rounded-lg px-2 py-1.5 text-xs bg-white w-32" style={{ border: `1px solid ${C.border}` }} />
          <span style={{ color: C.muted }}>–</span>
          <DateInput value={to} onValueChange={setTo} aria-label={tx(lang, 'Bitiş', 'To')}
            className="rounded-lg px-2 py-1.5 text-xs bg-white w-32" style={{ border: `1px solid ${C.border}` }} />
        </div>
      )}
      {label && <span className="text-xs" style={{ color: C.muted }}>{label}</span>}
    </>
  )
}
