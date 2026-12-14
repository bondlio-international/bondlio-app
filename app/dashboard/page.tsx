'use client'

// Genel Bakış: dönem + para birimi seçilir; para kartları seçilen para birimine çevrilir (TCMB kuru, yoksa Admin → Kurlar).
// Para kısmı sadece admin + personel. Talep / aday / uyruk sayıları herkes için.

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  AlertTriangle, Bell, ClipboardList, Flag, HandCoins, Hourglass, Link2, Receipt, TrendingUp, UserPlus, Users, Wallet, Briefcase, ArrowRight, Scale, Building2, Handshake, Percent, Timer, Activity,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { useLookups } from '@/lib/useLookups'
import { showName } from '@/lib/i18n'
import { fetchRates, findRate, type ExchangeRate } from '@/lib/rates'
import { DateInput } from '@/components/DateInput'
import { DashboardOrders, type DashboardOrder, type Filter as OrderFilter } from '@/components/DashboardOrders'
import { C, Card, Empty, TINT, daysUntil, fmtDate, isOpenRequest, tx } from '@/components/ui'

// ── Dönem ────────────────────────────────────────────────────────────────
type Kind = 'all' | '1y' | '6m' | '3m' | 'month' | 'custom'
const todayIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(new Date())
function monthStart(monthsBack: number) {
  const [y, m] = todayIso().split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 - monthsBack, 1))
  return d.toISOString().slice(0, 10)
}
function rangeOf(kind: Kind, from: string, to: string): { from: string | null; to: string | null } {
  if (kind === '1y') return { from: monthStart(11), to: null }
  if (kind === '6m') return { from: monthStart(5), to: null }
  if (kind === '3m') return { from: monthStart(2), to: null }
  if (kind === 'month') return { from: monthStart(0), to: null }
  if (kind === 'custom') return { from: from || null, to: to || null }
  return { from: null, to: null }
}

// ── Veri ─────────────────────────────────────────────────────────────────
type Named = { full_name: string | null } | null
type Match = {
  id: number; employer_id: number | null; request_id: number | null; start_date: string | null; is_active: boolean | null; replacement_requested: boolean | null
  bondlio_fee: number | null; fee_currency: string | null; employers: Named; candidates: Named
}
type Inst = { match_id: number; account: string | null; amount: number; currency: string; fee_equiv: number | null; paid: boolean; due_date: string | null; paid_date: string | null }
type Expense = { amount: number | null; currency: string | null; account: string | null; expense_date: string | null }
type Transfer = { from_account: string | null; to_account: string | null; amount: number; currency: string }
type RC = { status: string; created_at: string | null; updated_at: string | null }
type Cand = { nationality: string | null; origin_country: string | null; availability: string | null; blacklist: boolean | null; created_at: string | null; apply_date: string | null }
type Alert = { id: number; employer_id: number | null; employers: Named; stage: string | null; is_active: boolean | null; alert_date: string; alert_time: string | null }
type Base = { orders: DashboardOrder[]; matches: Match[]; rcs: RC[]; cands: Cand[]; alerts: Alert[]; employerCount: number; agentCount: number; activeAgents: number }
type Money = { inst: Inst[]; exp: Expense[]; trs: Transfer[] }
type Bulletin = { date: string; rates: { currency: string; rate: number }[] }

async function fetchOrders(supabase: ReturnType<typeof createClient>) {
  const orders: DashboardOrder[] = []
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.from('requests')
      .select('id, employer_id, employers(full_name), service, stage, desired_start, created_at, is_active, request_candidates(status)')
      .order('id').range(offset, offset + 499)
      .overrideTypes<DashboardOrder[], { merge: false }>()
    if (error) throw error
    orders.push(...data)
    if (data.length < 500) return orders
  }
}

// Aday durumları (talepteki) — gruplar: bekleyen / olumlu / olumsuz
const RC_STATUS: { key: string; tr: string; en: string; color: string; group: 'wait' | 'good' | 'bad' }[] = [
  { key: 'Önerildi', tr: 'Önerildi', en: 'Suggested', color: '#94A3B8', group: 'wait' },
  { key: 'Sunuldu', tr: 'Sunuldu', en: 'Presented', color: '#0EA5E9', group: 'wait' },
  { key: 'Görüşme', tr: 'Görüşme', en: 'Interview', color: '#F59E0B', group: 'wait' },
  { key: 'Seçildi', tr: 'Seçildi', en: 'Selected', color: '#8B5CF6', group: 'good' },
  { key: 'Yerleşti', tr: 'Yerleşti', en: 'Placed', color: '#16A34A', group: 'good' },
  { key: 'Reddedildi', tr: 'Reddedildi', en: 'Rejected', color: '#EF4444', group: 'bad' },
  { key: 'Vazgeçti', tr: 'Vazgeçti', en: 'Withdrew', color: '#F97316', group: 'bad' },
  { key: 'Müsait Değil', tr: 'Müsait değil', en: 'Unavailable', color: '#6B7280', group: 'bad' },
]
const POOL: { key: string; tr: string; en: string; color: string }[] = [
  { key: 'Havuzda', tr: 'Havuzda (müsait)', en: 'In pool (available)', color: '#16A34A' },
  { key: 'Görüşme', tr: 'Görüşmede', en: 'Interviewing', color: '#F59E0B' },
  { key: 'Eşleşti', tr: 'Eşleşti', en: 'Matched', color: '#8B5CF6' },
  { key: 'Yerleşti', tr: 'Yerleşti', en: 'Placed', color: '#0E7490' },
  { key: 'Müsait Değil', tr: 'Müsait değil', en: 'Unavailable', color: '#6B7280' },
  { key: 'Elendi', tr: 'Elendi', en: 'Eliminated', color: '#EF4444' },
  { key: '', tr: 'Durumu girilmemiş', en: 'No status', color: '#CBD5E1' },
]

export default function DashboardPage() {
  const { canSeeMoney, lang, userRole } = useLang()
  const { lookups } = useLookups()
  const [base, setBase] = useState<Base | null>(null)
  const [failed, setFailed] = useState(false)
  const [money, setMoney] = useState<Money | null>(null)
  const [dbRates, setDbRates] = useState<ExchangeRate[]>([])
  const [bulletin, setBulletin] = useState<Bulletin | null>(null)
  const [kind, setKind] = useState<Kind>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [target, setTarget] = useState('TRY')
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('unsent')

  useEffect(() => {
    let alive = true
    const sb = createClient()
    const today = todayIso()
    const until = new Date(today + 'T00:00:00Z'); until.setUTCDate(until.getUTCDate() + 2)
    Promise.all([
      fetchOrders(sb),
      sb.from('matches').select('id, employer_id, request_id, start_date, is_active, replacement_requested, bondlio_fee, fee_currency, employers(full_name), candidates(full_name)')
        .overrideTypes<Match[], { merge: false }>(),
      sb.from('request_candidates').select('status, created_at, updated_at'),
      sb.from('candidates').select('nationality, origin_country, availability, blacklist, created_at, apply_date'),
      sb.from('requests').select('id, employer_id, employers(full_name), stage, is_active, alert_date, alert_time')
        .gte('alert_date', today).lte('alert_date', until.toISOString().slice(0, 10))
        .order('alert_date').order('alert_time').overrideTypes<Alert[], { merge: false }>(),
      sb.from('employers').select('id', { count: 'exact', head: true }),
      sb.from('agents').select('active'),
    ]).then(([orders, m, rc, c, a, emp, ag]) => {
      if (!alive) return
      if (m.error || rc.error || c.error || a.error) { setFailed(true); return }
      setBase({ orders, matches: m.data, rcs: (rc.data ?? []) as RC[], cands: (c.data ?? []) as Cand[], alerts: a.data.filter(isOpenRequest),
        employerCount: emp.count ?? 0, agentCount: ag.data?.length ?? 0, activeAgents: ag.data?.filter(x => x.active !== false).length ?? 0 })
    }).catch(() => { if (alive) setFailed(true) })
    fetch('/api/tcmb').then(r => (r.ok ? r.json() : null)).then(b => { if (alive) setBulletin(b) }).catch(() => {})
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!canSeeMoney) return
    let alive = true
    const sb = createClient()
    Promise.all([
      sb.from('installments').select('match_id, account, amount, currency, fee_equiv, paid, due_date, paid_date'),
      sb.from('expenses').select('amount, currency, account, expense_date'),
      sb.from('account_transfers').select('from_account, to_account, amount, currency'),
      fetchRates(),
    ]).then(([i, e, t, r]) => {
      if (!alive) return
      setMoney({ inst: (i.data ?? []) as Inst[], exp: (e.data ?? []) as Expense[], trs: (t.data ?? []) as Transfer[] })
      setDbRates(r)
    })
    return () => { alive = false }
  }, [canSeeMoney])

  const range = rangeOf(kind, from, to)
  const inR = (d: string | null | undefined) => {
    if (!range.from && !range.to) return true
    if (!d) return false
    const day = d.slice(0, 10)
    return (!range.from || day >= range.from) && (!range.to || day <= range.to)
  }

  // ── Kur: 1 birim = kaç TRY (önce TCMB, yoksa Admin → Kurlar) ──
  const tryRate = (cur: string): number | null => {
    if (cur === 'TRY') return 1
    const t = bulletin?.rates.find(r => r.currency === cur)?.rate
    return t ?? findRate(dbRates, cur, 'TRY')
  }
  const missing = new Set<string>()
  const conv = (amount: number, cur: string | null | undefined) => {
    const c = cur || 'TRY'
    if (!amount) return 0
    const a = tryRate(c), b = tryRate(target)
    if (a == null || b == null) { missing.add(c === target || a != null ? target : c); return 0 }
    return amount * a / b
  }
  const symbol = (code: string) => lookups.currencies.find(c => c.code === code)?.symbol || ''
  const locale = lang === 'en' ? 'en-GB' : 'tr-TR'
  const fmt = (v: number, code = target) => {
    const s = symbol(code)
    const n = Math.round(Math.abs(v)).toLocaleString(locale)
    return `${v < 0 ? '−' : ''}${s}${n}${s ? '' : ` ${code}`}`
  }
  const currencyChoices = ['TRY', ...new Set([...lookups.currencies.map(c => c.code ?? ''), ...(bulletin?.rates.map(r => r.currency) ?? [])])]
    .filter((c, i, all) => c && all.indexOf(c) === i && tryRate(c) != null)

  // ── Para ──
  const fin = useMemo(() => {
    if (!base || !money) return null
    const byMatch = new Map<number, Inst[]>()
    for (const i of money.inst) byMatch.set(i.match_id, [...(byMatch.get(i.match_id) ?? []), i])
    const feeCur = (m: Match) => m.fee_currency || 'USD'
    const eq = (i: Inst, cur: string) => Number(i.fee_equiv ?? (i.currency === cur ? i.amount : 0))
    const receivables = base.matches.filter(m => Number(m.bondlio_fee) > 0).map(m => {
      const cur = feeCur(m)
      const mi = byMatch.get(m.id) ?? []
      const paid = mi.filter(i => i.paid).reduce((s, i) => s + eq(i, cur), 0)
      const unpaid = mi.filter(i => !i.paid).sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
      const late = unpaid.filter(i => (daysUntil(i.due_date) ?? 0) < 0).reduce((s, i) => s + eq(i, cur), 0)
      return { m, cur, remaining: Number(m.bondlio_fee) - paid, late, nextDue: unpaid[0]?.due_date ?? null }
    }).filter(r => r.remaining > 0.004)
      .sort((a, b) => Number(b.late > 0) - Number(a.late > 0) || (a.nextDue ?? '9999').localeCompare(b.nextDue ?? '9999') || b.remaining - a.remaining)
    return { receivables, byMatch, feeCur, eq }
  }, [base, money])

  let earned = 0, earnedN = 0, collected = 0, collectedN = 0, spent = 0, spentN = 0, toCollect = 0, late = 0
  if (base && money && fin) {
    for (const m of base.matches) {
      if (Number(m.bondlio_fee) > 0 && inR(m.start_date)) { earned += conv(Number(m.bondlio_fee), fin.feeCur(m)); earnedN++ }
      for (const i of fin.byMatch.get(m.id) ?? []) {
        if (i.paid && inR(i.paid_date ?? i.due_date)) { collected += conv(fin.eq(i, fin.feeCur(m)), fin.feeCur(m)); collectedN++ }
      }
    }
    for (const e of money.exp) if (inR(e.expense_date)) { spent += conv(Number(e.amount) || 0, e.currency); spentN++ }
    for (const r of fin.receivables) { toCollect += conv(r.remaining, r.cur); late += conv(r.late, r.cur) }
  }
  // Borç: kişisel hesaplardan eksiye düşenler (Kasa & Hesaplar ile aynı hesap, tüm zamanlar)
  let debt = 0
  const debtors: string[] = []
  if (money) {
    const bal = new Map<string, number>()
    const add = (acc: string | null, cur: string | null, v: number) => {
      if (!acc) return
      const key = acc + '|' + (cur || 'TRY')
      bal.set(key, (bal.get(key) ?? 0) + v)
    }
    for (const i of money.inst) if (i.paid) add(i.account, i.currency, Number(i.amount))
    for (const e of money.exp) add(e.account, e.currency, -(Number(e.amount) || 0))
    for (const t of money.trs) { add(t.from_account, t.currency, -Number(t.amount)); add(t.to_account, t.currency, Number(t.amount)) }
    const personal = new Set(lookups.accounts.filter(a => a.code === 'personal').map(a => a.name))
    for (const [key, v] of bal) {
      const [acc, cur] = key.split('|')
      if (personal.has(acc) && v < -0.004) { debt += conv(-v, cur); if (!debtors.includes(acc)) debtors.push(acc) }
    }
  }

  // ── Talepler & adaylar ──
  const openOrders = base?.orders.filter(isOpenRequest) ?? []
  const newOrders = base?.orders.filter(o => inR(o.created_at)).length ?? 0
  const placements = base?.matches.filter(m => inR(m.start_date)).length ?? 0
  const newCands = base?.cands.filter(c => inR(c.apply_date ?? c.created_at)) ?? []
  const waiting = base?.rcs.filter(r => ['Önerildi', 'Sunuldu', 'Görüşme'].includes(r.status)).length ?? 0
  const unsent = openOrders.filter(o => !o.request_candidates.some(c => c.status !== 'Önerildi')).length
  const replacements = base?.matches.filter(m => m.replacement_requested) ?? []
  const activePlacements = base?.matches.filter(m => m.is_active).length ?? 0
  const endedPlacements = base?.matches.filter(m => m.is_active === false).length ?? 0
  // Yerleşme oranı: kapanan taleplerden kazanılan (dönemde açılan talepler)
  const periodOrders = base?.orders.filter(o => inR(o.created_at)) ?? []
  const won = periodOrders.filter(o => o.stage === 'Yerleşti').length
  const lost = periodOrders.filter(o => ['Anlaşamadılar', 'Vazgeçti'].includes(o.stage ?? '')).length
  const winRate = won + lost ? Math.round((won / (won + lost)) * 100) : null
  // Ortalama yerleştirme süresi: talebin açılışından yerleşmenin başlangıcına (dönemde başlayan yerleşmeler)
  const orderCreated = new Map((base?.orders ?? []).map(o => [o.id, o.created_at]))
  const fillDays = (base?.matches ?? []).flatMap(m => {
    const c = m.request_id != null ? orderCreated.get(m.request_id) : null
    if (!c || !m.start_date || !inR(m.start_date)) return []
    const d = (new Date(m.start_date).getTime() - new Date(c.slice(0, 10)).getTime()) / 86400000
    return d >= 0 ? [d] : []
  })
  const avgFill = fillDays.length ? Math.round(fillDays.reduce((a, b) => a + b, 0) / fillDays.length) : null
  const activeEmployers = new Set([...openOrders.map(o => o.employer_id), ...(base?.matches.filter(m => m.is_active).map(m => m.employer_id) ?? [])]
    .filter(x => x != null)).size
  const rcInRange = base?.rcs.filter(r => inR(r.updated_at ?? r.created_at)) ?? []
  const rcCount = (k: string) => rcInRange.filter(r => r.status === k).length
  const groupCount = (g: 'wait' | 'good' | 'bad') => RC_STATUS.filter(s => s.group === g).reduce((s, x) => s + rcCount(x.key), 0)
  const pool = base?.cands.filter(c => !c.blacklist) ?? []
  const poolCount = (k: string) => pool.filter(c => (c.availability ?? '') === k).length
  const blacklisted = base?.cands.filter(c => c.blacklist).length ?? 0

  const tally = (values: (string | null | undefined)[]) => {
    const map = new Map<string, number>()
    for (const v of values) { const k = v?.trim() || '—'; map.set(k, (map.get(k) ?? 0) + 1) }
    return [...map.entries()].sort((a, b) => (a[0] === '—' ? 1 : 0) - (b[0] === '—' ? 1 : 0) || b[1] - a[1])
  }
  const nations = tally(newCands.map(c => c.origin_country))
  const services = tally(base?.orders.filter(o => inR(o.created_at)).map(o => o.service) ?? [])

  const periods: [Kind, string, string][] = [
    ['all', 'Tüm zamanlar', 'All time'], ['1y', 'Son 1 yıl', 'Last year'], ['6m', 'Son 6 ay', 'Last 6 months'],
    ['3m', 'Son 3 ay', 'Last 3 months'], ['month', 'Bu ay', 'This month'], ['custom', 'Özel', 'Custom'],
  ]
  const rangeLabel = range.from || range.to ? `${range.from ? fmtDate(range.from) : '…'} – ${range.to ? fmtDate(range.to) : tx(lang, 'bugün', 'today')}` : ''
  const loading = !base && !failed
  const orderKpis = (
    <>
      <Kpi icon={ClipboardList} color="#0E7490" label={tx(lang, 'Yeni talep', 'New orders')} value={newOrders} sub={tx(lang, 'bu dönemde', 'in this period')} />
      <Kpi icon={Link2} color="#047857" label={tx(lang, 'Yerleşme', 'Placements')} value={placements} sub={tx(lang, 'bu dönemde başlayan', 'started in period')} />
      <Kpi icon={UserPlus} color="#2563EB" label={tx(lang, 'Yeni aday', 'New applicants')} value={newCands.length} sub={tx(lang, 'bu dönemde', 'in this period')} />
      <Kpi icon={Briefcase} color="#0E7490" label={tx(lang, 'Açık talep', 'Open orders')} value={openOrders.length}
        sub={unsent ? tx(lang, `${unsent} talebe aday sunulmadı`, `${unsent} with no applicant sent`) : tx(lang, 'şu an', 'right now')} subColor={unsent ? C.red : undefined} />
      <Kpi icon={Hourglass} color="#B45309" label={tx(lang, 'Cevap bekleyen aday', 'Awaiting reply')} value={waiting} sub={tx(lang, 'önerildi · sunuldu · görüşme', 'suggested · presented · interview')} />
      <Kpi icon={AlertTriangle} color="#A16207" label={tx(lang, 'Değişim talebi', 'Replacement requests')} value={replacements.length} sub={tx(lang, 'şu an', 'right now')} />
    </>
  )

  // Aracılar genel bakışı görmez; menü onları Adaylar sayfasına yönlendirir
  if (userRole === 'agent') return null

  return (
    <div className="space-y-4">
      {/* Başlık + dönem + para birimi + kurlar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold mr-auto" style={{ color: C.text }}>{tx(lang, 'Genel Bakış', 'Dashboard')}</h1>
          {canSeeMoney && currencyChoices.length > 1 && (
            <div className="flex rounded-xl p-1 bg-white" style={{ border: `1px solid ${C.border}` }} aria-label={tx(lang, 'Para birimi', 'Currency')}>
              {currencyChoices.map(c => (
                <button key={c} type="button" onClick={() => setTarget(c)} aria-pressed={target === c}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold" style={target === c ? { background: C.text, color: '#fff' } : { color: '#6B7280' }}>
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-white" style={{ border: `1px solid ${C.border}` }}>
            {periods.map(([k, trL, enL]) => (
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
          {rangeLabel && <span className="text-xs" style={{ color: C.muted }}>{rangeLabel}</span>}
          {bulletin && (
            <a href="https://www.tcmb.gov.tr/kurlar/kurlar_tr.html" target="_blank" rel="noreferrer" title={tx(lang, 'TCMB döviz alış kuru', 'CBRT forex buying rate')}
              className="ml-auto flex flex-wrap items-center gap-1.5 rounded-xl bg-white px-2 py-1 hover:border-orange-300" style={{ border: `1px solid ${C.border}` }}>
              <span className="text-[10px] font-semibold leading-tight" style={{ color: C.muted }}>TCMB<br />{fmtDate(bulletin.date)}</span>
              {bulletin.rates.map(r => (
                <span key={r.currency} className="rounded-lg px-2 py-0.5 text-center leading-tight" style={{ background: '#F7F6FB' }}>
                  <span className="block text-[10px] font-semibold" style={{ color: C.muted }}>{r.currency}</span>
                  <span className="block text-sm font-bold tabular-nums" style={{ color: C.text }}>{r.rate.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺</span>
                </span>
              ))}
            </a>
          )}
        </div>
      </div>

      {failed && <Card><Empty>{tx(lang, 'Veri yüklenemedi. Sayfayı yenileyin.', 'Could not load data. Refresh the page.')}</Empty></Card>}
      {loading && <Card><Empty>{tx(lang, 'Yükleniyor…', 'Loading…')}</Empty></Card>}

      {/* Kişiler */}
      {base && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          <Kpi icon={Building2} color="#C2410C" label={tx(lang, 'Müşteri (işveren)', 'Clients (employers)')} value={base.employerCount}
            sub={tx(lang, `${activeEmployers} aktif`, `${activeEmployers} active`)} tip={tx(lang, 'Aktif = açık talebi ya da süren yerleşmesi olan', 'Active = has an open order or an ongoing placement')} href="/dashboard/employers" />
          <Kpi icon={Users} color="#2563EB" label={tx(lang, 'Aday', 'Applicants')} value={pool.length}
            sub={tx(lang, `${poolCount('Havuzda')} müsait`, `${poolCount('Havuzda')} available`)} href="/dashboard/candidates" />
          <Kpi icon={Handshake} color="#7C3AED" label={tx(lang, 'Aktif aracı', 'Active agents')} value={base.activeAgents}
            sub={tx(lang, `toplam ${base.agentCount}`, `of ${base.agentCount}`)} href={userRole === 'agent' ? undefined : '/dashboard/agents'} />
          <Kpi icon={Activity} color="#047857" label={tx(lang, 'Çalışan yerleşme', 'Ongoing placements')} value={activePlacements}
            sub={tx(lang, `${endedPlacements} biten`, `${endedPlacements} ended`)} tip={tx(lang, 'Şu an işverenin yanında çalışan adaylar', 'Applicants working at an employer right now')} />
          <Kpi icon={Percent} color="#15803D" label={tx(lang, 'Kazanma oranı', 'Win rate')} value={winRate == null ? '—' : `%${winRate}`}
            sub={tx(lang, `${won} kazanılan · ${lost} kaybedilen`, `${won} won · ${lost} lost`)} tip={tx(lang, 'Bu dönemde açılıp sonuçlanan taleplerin kaçı yerleşmeyle bitti', 'Of orders opened in this period and closed, how many ended in a placement')} />
          <Kpi icon={Timer} color="#0E7490" label={tx(lang, 'Ort. yerleşme süresi', 'Avg. time to place')} value={avgFill == null ? '—' : tx(lang, `${avgFill} gün`, `${avgFill} days`)}
            sub={tx(lang, `${fillDays.length} yerleşmenin ortalaması`, `average of ${fillDays.length} placements`)} tip={tx(lang, 'Talebin açıldığı günden adayın işe başladığı güne (bu dönemde başlayanlar)', 'From the day the order was opened to the start date (placements started in this period)')} />
        </div>
      )}

      {/* Para */}
      {canSeeMoney && base && (
        <section className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            <Kpi icon={TrendingUp} color="#334155" label={tx(lang, 'Kazanılan ücret', 'Fees earned')} value={money ? fmt(earned) : '…'}
              sub={tx(lang, `${earnedN} yerleşme`, `${earnedN} placements`)} tip={tx(lang, 'Bu dönemde başlayan yerleşmelerin Bondlio ücreti', 'Bondlio fee of placements that started in this period')} />
            <Kpi icon={Wallet} color="#15803D" label={tx(lang, 'Tahsil edilen', 'Collected')} value={money ? fmt(collected) : '…'}
              sub={tx(lang, `${collectedN} ödeme`, `${collectedN} payments`)} tip={tx(lang, 'Bu dönemde ödenen taksitler', 'Installments paid in this period')} />
            <Kpi icon={Receipt} color="#B91C1C" label={tx(lang, 'Giderler', 'Expenses')} value={money ? fmt(spent) : '…'}
              sub={tx(lang, `${spentN} gider`, `${spentN} expenses`)} />
            <Kpi icon={HandCoins} color={collected - spent < 0 ? '#B91C1C' : '#0F766E'} label={tx(lang, 'Net (tahsil − gider)', 'Net (collected − expenses)')}
              value={money ? fmt(collected - spent) : '…'} />
            <Kpi icon={Hourglass} color="#C2410C" highlight label={tx(lang, 'Alacak', 'Receivable')} value={money ? fmt(toCollect) : '…'}
              sub={late > 0.5 ? tx(lang, `${fmt(late)} gecikmiş`, `${fmt(late)} overdue`) : tx(lang, `${fin?.receivables.length ?? 0} yerleşme · bugün itibarıyla`, `${fin?.receivables.length ?? 0} placements · as of today`)}
              subColor={late > 0.5 ? C.red : undefined} href="/dashboard/collections" />
            <Kpi icon={Scale} color="#B91C1C" label={tx(lang, 'Borç', 'Payable')} value={money ? fmt(debt) : '…'}
              sub={debtors.length ? tx(lang, `kişilere · ${debtors.length} hesap`, `to people · ${debtors.length} accounts`) : tx(lang, 'borç yok', 'nothing owed')}
              tip={tx(lang, 'Kişilerin şirket için kendi cebinden ödediği, geri ödenecek para (Kasa & Hesaplar)', 'Company costs people paid themselves, to be paid back (Cash & Accounts)')} href="/dashboard/cash" />
          </div>
          {missing.size > 0 && (
            <p className="text-xs flex items-center gap-1" style={{ color: C.amber }}>
              <AlertTriangle size={13} /> {tx(lang, 'Kur bulunamadı, toplama katılmadı:', 'No rate found, left out of totals:')} {[...missing].join(', ')}
            </p>
          )}

          <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
            <Card title={tx(lang, 'Borçlu listesi', 'Debtors')} icon={<HandCoins size={16} color="#C2410C" />} tint="#fff1e6"
                        action={<Link href="/dashboard/collections" className="text-xs font-semibold inline-flex items-center gap-1" style={{ color: C.brand }}>
                          {tx(lang, 'Tahsilat', 'Collections')} <ArrowRight size={12} /></Link>}>
                        {!fin ? <Empty>{tx(lang, 'Yükleniyor…', 'Loading…')}</Empty>
                          : !fin.receivables.length ? <Empty>{tx(lang, 'Alınacak para yok 🎉', 'Nothing to collect 🎉')}</Empty> : (
                            <ul className="divide-y divide-[#ede9e3] max-h-80 overflow-y-auto">
                              {fin.receivables.map(r => {
                                const days = daysUntil(r.nextDue)
                                return (
                                  <li key={r.m.id}>
                                    <Link href={`/dashboard/employers/${r.m.employer_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm hover:bg-orange-50">
                                      <span className="min-w-0 flex-1" style={{ color: C.text }}>
                                        <strong className="font-semibold">{r.m.employers?.full_name ?? '—'}</strong>
                                        <span className="text-xs" style={{ color: C.muted }}> · {r.m.candidates?.full_name ?? '—'}</span>
                                      </span>
                                      <span className="text-xs whitespace-nowrap order-3 w-full sm:order-none sm:w-auto" style={{ color: r.late > 0 ? C.red : C.muted }}>
                                        {r.late > 0 ? tx(lang, `${fmt(r.late, r.cur)} gecikmiş`, `${fmt(r.late, r.cur)} overdue`)
                                          : r.nextDue ? `${tx(lang, 'Vade', 'Due')} ${fmtDate(r.nextDue)}${days != null && days <= 7 ? tx(lang, ` (${days} gün)`, ` (${days} days)`) : ''}`
                                            : tx(lang, 'Taksit girilmemiş', 'No installments set')}
                                      </span>
                                      <strong className="tabular-nums whitespace-nowrap sm:w-28 text-right" style={{ color: '#C2410C' }}>{fmt(r.remaining, r.cur)}</strong>
                                    </Link>
                                  </li>
                                )
                              })}
                            </ul>
                          )}
                      </Card>
            <DashboardOrders part="tracking" orders={base.orders} today={todayIso()} lang={lang} filter={orderFilter} setFilter={setOrderFilter} />
          </div>
        </section>
      )}

      {/* Talepler & adaylar */}
      {base && (
        <>
          {!canSeeMoney && <DashboardOrders part="tracking" orders={base.orders} today={todayIso()} lang={lang} filter={orderFilter} setFilter={setOrderFilter} />}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">{orderKpis}</div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={tx(lang, 'Taleplerdeki aday durumları', 'Applicant results in orders')} icon={<Users size={16} color="#0E7490" />} tint={TINT.requests}
                          action={<span className="text-[11px]" style={{ color: C.muted }}>{tx(lang, 'dönemde güncellenen', 'updated in period')}</span>}>
                          <div className="p-4 space-y-3">
                            <div className="grid grid-cols-3 gap-2 text-center">
                              {([['wait', 'Bekleyen', 'Waiting', '#B45309'], ['good', 'Seçilen / yerleşen', 'Selected / placed', '#15803D'], ['bad', 'Reddedilen / düşen', 'Rejected / dropped', '#B91C1C']] as const).map(([g, trL, enL, col]) => (
                                <div key={g} className="rounded-xl py-2" style={{ background: '#F7F6FB' }}>
                                  <p className="text-xl font-bold tabular-nums" style={{ color: col }}>{groupCount(g)}</p>
                                  <p className="text-[11px]" style={{ color: '#6B7280' }}>{tx(lang, trL, enL)}</p>
                                </div>
                              ))}
                            </div>
                            <Bars rows={RC_STATUS.map(s => ({ label: tx(lang, s.tr, s.en), value: rcCount(s.key), color: s.color }))} empty={tx(lang, 'Bu dönemde hareket yok.', 'No activity in this period.')} />
                          </div>
                        </Card>
            <DashboardOrders part="performance" orders={base.orders} today={todayIso()} lang={lang} filter={orderFilter} setFilter={setOrderFilter} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={tx(lang, 'Aday havuzu', 'Applicant pool')} icon={<Users size={16} color="#0F766E" />} tint={TINT.candidates}
                          action={<span className="text-[11px]" style={{ color: C.muted }}>{tx(lang, `şu an · ${pool.length} aday`, `now · ${pool.length} applicants`)}</span>}>
                          <div className="p-4 space-y-2">
                            <Bars rows={POOL.map(p => ({ label: tx(lang, p.tr, p.en), value: poolCount(p.key), color: p.color }))} empty="—" />
                            {blacklisted > 0 && (
                              <p className="text-[11px] flex items-center gap-1" style={{ color: C.muted }}>
                                <Flag size={12} color={C.red} /> {tx(lang, `${blacklisted} aday kara listede (sayılmadı)`, `${blacklisted} blacklisted (not counted)`)}
                              </p>
                            )}
                          </div>
                        </Card>
            <Card title={tx(lang, 'Adayların ülkesi (uyruk)', 'Applicants by country')} icon={<Flag size={16} color="#2563EB" />} tint="#e8f0fe"
                          action={<span className="text-[11px]" style={{ color: C.muted }}>{kind === 'all' ? tx(lang, 'tüm adaylar', 'all applicants') : tx(lang, 'dönemde eklenen', 'added in period')}</span>}>
                          <div className="p-4">
                            <Bars rows={nations.map(([n, v], i) => ({ label: n === '—' ? tx(lang, 'Girilmemiş', 'Not entered') : showName(n, lookups.countries, lang), value: v, color: n === '—' ? '#CBD5E1' : PALETTE[i % PALETTE.length] }))}
                              empty={tx(lang, 'Bu dönemde yeni aday yok.', 'No new applicants in this period.')} />
                          </div>
                        </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card title={tx(lang, 'Talep edilen hizmetler', 'Services requested')} icon={<Briefcase size={16} color="#B45309" />} tint="#fff3c4"
                          action={<span className="text-[11px]" style={{ color: C.muted }}>{tx(lang, 'dönemde açılan talepler', 'orders opened in period')}</span>}>
                          <div className="p-4">
                            <Bars rows={services.map(([n, v], i) => ({ label: n === '—' ? tx(lang, 'Girilmemiş', 'Not entered') : showName(n, lookups.services, lang), value: v, color: n === '—' ? '#CBD5E1' : PALETTE[(i + 3) % PALETTE.length] }))}
                              empty={tx(lang, 'Bu dönemde talep yok.', 'No orders in this period.')} />
                          </div>
                        </Card>
            <Card title={tx(lang, 'Yaklaşan alarmlar', 'Upcoming alerts')} icon={<Bell size={16} color="#B91C1C" />}
                          action={<span className="text-xs tabular-nums" style={{ color: C.muted }}>{base.alerts.length}</span>}>
                          {!base.alerts.length ? <Empty>{tx(lang, 'Yaklaşan alarm yok.', 'No upcoming alerts.')}</Empty> : (
                            <ul className="max-h-56 divide-y divide-[#ede9e3] overflow-y-auto">
                              {base.alerts.map(a => (
                                <li key={a.id}>
                                  <Link href={`/dashboard/employers/${a.employer_id}#order-${a.id}`} className="flex justify-between gap-2 px-4 py-2.5 text-sm hover:bg-orange-50">
                                    <span className="font-medium" style={{ color: C.text }}>{a.employers?.full_name ?? '—'}</span>
                                    <span className="shrink-0 text-xs tabular-nums text-red-700">{fmtDate(a.alert_date)} {a.alert_time?.slice(0, 5)}</span>
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          )}
                        </Card>
            <Card title={tx(lang, 'Değişim talepleri', 'Replacement requests')} icon={<AlertTriangle size={16} color="#B45309" />}
                          action={<span className="text-xs tabular-nums" style={{ color: C.muted }}>{replacements.length}</span>}>
                          {!replacements.length ? <Empty>{tx(lang, 'Değişim talebi yok.', 'No replacement requests.')}</Empty> : (
                            <ul className="max-h-56 divide-y divide-[#ede9e3] overflow-y-auto">
                              {replacements.map(r => (
                                <li key={r.id}>
                                  <Link href={`/dashboard/employers/${r.employer_id}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-orange-50">
                                    <span style={{ color: C.text }}><strong className="font-medium">{r.employers?.full_name ?? '—'}</strong> · {r.candidates?.full_name ?? '—'}</span>
                                    {r.start_date && <span className="shrink-0 text-xs tabular-nums" style={{ color: C.muted }}>{fmtDate(r.start_date)}</span>}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          )}
                        </Card>
          </div>
        </>
      )}
    </div>
  )
}

const PALETTE = ['#2563EB', '#16A34A', '#F59E0B', '#8B5CF6', '#0EA5E9', '#EF4444', '#14B8A6', '#F97316', '#64748B']

function Kpi({ icon: Icon, color, label, value, sub, subColor, tip, highlight, href }: {
  icon: typeof Users; color: string; label: string; value: ReactNode; sub?: string; subColor?: string; tip?: string; highlight?: boolean; href?: string
}) {
  const body = (
    <div className={`relative h-full min-w-0 rounded-xl px-3 py-2.5 bg-white ${href ? 'hover:border-orange-300' : ''}`}
      style={{ border: `1px solid ${highlight ? '#fed7aa' : C.border}`, background: highlight ? '#fff7ed' : '#fff' }}>
      <p className="flex items-center gap-1.5 text-xs font-medium" style={{ color: '#4B5563' }}><Icon size={14} color={color} className="shrink-0" />{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums truncate" style={{ color }}>{value}</p>
      {sub && <p className="text-[11px] leading-snug" style={{ color: subColor ?? C.muted }}>{sub}</p>}
    </div>
  )
  const wrapped = href ? <Link href={href} className="block h-full">{body}</Link> : body
  return tip ? <div title={tip} className="h-full">{wrapped}</div> : wrapped
}

function Bars({ rows, empty }: { rows: { label: string; value: number; color: string }[]; empty: string }) {
  const total = rows.reduce((s, r) => s + r.value, 0)
  if (!total) return <p className="text-xs" style={{ color: C.muted }}>{empty}</p>
  const max = Math.max(...rows.map(r => r.value))
  return (
    <ul className="space-y-1.5">
      {rows.filter(r => r.value > 0).map(r => (
        <li key={r.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-xs">
          <span className="truncate" style={{ color: C.text }} title={r.label}>{r.label}</span>
          <span className="h-2.5 rounded-full" style={{ background: '#F1F0F5' }}>
            <span className="block h-full rounded-full" style={{ width: `${Math.max(4, (r.value / max) * 100)}%`, background: r.color }} />
          </span>
          <span className="tabular-nums w-16 text-right" style={{ color: C.text }}>
            <strong>{r.value}</strong> <span style={{ color: C.muted }}>{Math.round((r.value / total) * 100)}%</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
