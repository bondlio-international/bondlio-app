'use client'

// Genel Bakış: dönem + para birimi seçilir; tutarlar seçilen para birimine çevrilir (TCMB kuru, yoksa Admin → Kurlar).
// Para kısmı sadece admin + personel. Aracılar bu sayfayı görmez.

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  AlertTriangle, ArrowRight, ArrowUpRight, Banknote, Bell, Briefcase, Building2, ClipboardList, CreditCard, Flag, Globe, HandCoins, LayoutDashboard, Megaphone, ReceiptText, RefreshCw, Scale, TrendingDown, TrendingUp, Users, Wallet,
} from 'lucide-react'
import { INVOICE } from '@/lib/invoice'
import { useLang } from '@/lib/LangContext'
import { useLookups } from '@/lib/useLookups'
import { showName } from '@/lib/i18n'
import { useRates } from '@/lib/useRates'
import { commissionEarned } from '@/lib/money'
import { feeCur, instEquiv, loadBase, loadMoney, isMissed, lostAt, outcomeOf, type Base, type LostAt, type Money } from '@/lib/dashboard'
import { PeriodPicker } from '@/components/PeriodPicker'
import { rangeOf, inRange, todayIso, type PeriodKind } from '@/lib/period'
import { LOST_LABEL, OrderPerformance, OrderTracking } from '@/components/dashboard/Orders'
import { Figure, Gauge, Lines, P, Panel, Segments, Trend, ink, percent } from '@/components/dashboard/charts'
import { C, PASSIVE, Card, Empty, clientResult, daysUntil, fmtDate, isOpenRequest, tx } from '@/components/ui'


// Taleplerdeki aday durumları: bekleyen / olumlu / olumsuz
const RC_STATUS: { key: string; tr: string; en: string; color: string; group: 'wait' | 'good' | 'bad' | 'left' }[] = [
  { key: 'Önerildi', tr: 'Önerildi', en: 'Suggested', color: P.slate, group: 'wait' },
  { key: 'Sunuldu', tr: 'Sunuldu', en: 'Presented', color: P.blue, group: 'wait' },
  { key: 'Görüşme', tr: 'Görüşme', en: 'Interview', color: P.sand, group: 'wait' },
  { key: 'Görüşme - Olumlu', tr: 'Görüşme - Olumlu', en: 'Interview - Positive', color: P.teal, group: 'good' },
  { key: 'Seçildi', tr: 'Seçildi', en: 'Selected', color: P.clay, group: 'good' },
  { key: 'Yerleşti', tr: 'Yerleşti', en: 'Placed', color: P.sage, group: 'good' },
  { key: 'Görüşme - Olumsuz', tr: 'Görüşme - Olumsuz', en: 'Interview - Negative', color: P.clay, group: 'bad' },
  { key: 'Ayrıldı', tr: 'Ayrıldı', en: 'Left the job', color: P.sand, group: 'left' },
  { key: 'Reddedildi', tr: 'Reddedildi', en: 'Rejected', color: P.rose, group: 'bad' },
  { key: 'Enerjisi Uymadı', tr: 'Enerjisi uymadı', en: 'No chemistry', color: P.clay, group: 'bad' },
  { key: 'Tecrübesi Yetersiz', tr: 'Tecrübesi yetersiz', en: 'Not experienced enough', color: P.rose, group: 'bad' },
  { key: 'Dili Yetersiz', tr: 'Dili yetersiz', en: 'Language not enough', color: P.peach, group: 'bad' },
  { key: 'Maaşta Anlaşılamadı', tr: 'Maaşta anlaşılamadı', en: 'No salary agreement', color: P.sand, group: 'bad' },
  { key: 'Başka Aday Seçildi', tr: 'Başka aday seçildi', en: 'Another applicant chosen', color: P.slate, group: 'bad' },
  { key: 'Vazgeçti', tr: 'Vazgeçti', en: 'Withdrew', color: P.peach, group: 'bad' },
  { key: 'Şartları Beğenmedi', tr: 'Şartları beğenmedi', en: 'Disliked the conditions', color: P.sand, group: 'bad' },
  { key: 'Başka İş Buldu', tr: 'Başka iş buldu', en: 'Found another job', color: P.blue, group: 'bad' },
  { key: 'Ulaşılamadı', tr: 'Ulaşılamadı', en: 'Could not reach', color: P.slate, group: 'bad' },
  { key: 'Müsait Değil', tr: 'Müsait değil', en: 'Unavailable', color: P.slate, group: 'bad' },
]
const POOL = [
  { key: 'Havuzda', tr: 'Havuzda (müsait)', en: 'In pool (available)', color: P.sage },
  { key: 'Görüşme', tr: 'Görüşmede', en: 'Interviewing', color: P.sand },
  { key: 'Eşleşti', tr: 'Eşleşti', en: 'Matched', color: P.clay },
  { key: 'Yerleşti', tr: 'Yerleşti', en: 'Placed', color: P.teal },
  { key: 'Müsait Değil', tr: 'Müsait değil', en: 'Unavailable', color: P.slate },
  { key: 'Elendi', tr: 'Elendi', en: 'Eliminated', color: P.rose },
  { key: '', tr: 'Durumu girilmemiş', en: 'No status', color: P.blue },
]

/** Değer → adet, çoktan aza; boş olanlar sonda. */
function tally(values: (string | null | undefined)[]) {
  const map = new Map<string, number>()
  for (const v of values) { const k = v?.trim() || ''; map.set(k, (map.get(k) ?? 0) + 1) }
  return [...map.entries()].sort((a, b) => Number(!a[0]) - Number(!b[0]) || b[1] - a[1])
}

export default function DashboardPage() {
  const { canSeeMoney, lang, userRole } = useLang()
  const { lookups } = useLookups()
  const [base, setBase] = useState<Base | null>(null)
  const [money, setMoney] = useState<Money | null>(null)
  const [failed, setFailed] = useState(false)
  const { bulletin, tryRate } = useRates()
  const [kind, setKind] = useState<PeriodKind>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [target, setTarget] = useState('TRY')

  useEffect(() => {
    if (userRole === 'agent') return
    let alive = true
    loadBase().then(b => { if (alive) setBase(b) }).catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [userRole])
  useEffect(() => {
    if (!canSeeMoney) return
    let alive = true
    loadMoney().then(m => { if (alive) setMoney(m) }).catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [canSeeMoney])

  // Aracılar genel bakışı görmez; menü onları kendi sayfalarına yönlendirir
  if (userRole === 'agent') return null

  const t = (tr: string, en: string) => tx(lang, tr, en)
  const range = rangeOf(kind, from, to), today = todayIso()
  const inR = (d: string | null | undefined) => inRange(range, d)
  const locale = lang === 'en' ? 'en-GB' : 'tr-TR'

  const missing = new Set<string>()
  const conv = (amount: number, cur: string | null | undefined) => {
    const c = cur || 'TRY'
    if (!amount) return 0
    const a = tryRate(c), b = tryRate(target)
    if (a == null || b == null) { missing.add(a == null ? c : target); return 0 }
    return amount * a / b
  }
  const fmt = (v: number, code = target) => {
    const s = lookups.currencies.find(c => c.code === code)?.symbol || '', r = Math.round(v)
    return `${r < 0 ? '−' : ''}${s}${Math.abs(r).toLocaleString(locale)}${s ? '' : ` ${code}`}`
  }
  const currencyChoices = ['TRY', ...lookups.currencies.map(c => c.code ?? ''), ...(bulletin?.rates.map(r => r.currency) ?? [])]
    .filter((c, i, list) => c && list.indexOf(c) === i && tryRate(c) != null)

  const matches = base?.matches ?? [], orders = base?.orders ?? []

  // ── Para ──
  const instOf = new Map<number, Money['inst']>()
  for (const i of money?.inst ?? []) instOf.set(i.match_id, [...(instOf.get(i.match_id) ?? []), i])
  const debtors = !money ? [] : matches.filter(m => Number(m.bondlio_fee) > 0 && m.fee_waived_amount == null).map(m => {
    const mine = instOf.get(m.id) ?? [], cur = feeCur(m)
    const paid = mine.filter(i => i.paid).reduce((s, i) => s + instEquiv(i, m), 0)
    const open = mine.filter(i => !i.paid)
    const late = open.filter(i => (daysUntil(i.due_date) ?? 0) < 0).reduce((s, i) => s + instEquiv(i, m), 0)
    return { m, cur, left: Number(m.bondlio_fee) - paid, late, due: open.map(i => i.due_date).filter(d => d != null).sort()[0] ?? null }
  }).filter(r => r.left > 0.004)
    .sort((a, b) => Number(b.late > 0) - Number(a.late > 0) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || b.left - a.left)
  const toCollect = debtors.reduce((s, r) => s + conv(r.left, r.cur), 0), late = debtors.reduce((s, r) => s + conv(r.late, r.cur), 0)

  let revenue = 0, income = 0, spent = 0, sales = 0, feePaid = 0, feeLeft = 0, bank = 0
  const invoice = { faturali: 0, tevkifatli: 0, faturasiz: 0, none: 0 }
  let invoiceUnset = 0
  const cashNames = new Set(lookups.accounts.filter(a => /nakit|kasa|cash/i.test(a.name)).map(a => a.name))
  // Tek aylık dönemde çizgi günlük, uzun dönemde aylık
  const daily = !!range.from && range.from.slice(0, 7) === (range.to ?? today).slice(0, 7), cut = daily ? 10 : 7
  const byMonth = new Map<string, { a: number; b: number }>()
  const addMonth = (d: string | null, k: 'a' | 'b', v: number) => {
    if (!d) return
    const row = byMonth.get(d.slice(0, cut)) ?? { a: 0, b: 0 }
    row[k] += v
    byMonth.set(d.slice(0, cut), row)
  }
  const serviceMoney = new Map<string, { sum: number; n: number }>()
  if (money) {
    for (const m of matches) {
      const fee = Number(m.bondlio_fee ?? 0)
      if (fee > 0 && inR(m.start_date)) {
        const v = conv(fee, feeCur(m)), key = m.service_type?.trim() || '', row = serviceMoney.get(key) ?? { sum: 0, n: 0 }
        revenue += v; sales++
        if (m.invoice_type && m.invoice_type in invoice) invoice[m.invoice_type as keyof typeof invoice] += v
        else { invoice.none += v; invoiceUnset++ }
        if (m.fee_waived_amount == null) {
          const paid = Math.min(fee, (instOf.get(m.id) ?? []).filter(i => i.paid).reduce((s, i) => s + instEquiv(i, m), 0))
          feePaid += conv(paid, feeCur(m)); feeLeft += conv(fee - paid, feeCur(m))
        }
        serviceMoney.set(key, { sum: row.sum + v, n: row.n + 1 })
      }
      for (const i of instOf.get(m.id) ?? []) {
        const d = i.paid_date ?? i.due_date
        if (!i.paid || !inR(d)) continue
        const v = conv(instEquiv(i, m), feeCur(m))
        income += v; addMonth(d, 'a', v)
        if (!cashNames.has(i.account ?? '')) bank += v
      }
    }
    for (const e of money.exp) if (inR(e.expense_date)) { const v = conv(Number(e.amount) || 0, e.currency); spent += v; addMonth(e.expense_date, 'b', v) }
  }
  const pointName = new Intl.DateTimeFormat(locale, { day: daily ? 'numeric' : undefined, month: 'short', timeZone: 'UTC' })
  const months = (() => {
    const keys = [...byMonth.keys()].sort()
    if (!keys.length) return []
    const out = [], end = (range.to ?? today).slice(0, cut), last = keys.at(-1)! > end ? keys.at(-1)! : end
    for (let d = new Date((daily ? range.from! : keys[0] + '-01') + 'T00:00:00Z'); d.toISOString().slice(0, cut) <= last; daily ? d.setUTCDate(d.getUTCDate() + 1) : d.setUTCMonth(d.getUTCMonth() + 1)) {
      const key = d.toISOString().slice(0, cut)
      out.push({ key, label: pointName.format(d), ...(byMonth.get(key) ?? { a: 0, b: 0 }) })
    }
    return daily ? out : out.slice(-12)
  })()

  // Borçlarımız (bugün): aracı hakedişleri + kişilerin cebinden ödedikleri + ödenmemiş maaşlar
  let owedAgents = 0, owedPeople = 0, owedSalaries = 0
  if (money) {
    const paidRows = money.inst.filter(i => i.paid)
    for (const m of matches) for (const side of ['employer', 'candidate'] as const) {
      if (!m[`${side}_agent_id`] || m[`${side}_agent_paid`] || m.fee_waived_amount != null || !commissionEarned(m, paidRows)) continue
      const share = Number(m.bondlio_fee ?? 0) * Number(m[`${side}_agent_rate`] ?? 0) / 100
      const part = money.exp.filter(e => e.match_id === m.id && e.commission_side === side).reduce((s, e) => s + Number(e.debt_amount ?? 0), 0)
      owedAgents += conv(Math.max(0, share - part), feeCur(m))
    }
    const bal = new Map<string, number>()
    const add = (acc: string | null, cur: string | null, v: number) => { if (acc) bal.set(`${acc}|${cur || 'TRY'}`, (bal.get(`${acc}|${cur || 'TRY'}`) ?? 0) + v) }
    for (const i of money.inst) if (i.paid) add(i.account, i.currency, Number(i.amount))
    for (const e of money.exp) add(e.account, e.currency, -(Number(e.amount) || 0))
    for (const x of money.trs) { add(x.from_account, x.currency, -Number(x.amount)); add(x.to_account, x.currency, Number(x.amount)) }
    const personal = new Set(lookups.accounts.filter(a => a.code === 'personal').map(a => a.name))
    for (const [key, v] of bal) { const [acc, cur] = key.split('|'); if (personal.has(acc) && v < -0.004) owedPeople += conv(-v, cur) }
    for (const p of money.payables) {
      const done = money.exp.filter(e => e.payable_id === p.id).reduce((s, e) => s + Number(e.debt_amount ?? e.amount), 0)
      owedSalaries += conv(Math.max(0, Number(p.amount) - done), p.currency)
    }
  }
  const owed = owedAgents + owedPeople + owedSalaries

  // ── Talepler, adaylar, müşteriler ──
  const periodOrders = orders.filter(o => inR(o.created_at))
  const lostOrders = periodOrders.filter(isMissed)
  const lostCount = (k: LostAt) => lostOrders.filter(o => lostAt(o) === k).length
  const rcs = (base?.rcs ?? []).filter(r => inR(r.updated_at ?? r.created_at))
  const rcCount = (k: string) => rcs.filter(r => r.status === k).length
  const rcRows = (group?: string) => RC_STATUS.filter(s => !group || s.group === group).map(s => ({ label: t(s.tr, s.en), value: rcCount(s.key), color: s.color }))
  const groupCount = (g: string) => rcRows(g).reduce((s, r) => s + r.value, 0)
  const waitingReply = (base?.rcs ?? []).filter(r => ['Önerildi', 'Sunuldu', 'Görüşme', 'Görüşme - Olumlu'].includes(r.status)).length
  const replacements = matches.filter(m => m.replacement_requested).sort((a, b) => (b.replacement_requested_on ?? '').localeCompare(a.replacement_requested_on ?? ''))
  const working = matches.filter(m => m.is_active).length
  const alerts = orders.filter(o => isOpenRequest(o) && o.alert_date && (daysUntil(o.alert_date) ?? -1) >= 0 && daysUntil(o.alert_date)! <= 2)
    .sort((a, b) => `${a.alert_date}${a.alert_time ?? ''}`.localeCompare(`${b.alert_date}${b.alert_time ?? ''}`))
  const cands = base?.cands ?? [], pool = cands.filter(c => !c.blacklist), blacklisted = cands.length - pool.length
  const newCands = cands.filter(c => inR(c.apply_date ?? c.created_at))
  const openedAt = new Map(orders.map(o => [o.id, o.created_at]))
  const fillDays = matches.flatMap(m => {
    const c = m.request_id != null ? openedAt.get(m.request_id) : null
    if (!c || !m.start_date || !inR(m.start_date)) return []
    // Ayrılanın yerine gelen, talebin ilk yerleşme süresini bozmasın
    if (matches.some(x => x.request_id === m.request_id && (x.start_date ?? '9') < m.start_date!)) return []
    const d = (new Date(m.start_date).getTime() - new Date(c.slice(0, 10)).getTime()) / 86400000
    return d >= 0 ? [d] : []
  })
  const avgFill = fillDays.length ? Math.round(fillDays.reduce((a, b) => a + b, 0) / fillDays.length) : null

  // Müşteri durumu: her müşteri tek grupta (yukarıdan ilk uyan)
  const employers = base?.employers ?? []
  const own = <T extends { employer_id: number | null }>(list: T[]) => {
    const map = new Map<number, T[]>()
    for (const x of list) if (x.employer_id != null) map.set(x.employer_id, [...(map.get(x.employer_id) ?? []), x])
    return map
  }
  const ordersOf = own(orders), matchesOf = own(matches)
  const employerState = (id: number) => {
    const os = ordersOf.get(id) ?? [], ms = matchesOf.get(id) ?? []
    if (ms.some(m => m.replacement_requested)) return 'replace'
    if (os.some(o => outcomeOf(o) === 'waiting')) return 'open'
    if (ms.some(m => m.is_active)) return 'working'
    if (ms.length) return 'past'
    return os.some(o => outcomeOf(o) === 'won') ? 'past' : os.some(o => outcomeOf(o) === 'lost') ? 'lost' : os.length ? 'passive' : 'none'
  }
  const results = employers.map(e => clientResult(ordersOf.get(e.id) ?? [], matchesOf.has(e.id)))
  const states = employers.map(e => employerState(e.id))
  const employerRows = ([
    ['working', 'Çalışanı var', 'Has a worker', P.sage], ['open', 'Aday bekliyor', 'Waiting for an applicant', P.sand], ['replace', 'Değişim bekliyor', 'Waiting for a replacement', P.peach],
    ['past', 'Yerleşmesi bitti', 'Placement ended', P.blue], ['lost', 'Kaybedildi', 'Closed Lost', P.rose], ['passive', 'Talebi pasif', 'Order passive', PASSIVE], ['none', 'Talebi yok', 'No order', P.slate],
  ] as const).map(([k, tr, en, color]) => ({ label: t(tr, en), value: states.filter(s => s === k).length, color }))

  // Kaynaklar
  const newEmployers = employers.filter(e => inR(e.created_at))
  const wonBy = new Set(orders.filter(o => outcomeOf(o) === 'won').map(o => o.employer_id))
  const placedCands = new Set((base?.placed ?? []).map(p => p.candidate_id))
  const missingLabel = t('Girilmemiş', 'Not entered')
  const named = (rows: [string, number][], items: Parameters<typeof showName>[1], note?: (name: string) => ReactNode) => rows.map(([n, v]) => ({
    key: n || 'none', label: n ? showName(n, items, lang) : missingLabel, value: v, color: n ? undefined : P.slate, note: note?.(n),
  }))
  const leads = (base?.leads ?? []).filter(l => inR(l.created_at)), apps = (base?.apps ?? []).filter(a => inR(a.created_at))
  const web = [
    { title: t('Web · İşveren', 'Web · Employer'), href: '/dashboard/leads', color: P.peach, all: leads.length, added: leads.filter(l => l.employer_id != null).length, addedLabel: t('müşteri oldu', 'became clients'), won: leads.filter(l => l.employer_id != null && wonBy.has(l.employer_id)).length },
    { title: t('Web · Aday', 'Web · Applicant'), href: '/dashboard/applications', color: P.teal, all: apps.length, added: apps.filter(a => a.candidate_id != null).length, addedLabel: t('adaylara eklendi', 'added to applicants'), won: apps.filter(a => a.candidate_id != null && placedCands.has(a.candidate_id)).length },
  ]
  const services = [...serviceMoney.entries()].sort((a, b) => b[1].sum - a[1].sum)
  const serviceRows = services.map(([n, s]) => ({ key: n || 'none', label: n ? showName(n, lookups.services, lang) : missingLabel, value: s.sum, note: t(`${s.n} yerleşme`, `${s.n} placements`) }))

  const inPeriod = t('bu dönemde', 'in this period'), now = t('şu an', 'right now')
  const net = income - spent
  const trend = (pick: (m: { a: number; b: number }) => number) => months.map(m => ({ label: m.label, value: pick(m) }))
  const placedNote = (n: number) => (n ? t(`${n} yerleşen`, `${n} placed`) : null)
  const pct = (v: number, all: number) => (all ? v / all : null)

  return (
    <div className="bondlio-overview space-y-3">
      <div className="overview-toolbar flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-3 py-2.5 sm:px-4">
        <h1 className="mr-auto flex items-center gap-2.5 text-[22px] font-medium tracking-tight">
          <span className="overview-icon"><LayoutDashboard size={18} aria-hidden="true" /></span>
          {t('Genel Bakış', 'Dashboard')}
        </h1>
        <PeriodPicker kind={kind} setKind={setKind} from={from} setFrom={setFrom} to={to} setTo={setTo} range={range} lang={lang} />
        {canSeeMoney && currencyChoices.length > 1 && (
          <div className="overview-control flex max-w-full flex-wrap rounded-xl p-1" role="group" aria-label={t('Para birimi', 'Currency')}>
            {currencyChoices.map(c => (
              <button key={c} type="button" onClick={() => setTarget(c)} aria-pressed={target === c}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium ${target === c ? 'brand-soft' : ''}`} style={target === c ? undefined : { color: 'var(--muted2)' }}>{c}</button>
            ))}
          </div>
        )}
        {bulletin && (
          <a href="https://www.tcmb.gov.tr/kurlar/kurlar_tr.html" target="_blank" rel="noreferrer" title={t('TCMB döviz alış kuru', 'CBRT forex buying rate')}
            className="overview-control flex max-w-full flex-wrap items-center gap-1.5 rounded-xl px-2 py-1">
            <span className="text-[10px] font-medium leading-tight" style={{ color: C.muted }}>TCMB<br />{fmtDate(bulletin.date)}</span>
            {bulletin.rates.map(r => (
              <span key={r.currency} className="rounded-lg px-2 py-0.5 text-center leading-tight" style={{ background: 'var(--bg2)' }}>
                <span className="block text-[10px] font-medium" style={{ color: C.muted }}>{r.currency}</span>
                <span className="block text-xs tabular-nums" style={{ color: C.text }}>{r.rate.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </span>
            ))}
          </a>
        )}
      </div>
      {failed && <Card><Empty>{t('Veriler yüklenemedi. Sayfayı yenileyin.', 'Could not load the data. Refresh the page.')}</Empty></Card>}
      {!base && !failed && <Card><Empty>{t('Yükleniyor…', 'Loading…')}</Empty></Card>}

      {base && (
        <>
          <div className={`overview-summary grid grid-cols-1 items-start gap-3 ${canSeeMoney ? 'overview-summary-finance' : ''}`}>
            {canSeeMoney && <div className="overview-finance grid min-w-0 grid-cols-1 content-start gap-3">
              {/* ── Alacaklar: en önemlisi, en üstte ── */}
                <div className="overview-receivables grid min-w-0 gap-3">
                  <section className="overview-highlight flex min-w-0 flex-col rounded-2xl p-4" style={{ color: 'var(--ink-owe)' }}>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="flex items-center gap-2 text-sm font-medium"><span className="overview-icon"><HandCoins size={18} aria-hidden="true" /></span>{t('Alacaklarımız', 'Owed to us')}</h2>
                      <CardArrow href="/dashboard/collections" label={t('Tahsilatları aç', 'Open collections')} />
                    </div>
                    <Figure size="xl" color="var(--ink-owe)">{money ? fmt(toCollect) : '…'}</Figure>
                    <p className="text-[11px]">{t(`${debtors.length} müşteri borçlu · bugün itibarıyla`, `${debtors.length} clients owe · as of today`)}</p>
                    <div className="mt-3 flex h-1.5 gap-1" aria-hidden="true">
                      {late > 0.5 && <span className="rounded-full" style={{ flexGrow: late, background: 'var(--ink-late)' }} />}
                      {toCollect - late > 0.5 && <span className="rounded-full" style={{ flexGrow: toCollect - late, background: P.peach }} />}
                    </div>
                    <div className="mt-auto grid grid-cols-2 items-stretch gap-2 pt-3">
                      {([[t('Vadesi geçen', 'Overdue'), late, 'var(--ink-late)'], [t('Vadesi gelecek', 'Not due yet'), toCollect - late, undefined]] as const).map(([l, v, c]) => (
                        <div key={l} className="min-w-0 rounded-xl px-2.5 py-2" style={{ background: c && v > 0 ? 'color-mix(in srgb, var(--ink-late) 12%, transparent)' : 'var(--overview-chip)' }}>
                          <p className="text-[11px]" style={{ color: c && v > 0 ? c : C.muted }}>{l}</p>
                          <p className="break-words text-lg font-normal tabular-nums" style={{ color: c && v > 0 ? c : C.text }}>{money ? fmt(v) : '…'}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                  <Panel tone={P.clay} className="overview-payables" title={t('Borçlarımız', 'We owe')} icon={<Scale size={18} aria-hidden="true" />}
                    side={<CardArrow href="/dashboard/cash" label={t('Kasa ve hesapları aç', 'Open cash and accounts')} />}>
                      <Figure size="xl">{money ? fmt(owed) : '…'}</Figure>
                      {money && <ul className="overview-payable-rows mt-auto pt-2">
                        {([[t('Aracılara', 'Agents'), owedAgents, '/dashboard/agents'], [t('Kişilere', 'People'), owedPeople, '/dashboard/cash'], [t('Maaşlar', 'Salaries'), owedSalaries, '/dashboard/salaries']] as const).map(([l, v, href]) => (
                          <li key={l}>
                            <Link href={href} className="overview-payable-row py-1.5 text-[13px] hover:underline">
                              <span>{l}</span>
                              <span className="overview-payable-track" aria-hidden="true">
                                <span style={{ width: `${owed > 0 ? Math.min(100, Math.max(0, v / owed * 100)) : 0}%` }} />
                              </span>
                              <span className="text-right font-medium tabular-nums">{fmt(v)}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>}
                  </Panel>
                  <section className="overview-debtors min-w-0 rounded-2xl p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="flex items-center gap-2 text-sm font-medium"><span className="overview-icon"><ClipboardList size={17} aria-hidden="true" /></span>{t('Borçlu listesi', 'Debtors')}</h2>
                      <CardArrow href="/dashboard/collections" label={t('Tahsilatlar', 'Collections')} />
                    </div>
                    {!money ? <p className="text-xs">{t('Yükleniyor…', 'Loading…')}</p> : !debtors.length ? <p className="text-xs">{t('Alınacak para yok', 'Nothing to collect')}</p> : (
                      <ul className="overview-debtor-rows max-h-44 overflow-y-auto" tabIndex={0} aria-label={t('Borçlu listesi', 'Debtors')}>{debtors.map(r => {
                        const days = daysUntil(r.due)
                        return <Row key={r.m.id} glass href={`/dashboard/employers/${r.m.employer_id}`} title={r.m.employers?.full_name} sub={r.m.candidates?.full_name}
                          value={fmt(r.left, r.cur)} noteTone={r.late > 0 ? 'var(--ink-late)' : undefined}
                          note={r.late > 0 ? t(`${fmt(r.late, r.cur)} gecikmiş`, `${fmt(r.late, r.cur)} overdue`) : r.due ? `${t('Vade', 'Due')} ${fmtDate(r.due)}${days != null && days <= 7 ? (days === 0 ? t(' (bugün)', ' (today)') : t(` (${days} gün)`, ` (${days} days)`)) : ''}` : t('Vade girilmemiş', 'No due date')} />
                      })}</ul>
                    )}
                  </section>
                </div>

              {money && (
                <>
                  {/* ── Gelir, gider ve net ── */}
                  <div className="overview-metrics grid grid-cols-2 gap-3">
                    <MoneyCard tone={P.sage} href="/dashboard/collections" icon={<TrendingUp size={15} color={ink(P.sage)} />} label={t('Gelir', 'Income')} sub={t('tahsil edilen', 'collected')} value={fmt(income)}><Trend title={t('Aylara göre gelir', 'Income by month')} points={trend(m => m.a)} color={P.sage} fmt={fmt} /></MoneyCard>
                    <MoneyCard tone={P.rose} href="/dashboard/expenses" icon={<TrendingDown size={15} color={ink(P.rose)} />} label={t('Gider', 'Expenses')} sub={inPeriod} value={fmt(spent)}><Trend title={t('Aylara göre gider', 'Expenses by month')} points={trend(m => m.b)} color={P.rose} fmt={fmt} /></MoneyCard>
                    <MoneyCard tone={net < 0 ? P.rose : P.blue} href="/dashboard/cash" icon={<Wallet size={15} color={net < 0 ? 'var(--ink-late)' : ink(P.blue)} />} label={t('Net', 'Net')} sub={net < 0 ? t('Net zarar', 'Net loss') : t('gelir − gider', 'income − expenses')} value={fmt(net)} negative={net < 0}><Trend title={t('Aylara göre net', 'Net by month')} points={trend(m => m.a - m.b)} color={net < 0 ? 'var(--ink-late)' : P.blue} fmt={fmt} /></MoneyCard>
                  </div>

                  {/* ── İnce yaylar ── */}
                  <div className="overview-gauges grid grid-cols-1 gap-3">
                    <Panel title={t('Kâr / Gider', 'Profit / Expenses')} icon={<Wallet size={15} color={ink(P.peach)} />}
                      side={<CardArrow href="/dashboard/expenses" label={t('Giderler', 'Expenses')} />}>
                      {net >= 0
                        ? <Gauge show={fmt} slices={[{ label: t('Net kâr', 'Net profit'), value: net }, { label: t('Gider', 'Expenses'), value: spent }]} share={pct(net, income)} />
                        : <Gauge show={fmt} slices={[{ label: t('Gelir', 'Income'), value: income }, { label: t('Gider', 'Expenses'), value: spent, color: P.rose }]} share={pct(income, spent)} label={t('karşılanan', 'covered')}
                          message={<span style={{ color: 'var(--ink-late)' }}>{t(`Gider gelirden ${fmt(-net)} fazla.`, `Expenses exceed income by ${fmt(-net)}.`)}</span>} />}
                    </Panel>
                    <Panel title={t('Ödenen / Ödenmeyen', 'Paid / Unpaid')} icon={<Banknote size={15} color={ink(P.sage)} />}
                      side={<CardArrow href="/dashboard/collections" label={t('Tahsilatlar', 'Collections')} />}>
                      <Gauge show={fmt} color={P.sage} slices={[{ label: t('Ödenen', 'Paid'), value: feePaid }, { label: t('Ödenmeyen', 'Unpaid'), value: feeLeft, color: P.rose }]}
                        message={t(`Ciro ${fmt(revenue)} · ${sales} yerleşme`, `Revenue ${fmt(revenue)} · ${sales} placements`)} />
                    </Panel>
                    <Panel title={t('Faturalı / Faturasız', 'Invoiced / Non-invoiced')} icon={<ReceiptText size={15} color={ink(P.clay)} />}>
                      <Gauge show={fmt} color={P.clay} share={pct(invoice.faturali + invoice.tevkifatli, revenue - invoice.none)} label={t('Faturalı', 'Invoiced')}
                        slices={[...INVOICE.map((i, n) => ({ label: t(i.tr, i.en), value: invoice[i.key], color: [P.clay, P.blue, P.sand][n] })), ...(invoiceUnset ? [{ label: t('Seçilmedi', 'Not set'), value: invoice.none, color: P.slate }] : [])]}
                        message={invoiceUnset ? t(`${invoiceUnset} yerleşmede fatura seçilmedi`, `${invoiceUnset} placements without an invoice choice`) : undefined} />
                    </Panel>
                    <Panel title={t('Banka / Nakit', 'Bank / Cash')} icon={<CreditCard size={15} color={ink(P.teal)} />}
                      side={<CardArrow href="/dashboard/cash" label={t('Kasa', 'Cash')} />}>
                      <Gauge show={fmt} color={P.teal} slices={[{ label: t('Banka', 'Bank'), value: bank }, { label: t('Nakit', 'Cash'), value: income - bank, color: P.sand }]} message={t('Tahsilat hangi hesaba girdi', 'Where collections were received')} />
                    </Panel>
                  </div>
                </>
              )}
            </div>}

            {/* ── Sağ sütun: istatistikler ── */}
            <Panel title={t('İşe yerleştirme', 'Hiring')} icon={<Users size={17} aria-hidden="true" />} className="overview-people gap-3">
              <Trio items={[[t('Müşteri', 'Clients'), employers.length, '/dashboard/employers'], [t('Aday', 'Applicants'), pool.length, '/dashboard/candidates'], [t('Aracı', 'Agents'), base.agents.filter(a => a.active !== false).length, '/dashboard/agents']]} />
              <div className="grid grid-cols-2 gap-2">
                {([[working, t('çalışan yerleşme', 'ongoing placements')], [avgFill ?? '—', t('günde yerleşme (ort.)', 'days to place (avg.)')]] as const).map(([v, l]) => (
                  <div key={l}><p className="text-[2.1rem] leading-tight tabular-nums" style={{ color: C.text, fontWeight: 300, letterSpacing: '-0.03em' }}>{v}</p><p className="text-[11px] leading-tight" style={{ color: C.muted }}>{l}</p></div>
                ))}
              </div>
              <div>
                <p className="mb-1.5 text-[11px]" style={{ color: C.muted }}>{inPeriod}</p>
                <Trio items={[[t('Yeni talep', 'New orders'), periodOrders.length], [t('Yeni aday', 'New appl.'), newCands.length], [t('Yerleşme', 'Placements'), matches.filter(m => inR(m.start_date)).length]]} />
              </div>
              <div>
                <p className="mb-1.5 text-[11px]" style={{ color: C.muted }}>{t('Müşteri sonucu', 'Client result')}</p>
                <Trio items={[[t('Kazanıldı', 'Won'), results.filter(r => r === 'won').length], [t('Kaybedildi', 'Lost'), results.filter(r => r === 'lost').length], [t('Sürüyor', 'Open'), employers.filter((e, i) => !results[i] && (ordersOf.get(e.id) ?? []).some(isOpenRequest)).length]]} />
              </div>
              {([[t('İşveren durumları', 'Employer status'), employerRows], [t('Aday havuzu', 'Applicant pool'), POOL.map(p => ({ label: t(p.tr, p.en), value: pool.filter(c => (c.availability ?? '') === p.key).length, color: p.color }))]] as const).map(([title, rows]) => (
                <div key={title} className="space-y-2.5">
                  <p className="text-[13px] font-normal" style={{ color: C.text }}>{title} <span className="text-[11px] font-normal" style={{ color: C.muted }}>· {now}</span></p>
                  <Segments rows={rows} />
                  <ul className="space-y-1 text-xs">
                    {rows.filter(r => r.value > 0).map(r => (
                      <li key={r.label} className="flex items-center gap-2"><span className="size-1.5 shrink-0 rounded-full" style={{ background: r.color }} /><span className="min-w-0 flex-1 truncate" style={{ color: C.muted }} title={r.label}>{r.label}</span><span className="text-[15px] leading-tight tabular-nums" style={{ color: C.text, fontWeight: 300 }}>{r.value}</span></li>
                    ))}
                  </ul>
                </div>
              ))}
              {blacklisted > 0 && <p className="flex items-center gap-1 text-[11px]" style={{ color: C.muted }}><Flag size={12} color={ink(P.rose)} /> {t(`${blacklisted} aday kara listede (sayılmadı)`, `${blacklisted} blacklisted (not counted)`)}</p>}
            </Panel>
          </div>
          {missing.size > 0 && (
            <p className="flex items-center gap-1 text-xs" style={{ color: 'var(--ink-wait)' }}>
              <AlertTriangle size={13} /> {t('Kur bulunamadı, toplama katılmadı:', 'No rate found, left out of totals:')} {[...missing].join(', ')}
            </p>
          )}

          {/* ── Talepler ── */}
          <div className="grid grid-cols-1 items-stretch gap-3 xl:grid-cols-12">
            <OrderTracking orders={orders} inPeriod={inR} lang={lang} className="xl:col-span-8" />
            <OrderPerformance orders={periodOrders} today={today} lang={lang} className="xl:col-span-4" />
          </div>

          <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2 xl:grid-cols-12">
            <Panel tone={P.sand} strength={15} title={t('Değişim talepleri', 'Replacement requests')} icon={<RefreshCw size={15} color={ink(P.sand)} />} className="xl:col-span-4" side={<span className="text-2xl leading-none tabular-nums" style={{ color: ink(P.sand), fontWeight: 300 }}>{replacements.length}</span>}>
              {!replacements.length ? <p className="text-xs" style={{ color: C.muted }}>{t('Değişim talebi yok.', 'No replacement requests.')}</p> : (
                <ul className="max-h-64 space-y-1 overflow-y-auto">{replacements.map(m => {
                  const d = daysUntil(m.replacement_requested_on)
                  return <Row key={m.id} href={`/dashboard/employers/${m.employer_id}`} title={m.employers?.full_name} sub={m.candidates?.full_name}
                    value={d == null ? '—' : d === 0 ? t('bugün', 'today') : t(`${-d} gündür`, `${-d} days`)} tone={ink(P.sand)} note={fmtDate(m.replacement_requested_on) || t('tarih yok', 'no date')} />
                })}</ul>
              )}
            </Panel>
            <Panel tone={P.rose} strength={20} title={t('Nereden kaybediyoruz?', 'Where do we lose?')} icon={<TrendingDown size={15} color={ink(P.rose)} />} className="xl:col-span-8" side={inPeriod}>
              <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
                {([
                  [t('Talebi kaybettiğimiz yer', 'Where the order was lost'), lostOrders.length, t('talep · kaybedilen + pasif', 'orders · lost + passive'), (Object.keys(LOST_LABEL) as LostAt[]).map(k => ({ label: t(...LOST_LABEL[k]), value: lostCount(k) })), P.rose],
                  [t('Adayı kaybettiğimiz yer', 'Where the applicant was lost'), groupCount('bad'), t('aday', 'applicants'), rcRows('bad').filter(r => r.value > 0).map(r => ({ ...r, color: undefined })).sort((a, b) => b.value - a.value), P.peach],
                ] as const).map(([title, n, unit, rows, color]) => (
                  <div key={title}>
                    <p className="text-xs" style={{ color: C.text }}>{title}</p>
                    <p className="mb-2 text-[2rem] leading-tight tabular-nums" style={{ color: ink(color), fontWeight: 300 }}>{n} <span className="text-[11px]" style={{ color: C.muted }}>{unit}</span></p>
                    <Lines rows={rows} color={color} empty={t('Kayıp yok.', 'Nothing lost.')} />
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          {/* ── Hizmetler ── */}
          <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-3">
            {canSeeMoney && money && (
              <Panel tone={P.sage} title={t('Hangi hizmet para getiriyor?', 'Which services bring in money?')} icon={<Briefcase size={15} color={ink(P.sage)} />} side={inPeriod}>
                <p className="mb-3 flex items-baseline gap-2"><span className="text-[2rem] leading-tight tabular-nums" style={{ color: C.text, fontWeight: 300 }}>{revenue ? `${percent((services[0]?.[1].sum ?? 0) / revenue, lang)}` : '—'}</span><span className="truncate text-[11px]" style={{ color: C.muted }}>{serviceRows[0]?.label}</span></p>
                <Lines rows={serviceRows} show={fmt} color={P.sage} empty={t('Bu dönemde yerleşme yok.', 'No placements in this period.')} />
              </Panel>
            )}
            <Panel title={t('Talep edilen hizmetler', 'Services requested')} icon={<Briefcase size={15} color={ink(P.sand)} />} side={t(`${periodOrders.length} talep`, `${periodOrders.length} orders`)}>
              <Lines rows={named(tally(periodOrders.map(o => o.service)), lookups.services)} color={P.sand} empty={t('Bu dönemde talep yok.', 'No orders in this period.')} />
            </Panel>
            <Panel title={t('Taleplerdeki aday durumları', 'Applicants in orders')} icon={<Users size={15} color={ink(P.teal)} />} side={t(`${rcs.length} aday`, `${rcs.length} applicants`)}>
              <Trio items={[[t('Bekleyen', 'Waiting'), groupCount('wait')], [t('Olumlu', 'Positive'), groupCount('good')], [t('Düşen', 'Dropped'), groupCount('bad')]]} />
              {groupCount('left') > 0 && <p className="mt-2 text-xs" style={{ color: C.muted }}>{t('Yerleşme sonrası ayrılan', 'Left after placement')}: <span className="tabular-nums" style={{ color: C.text }}>{groupCount('left')}</span></p>}
              <div className="mt-3"><Segments rows={rcRows()} /></div>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                {rcRows().filter(r => r.value > 0).map(r => (
                  <p key={r.label} className="flex items-center gap-1.5"><span className="size-1.5 shrink-0 rounded-full" style={{ background: r.color }} /><span className="min-w-0 flex-1 truncate" style={{ color: C.muted }} title={r.label}>{r.label}</span><span className="text-[15px] leading-tight tabular-nums" style={{ color: C.text, fontWeight: 300 }}>{r.value}</span></p>
                ))}
              </div>
              <p className="mt-auto pt-3 text-[11px]" style={{ color: C.muted }}>{t(`Şu an cevap bekleyen: ${waitingReply} aday`, `Awaiting reply right now: ${waitingReply} applicants`)}</p>
            </Panel>
          </div>

          {/* ── Kaynaklar ve uyruk ── */}
          <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Panel tone={P.blue} title={t("Web'den gelenler", 'From the website')} icon={<Globe size={15} color={ink(P.blue)} />} side={inPeriod}>
              <div className="space-y-5">
                {web.map(w => (
                  <Link key={w.title} href={w.href} className="block hover:opacity-85">
                    <p className="flex items-baseline justify-between text-xs" style={{ color: C.text }}>{w.title}<span><span className="text-[1.7rem] leading-none tabular-nums" style={{ fontWeight: 300 }}>{w.all}</span> <span className="text-[11px]" style={{ color: C.muted }}>{t('geldi', 'received')}</span></span></p>
                    {([[w.added, w.addedLabel], [w.won, t('yerleşti', 'placed')]] as const).map(([n, l]) => (
                      <div key={l} className="mt-2">
                        <p className="flex items-baseline justify-between text-xs" style={{ color: C.muted }}>{l}<span><span className="text-[17px] leading-none tabular-nums" style={{ color: C.text, fontWeight: 300 }}>{n}</span><span className="inline-block w-8 text-right text-[11px]">{percent(w.all ? n / w.all : 0, lang)}</span></span></p>
                        <div className="mt-1.5 h-1 rounded-full" style={{ background: 'color-mix(in srgb, var(--tx) 13%, transparent)' }}><div className="h-full rounded-full" style={{ width: `${w.all ? n / w.all * 100 : 0}%`, background: w.color }} /></div>
                      </div>
                    ))}
                  </Link>
                ))}
              </div>
            </Panel>
            <Panel title={t('Müşteri nereden geldi?', 'Where clients came from')} icon={<Megaphone size={15} color={ink(P.peach)} />} side={newEmployers.length}>
              <Lines rows={named(tally(newEmployers.map(e => e.source)), lookups.sources, n => placedNote(newEmployers.filter(e => (e.source?.trim() || '') === n && wonBy.has(e.id)).length))} color={P.peach} empty={t('Bu dönemde yeni müşteri yok.', 'No new clients in this period.')} />
            </Panel>
            <Panel title={t('Aday nereden geldi?', 'Where applicants came from')} icon={<Megaphone size={15} color={ink(P.teal)} />} side={newCands.length}>
              <Lines rows={named(tally(newCands.map(c => c.source)), lookups.sources, n => placedNote(newCands.filter(c => (c.source?.trim() || '') === n && placedCands.has(c.id)).length))} color={P.teal} empty={t('Bu dönemde yeni aday yok.', 'No new applicants in this period.')} />
              {newCands.some(c => !c.source?.trim()) && <Link href="/dashboard/candidates#kaynak-yok" className="mt-3 inline-flex items-center gap-1 text-[11px] hover:underline" style={{ color: ink(P.peach) }}>{t('Kaynağı girilmemiş adayları aç', 'Open applicants without a source')} <ArrowRight size={12} /></Link>}
              <div className="mt-auto pt-5">
                <p className="mb-2 flex items-center gap-2 text-[13px] font-normal" style={{ color: C.text }}><Bell size={15} color={ink(P.rose)} />{t('Yaklaşan alarmlar', 'Upcoming alerts')}</p>
                {!alerts.length ? <p className="text-xs" style={{ color: C.muted }}>{t('3 gün içinde alarm yok.', 'No alerts in the next 3 days.')}</p>
                  : <ul className="max-h-48 space-y-1 overflow-y-auto">{alerts.map(o => <Row key={o.id} href={`/dashboard/employers/${o.employer_id}#order-${o.id}`} title={o.employers?.full_name} value={o.alert_time?.slice(0, 5) ?? ''} note={fmtDate(o.alert_date)} />)}</ul>}
              </div>
            </Panel>
            <Panel title={t('Adayların uyruğu', 'Applicants by nationality')} icon={<Building2 size={15} color={ink(P.blue)} />} side={newCands.length}>
              <Lines rows={named(tally(newCands.map(c => c.origin_country)), lookups.countries)} color={P.blue} className="max-h-80 space-y-2.5 overflow-y-auto pr-1" empty={t('Bu dönemde yeni aday yok.', 'No new applicants in this period.')} />
            </Panel>
          </div>
        </>
      )}
    </div>
  )
}

function CardArrow({ href, label }: { href: string; label: string }) {
  return <Link href={href} className="overview-card-arrow" aria-label={label} title={label}>
    <ArrowUpRight size={15} aria-hidden="true" />
  </Link>
}

function MoneyCard({ href, icon, label, sub, value, tone, negative, children }: { tone: string; href: string; icon: ReactNode; label: string; sub: string; value: string; negative?: boolean; children: ReactNode }) {
  return (
    <Panel tone={tone}>
      <Link href={href} className="block min-w-0 hover:opacity-85">
        <p className="flex items-center gap-1.5 text-[13px] font-normal" style={{ color: C.text }}>{icon}{label}</p>
        <Figure color={negative ? 'var(--ink-late)' : undefined}>{value}</Figure>
        <p className="text-[11px]" style={{ color: negative ? 'var(--ink-late)' : C.muted }}>{sub}</p>
      </Link>
      {children}
    </Panel>
  )
}

/** Yan yana üç küçük sayı */
function Trio({ items }: { items: [label: string, value: number, href?: string][] }) {
  return (
    <dl className="grid grid-cols-3 gap-2 rounded-xl px-2.5 py-2" style={{ background: 'var(--bg2)' }}>
      {items.map(([label, value, href]) => {
        const body = <><dt className="truncate text-[11px]" style={{ color: C.muted }} title={label}>{label}</dt><dd className="text-xl leading-tight tabular-nums" style={{ color: C.text, fontWeight: 300 }}>{value}</dd></>
        return href ? <Link key={label} href={href} className="min-w-0 hover:opacity-80">{body}</Link> : <div key={label} className="min-w-0">{body}</div>
      })}
    </dl>
  )
}

function Row({ href, title, sub, value, note, tone, noteTone, glass }: { href: string; title?: string | null; sub?: string | null; value: string; note?: string; tone?: string; noteTone?: string; glass?: boolean }) {
  return (
    <li>
      <Link href={href} className={`flex items-center gap-3 py-1.5 ${glass ? 'overview-debtor-row px-0.5' : 'rounded-xl px-3 hover:bg-orange-50'}`} style={glass ? undefined : { background: 'var(--bg2)' }}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px]" style={{ color: C.text }}>{title ?? '—'}</span>
          {sub && <span className="block truncate text-[11px]" style={{ color: glass ? undefined : C.muted, opacity: glass ? 0.85 : 1 }}>{sub}</span>}
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-lg leading-tight tabular-nums" style={{ color: tone ?? (glass ? 'var(--ink-owe)' : C.text), fontWeight: 300 }}>{value}</span>
          {note && <span className="block text-[11px] tabular-nums" style={{ color: noteTone ?? (glass ? undefined : C.muted) }}>{note}</span>}
        </span>
      </Link>
    </li>
  )
}
