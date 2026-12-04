'use client'

// Dashboard para özeti (SMT'deki tasarım): her para birimi için bir kart + tüm para birimlerinin tek para biriminde karşılığı.
// Kazanılan = yerleşmelerdeki Bondlio ücreti · Tahsil edilen = ödenen taksitler (ücret para biriminde)
// Tahsil edilecek = kalan · Gecikmiş = vadesi geçmiş ödenmemiş taksitler · Giderler · Net = tahsil − gider

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { fetchRates, convertTotals, type ExchangeRate } from '@/lib/rates'
import { C, tx, Tip, daysUntil, fmtDate } from '@/components/ui'

type Totals = { earned: number; collected: number; toCollect: number; overdue: number; expenses: number; net: number }
const KEYS: (keyof Totals)[] = ['earned', 'collected', 'toCollect', 'overdue', 'expenses', 'net']
export type Period = 'month' | 'lastMonth' | 'year' | 'all'

type Raw = {
  matches: { id: number; bondlio_fee: number; fee_currency: string | null; start_date: string | null }[]
  inst: { match_id: number; amount: number; currency: string; fee_equiv: number | null; paid: boolean; due_date: string | null; paid_date: string | null }[]
  exp: { amount: number | null; currency: string | null; expense_date: string | null }[]
}

/** [from, to] (YYYY-MM-DD) of a period; null = all time. */
function rangeOf(period: Period): [string, string] | null {
  const now = new Date()
  const y = now.getFullYear(), m = now.getMonth()
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (period === 'month') return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))]
  if (period === 'lastMonth') return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))]
  if (period === 'year') return [iso(new Date(y, 0, 1)), iso(new Date(y, 11, 31))]
  return null
}

/**
 * Dönem kuralları:
 *  Kazanılan     = dönemde başlayan yerleşmelerin ücreti
 *  Tahsil edilen = dönemde ödenen taksitler (ödeme tarihine göre)
 *  Tahsil edilecek = Tümü: toplam kalan · Dönem: vadesi dönemde olup ödenmemiş taksitler
 *  Gecikmiş      = her zaman bugün itibarıyla
 *  Giderler      = dönemdeki giderler · Net = tahsil − gider
 */
function compute(raw: Raw, period: Period): [string, Totals][] {
  const r = rangeOf(period)
  const inR = (d: string | null | undefined) => !r || (!!d && d.slice(0, 10) >= r[0] && d.slice(0, 10) <= r[1])
  const map = new Map<string, Totals>()
  const installmentsByMatch = new Map<number, Raw['inst']>()
  for (const installment of raw.inst) {
    const group = installmentsByMatch.get(installment.match_id) ?? []
    group.push(installment)
    installmentsByMatch.set(installment.match_id, group)
  }
  const get = (c: string) => { if (!map.has(c)) map.set(c, { earned: 0, collected: 0, toCollect: 0, overdue: 0, expenses: 0, net: 0 }); return map.get(c)! }
  for (const p of raw.matches) {
    const cur = p.fee_currency || 'USD'
    const g = get(cur)
    const mi = installmentsByMatch.get(p.id) ?? []
    const eq = (i: Raw['inst'][number]) => Number(i.fee_equiv ?? (i.currency === cur ? i.amount : 0))
    const paidAll = mi.filter(i => i.paid).reduce((s, i) => s + eq(i), 0)
    if (inR(p.start_date)) g.earned += Number(p.bondlio_fee)
    g.collected += mi.filter(i => i.paid && inR(i.paid_date ?? i.due_date)).reduce((s, i) => s + eq(i), 0)
    g.toCollect += r ? mi.filter(i => !i.paid && inR(i.due_date)).reduce((s, i) => s + eq(i), 0) : Math.max(0, Number(p.bondlio_fee) - paidAll)
    g.overdue += mi.filter(i => !i.paid && (daysUntil(i.due_date) ?? 0) < 0).reduce((s, i) => s + eq(i), 0)
  }
  for (const e of raw.exp) if (inR(e.expense_date)) get(e.currency || 'TRY').expenses += Number(e.amount) || 0
  for (const g of map.values()) g.net = g.collected - g.expenses
  return [...map.entries()]
    .filter(([, t]) => KEYS.some(k => Math.abs(t[k]) > 0.004))
    .sort((a, b) => b[1].earned - a[1].earned || b[1].collected - a[1].collected || a[0].localeCompare(b[0]))
}

const PERIOD_KEY = 'bondlio_finance_period'

export function FinanceCards({ lang }: { lang: string }) {
  const { lookups } = useLookups()
  const [raw, setRaw] = useState<Raw | null>(null)
  const [failed, setFailed] = useState(false)
  const [rates, setRates] = useState<ExchangeRate[]>([])
  const [target, setTarget] = useState('TRY')
  const [period, setPeriodState] = useState<Period>(() =>
    (typeof localStorage !== 'undefined' && (localStorage.getItem(PERIOD_KEY) as Period)) || 'month')
  const setPeriod = (p: Period) => { setPeriodState(p); localStorage.setItem(PERIOD_KEY, p) }

  useEffect(() => {
    let alive = true
    const sb = createClient()
    Promise.all([
      sb.from('matches').select('id, bondlio_fee, fee_currency, start_date').not('bondlio_fee', 'is', null),
      sb.from('installments').select('match_id, amount, currency, fee_equiv, paid, due_date, paid_date'),
      sb.from('expenses').select('amount, currency, expense_date'),
      fetchRates(),
    ]).then(([matches, installments, expenses, r]) => {
      if (!alive) return
      if (matches.error || installments.error || expenses.error) {
        setFailed(true)
        return
      }
      setRaw({ matches: (matches.data ?? []) as Raw['matches'], inst: (installments.data ?? []) as Raw['inst'], exp: (expenses.data ?? []) as Raw['exp'] })
      setRates(r)
    })
    return () => { alive = false }
  }, [])

  const byCur = useMemo(() => (raw ? compute(raw, period) : null), [raw, period])
  const outstanding = useMemo(() => raw ? compute(raw, 'all').filter(([, totals]) => totals.toCollect > 0.004 || totals.overdue > 0.004) : [], [raw])

  const symbol = (code: string) => lookups.currencies.find(c => c.code === code)?.symbol || ''
  const fmt = (v: number, code: string) => {
    const s = symbol(code)
    const n = Math.abs(v).toLocaleString(lang === 'en' ? 'en-GB' : 'tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    return `${v < 0 ? '−' : ''}${s || ''}${n}${s ? '' : ` ${code}`}`
  }

  const label: Record<keyof Totals, string> = {
    earned: period === 'all' ? tx(lang, 'Kazanılan (ücretler)', 'Earned (fees)') : tx(lang, 'Kazanılan (dönemde başlayan)', 'Earned (started in period)'),
    collected: tx(lang, 'Tahsil edilen', 'Collected'),
    toCollect: period === 'all' ? tx(lang, 'Tahsil edilecek', 'To be collected') : tx(lang, 'Dönemde vadeli (ödenmemiş)', 'Due in period (unpaid)'),
    overdue: tx(lang, 'Gecikmiş (bugün itibarıyla)', 'Overdue (as of today)'),
    expenses: tx(lang, 'Ödenen giderler', 'Expenses paid'),
    net: tx(lang, 'Net (tahsil − gider)', 'Net (collected − expenses)'),
  }
  const color = (k: keyof Totals, v: number) => ({
    earned: C.text,
    collected: '#15803D',
    toCollect: v > 0.004 ? '#C2410C' : C.muted,
    overdue: v > 0.004 ? C.red : C.muted,
    expenses: '#B91C1C',
    net: v < 0 ? '#B91C1C' : '#0F766E',
  }[k])

  const equiv = useMemo(() => {
    if (!byCur) return null
    const out = {} as Totals
    const missing = new Set<string>()
    for (const k of KEYS) {
      const r = convertTotals(byCur.map(([c, t]) => [c, t[k]] as [string, number]), target, rates)
      out[k] = r.total
      r.missing.forEach(x => missing.add(x))
    }
    return { totals: out, missing: [...missing] }
  }, [byCur, target, rates])

  if (!byCur) return <div className="bg-white rounded-2xl p-6 text-sm text-center" style={{ border: `1px solid ${C.border}`, color: C.muted }}>
    {failed ? tx(lang, 'Tahsilat verileri yüklenemedi.', 'Could not load collection data.') : tx(lang, 'Tahsilatlar yükleniyor…', 'Loading collections…')}
  </div>

  const r = rangeOf(period)
  const periods: { key: Period; label: string }[] = [
    { key: 'month', label: tx(lang, 'Bu ay', 'This month') },
    { key: 'lastMonth', label: tx(lang, 'Geçen ay', 'Last month') },
    { key: 'year', label: tx(lang, 'Bu yıl', 'This year') },
    { key: 'all', label: tx(lang, 'Tümü', 'All time') },
  ]
  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-[#ede9e3] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border-b border-[#ede9e3] bg-[#e4f5e9] px-4 py-3">
          <h2 className="text-sm font-semibold text-gray-800">{tx(lang, 'Kalan Tahsilatlar', 'Outstanding Collections')}</h2>
          <Link href="/dashboard/collections" className="text-xs font-semibold text-green-800 hover:underline">{tx(lang, 'Tahsilatlara git →', 'View collections →')}</Link>
        </div>
        {!outstanding.length ? <p className="px-4 py-3 text-sm text-gray-600">{tx(lang, 'Bekleyen tahsilat yok.', 'No outstanding collections.')}</p> : (
          <div className="grid gap-2 px-4 py-3 sm:grid-cols-2 xl:grid-cols-4">
            {outstanding.map(([code, totals]) => (
              <div key={code} className="rounded-xl bg-[#F7F6FB] px-3 py-2">
                <p className="text-xs font-semibold text-gray-600">{code}</p>
                <p className="text-lg font-bold tabular-nums text-gray-800">{fmt(totals.toCollect, code)}</p>
                <p className={`text-xs tabular-nums ${totals.overdue > 0.004 ? 'text-red-700' : 'text-gray-500'}`}>
                  {tx(lang, 'Gecikmiş', 'Overdue')} · {fmt(totals.overdue, code)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
      <details className="rounded-2xl border border-[#ede9e3] bg-white p-3">
        <summary className="cursor-pointer px-1 text-sm font-semibold text-gray-800">{tx(lang, 'Dönemsel Para Özeti', 'Financial Summary by Period')}</summary>
        <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-xl p-1 bg-white" style={{ border: `1px solid ${C.border}` }}>
          {periods.map(p => (
            <button key={p.key} onClick={() => setPeriod(p.key)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
              style={period === p.key ? { background: C.brand, color: '#fff' } : { color: '#6B7280' }}>
              {p.label}
            </button>
          ))}
        </div>
        {r && <span className="text-xs" style={{ color: C.muted }}>{fmtDate(r[0])} – {fmtDate(r[1])}</span>}
      </div>
      {!byCur.length && (
        <div className="bg-white rounded-2xl p-6 text-sm text-center" style={{ border: `1px solid ${C.border}`, color: C.muted }}>
          {tx(lang, 'Bu dönemde para hareketi yok.', 'No money movement in this period.')}
        </div>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {byCur.map(([code, t]) => (
          <div key={code} className="bg-white rounded-2xl px-5 py-4" style={{ border: `1px solid ${C.border}` }}>
            <p className="text-sm font-semibold mb-3" style={{ color: '#4B5563' }}>{symbol(code)} {code}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3">
              {KEYS.map(k => (
                <div key={k}>
                  <p className="text-xs" style={{ color: '#6B7280' }}>{label[k]}</p>
                  <p className="text-lg font-semibold" style={{ color: color(k, t[k]) }}>{fmt(t[k], code)}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {equiv && (
        <div className="bg-white rounded-2xl px-5 py-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm" style={{ border: `1px solid ${C.border}` }}>
          <span className="inline-flex items-center gap-2" style={{ color: '#6B7280' }}>
            {tx(lang, 'Tüm para birimleri ≈', 'All currencies ≈ in')}
            <select value={target} onChange={e => setTarget(e.target.value)} className="px-2 py-1.5 rounded-lg text-sm outline-none"
              style={{ border: `1px solid ${C.border}`, color: C.text, background: '#fff' }}>
              {lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.symbol ? `${c.symbol} ` : ''}{c.code}</option>)}
            </select>
          </span>
          {(['earned', 'collected', 'toCollect', 'expenses', 'net'] as const).map(k => (
            <span key={k} className={k === 'toCollect' ? 'font-semibold' : ''}>
              <span style={{ color: color(k, equiv.totals[k]) }}>{label[k]}:</span>{' '}
              <span style={{ color: C.text, fontWeight: 600 }}>{fmt(equiv.totals[k], target)}</span>
            </span>
          ))}
          {equiv.missing.length > 0 && (
            <Tip label={tx(lang, 'Admin → Kurlar bölümünden ekleyin', 'Add in Admin → Exchange rates')}>
              <span className="inline-flex items-center gap-1 text-xs" style={{ color: C.amber }}>
                <AlertTriangle size={13} /> {tx(lang, 'Kur eksik', 'Missing rate')}: {equiv.missing.join(', ')} → {target}
              </span>
            </Tip>
          )}
        </div>
      )}
        </div>
      </details>
    </div>
  )
}
