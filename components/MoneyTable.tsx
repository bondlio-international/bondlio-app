'use client'

// Para sayfalarının ortak parçaları: üstte tek satır özet, altında sade liste (satıra basınca kişinin kartı).

import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react'
import { useRates } from '@/lib/useRates'
import { useLookups } from '@/lib/useLookups'
import { cents } from '@/lib/money'
import { C, tx, fmtDate, fmtMoney } from '@/components/ui'

export type Parts = [string, number][]
/** Aynı para birimlerini toplar. */
export const sumParts = (rows: Parts): Parts => {
  const g = new Map<string, number>()
  for (const [c, v] of rows) if (v) g.set(c, cents((g.get(c) ?? 0) + v))
  return [...g.entries()].filter(([, v]) => Math.abs(v) > 0.004).sort((a, b) => a[0].localeCompare(b[0]))
}

const CUR_TONE: Record<string, string> = { USD: '#38BDF8', EUR: '#A78BFA', GBP: '#F472B6', AED: '#2DD4BF' }
const curTone = (c: string) => (CUR_TONE[c] ? `color-mix(in srgb, ${CUR_TONE[c]} 60%, var(--tx))` : 'var(--muted2)')

/** Toplamların para birimi + kur; select başlığa konur. */
export function useTotals(lang: string) {
  const { bulletin, tryRate, sumIn } = useRates()
  const { lookups } = useLookups()
  const [cur, setCur] = useState('TRY')
  const choices = ['TRY', ...lookups.currencies.map(c => c.code ?? '')].filter((c, i, all) => c && all.indexOf(c) === i && tryRate(c) != null)
  const select = (
    <label className="flex items-center gap-2 text-[11px]" style={{ color: C.muted }}>
      {bulletin ? tx(lang, `TCMB kuru · ${fmtDate(bulletin.date)}`, `CBRT rate · ${fmtDate(bulletin.date)}`) : tx(lang, 'Yedek kur', 'Backup rate')}
      <select value={cur} onChange={e => setCur(e.target.value)} aria-label={tx(lang, 'Toplamların para birimi', 'Currency of totals')}
        className="px-2 py-1.5 rounded-lg text-sm font-semibold outline-none" style={{ background: C.bg, border: `1px solid ${C.border}`, color: C.text }}>
        {choices.map(c => <option key={c} value={c}>{c}</option>)}
      </select>
    </label>
  )
  return { cur, select, total: (parts: Parts) => sumIn(parts, cur) }
}
export type Totals = ReturnType<typeof useTotals>

/** Tek çubukta özet: her hücrede seçilen para biriminde toplam, altında gerçek tutarlar. */
export function MoneyStrip({ items, totals }: { items: { label: string; parts: Parts; color: string; hint?: string }[]; totals: Totals }) {
  return (
    <div className="bg-white rounded-2xl px-4 py-3 flex flex-wrap gap-x-8 gap-y-3" style={{ border: `1px solid ${C.border}` }}>
      {items.map(x => {
        const { total, missing } = totals.total(x.parts)
        return (
          <div key={x.label} className="min-w-[125px] flex-1">
            <p className="text-xs" style={{ color: C.muted }}>{x.label}{x.hint && ` · ${x.hint}`}</p>
            <p className="text-base font-bold tabular-nums whitespace-nowrap" style={{ color: x.parts.length ? x.color : C.muted }}>{fmtMoney(Math.round(total), totals.cur)}</p>
            {!(x.parts.length === 1 && x.parts[0][0] === totals.cur) && x.parts.length > 0 && (
              <p className="text-[11px] tabular-nums">{x.parts.map(([c, v], i) => <span key={c} style={{ color: curTone(c) }}>{i > 0 && ' + '}{fmtMoney(v, c)}</span>)}{missing.length > 0 && <span style={{ color: C.amber }}> ({missing.join(', ')}: kur yok)</span>}</p>
            )}
          </div>
        )
      })}
    </div>
  )
}

export type Column<T> = {
  key: string; label: string; right?: boolean
  /** telefonda gizlenir */
  wide?: boolean
  sort?: (x: T) => string | number | null | undefined
  cell: (x: T) => ReactNode
}

export function MoneyTable<T>({ title, count, columns, rows, rowKey, onRow, empty }: {
  title?: string; count?: number | string; columns: Column<T>[]; rows: T[]; rowKey: (x: T) => string | number; onRow?: (x: T) => void; empty: string
}) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  const get = sort && columns.find(c => c.key === sort.key)?.sort
  const list = !get ? rows : [...rows].sort((a, b) => {
    const x = get(a), y = get(b), ex = x == null || x === '', ey = y == null || y === ''
    if (ex || ey) return Number(ex) - Number(ey)   // boşlar hep en altta
    return sort.dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'tr'))
  })
  return (
    <section>
      {title && <h3 className="px-1 pt-2 text-sm font-bold" style={{ color: C.text }}>{title} <span className="font-normal" style={{ color: C.muted }}>({count ?? rows.length})</span></h3>}
      {rows.length === 0 ? <p className="mt-1.5 bg-white rounded-2xl p-5 text-center text-sm" style={{ color: C.muted, border: `1px solid ${C.border}` }}>{empty}</p> : (
        <table className="row-cards w-full text-sm">
          <thead><tr>
            {columns.map(c => {
              const on = sort?.key === c.key ? sort : null
              const Icon = !on ? ChevronsUpDown : on.dir === 1 ? ChevronUp : ChevronDown
              return (
                <th key={c.key} aria-sort={on ? (on.dir === 1 ? 'ascending' : 'descending') : undefined} className={`px-2.5 py-2.5 text-xs font-semibold ${c.right ? 'text-right' : 'text-left'} ${c.wide ? 'hidden md:table-cell' : ''}`} style={{ color: 'hsl(12, 54%, 44%)' }}>
                  {c.sort ? <button type="button" onClick={() => setSort({ key: c.key, dir: on ? (-on.dir as 1 | -1) : c.right ? -1 : 1 })} className="inline-flex items-center gap-1">{c.label} <Icon size={12} /></button> : c.label}
                </th>
              )
            })}
          </tr></thead>
          <tbody>
            {list.map(x => (
              <tr key={rowKey(x)} onClick={onRow ? () => onRow(x) : undefined} className={onRow ? 'cursor-pointer' : ''}>
                {columns.map(c => <td key={c.key} className={`px-2.5 ${c.right ? 'text-right tabular-nums' : ''} ${c.wide ? 'hidden md:table-cell' : ''}`}>{c.cell(x)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
