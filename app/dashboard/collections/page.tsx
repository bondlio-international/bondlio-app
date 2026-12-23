'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, ChevronsUpDown, Circle, Wallet, Building2, CalendarRange, Handshake, Hourglass, ListChecks } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { useLang } from '@/lib/LangContext'
import { useRates } from '@/lib/useRates'
import { rangeOf, inRange, type PeriodKind } from '@/lib/period'
import { PeriodPicker } from '@/components/PeriodPicker'
import { askConfirm, notify } from '@/components/Dialogs'
import { payCommission } from '@/components/CommissionPay'
import { gcalSyncSoon } from '@/lib/gcal-client'
import { C, TINT, tx, Tip, Pill, fmtDate, fmtMoney, daysUntil } from '@/components/ui'

type M = {
  id: number; employer_id: number | null; candidate_id: number | null; start_date: string | null; is_active: boolean | null
  bondlio_fee: number | null; fee_currency: string | null; fee_waived_amount: number | null
  employer_agent_id: number | null; employer_agent_rate: number | null; employer_agent_paid: boolean | null
  candidate_agent_id: number | null; candidate_agent_rate: number | null; candidate_agent_paid: boolean | null
  employers: { full_name: string } | null; candidates: { full_name: string } | null
}
type I = { id: number; match_id: number; seq: number; amount: number; currency: string; fee_equiv: number | null; due_date: string | null; paid: boolean; paid_date: string | null; account: string | null }
type Tab = 'employer' | 'installments' | 'monthly' | 'agents'
type InstFilter = 'late' | 'week' | 'open' | 'paid' | 'all'

const month = (d: string | null) => (d ? d.slice(0, 7) : '—')

export default function CollectionsPage() {
  const supabase = createClient()
  const { lookups } = useLookups()
  const { lang } = useLang()
  const [matches, setMatches] = useState<M[]>([])
  const [inst, setInst] = useState<I[]>([])
  const [agents, setAgents] = useState<Map<number, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('employer')
  const { bulletin, tryRate } = useRates()
  const [target, setTarget] = useState('TRY')   // toplam kartı bu para biriminde (kurla çevrilir)
  const [kind, setKind] = useState<PeriodKind>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [onlyOpen, setOnlyOpen] = useState(true)
  const [sort, setSort] = useState<Partial<Record<Tab, { key: string; dir: 1 | -1 }>>>({})   // her sekmenin kendi sıralaması
  const [instFilter, setInstFilter] = useState<InstFilter>('open')

  const load = useCallback(async () => {
    const [{ data: m }, { data: i }, { data: a }] = await Promise.all([
      supabase.from('matches').select('id, employer_id, candidate_id, start_date, is_active, bondlio_fee, fee_currency, fee_waived_amount, employer_agent_id, employer_agent_rate, employer_agent_paid, candidate_agent_id, candidate_agent_rate, candidate_agent_paid, employers(full_name), candidates(full_name)'),
      supabase.from('installments').select('id, match_id, seq, amount, currency, fee_equiv, due_date, paid, paid_date, account').order('due_date'),
      supabase.from('agents').select('id, full_name'),
    ])
    setMatches((m ?? []) as unknown as M[])
    setInst((i ?? []) as I[])
    setAgents(new Map((a ?? []).map(x => [x.id, x.full_name])))
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  // Dönem: yerleşmenin başlangıç tarihine göre (Aylık sekmesi: vade / ödeme tarihine göre)
  const range = rangeOf(kind, from, to)
  const rFrom = range.from, rTo = range.to
  const inR = useCallback((d: string | null | undefined) => inRange({ from: rFrom, to: rTo }, d), [rFrom, rTo])

  const currencyChoices = ['TRY', ...lookups.currencies.map(c => c.code ?? ''), ...(bulletin?.rates.map(r => r.currency) ?? [])]
    .filter((c, i, all) => c && all.indexOf(c) === i && tryRate(c) != null)

  const byMatch = useMemo(() => new Map(matches.map(m => [m.id, m])), [matches])
  const feeCurOf = (m?: M) => m?.fee_currency ?? 'USD'
  const eq = (i: I) => { const fc = feeCurOf(byMatch.get(i.match_id)); return Number(i.fee_equiv ?? (i.currency === fc ? i.amount : 0)) }

  // Yerleşme bazında bakiye
  const balances = useMemo(() => matches.filter(m => m.bondlio_fee).map(m => {
    const mi = inst.filter(i => i.match_id === m.id)
    const paid = mi.filter(i => i.paid).reduce((s, i) => s + eq(i), 0)
    const late = mi.filter(i => !i.paid && (daysUntil(i.due_date) ?? 0) < 0).reduce((s, i) => s + eq(i), 0)
    const thisMonth = mi.filter(i => !i.paid && month(i.due_date) === new Date().toISOString().slice(0, 7)).reduce((s, i) => s + eq(i), 0)
    return { m, cur: feeCurOf(m), fee: Number(m.bondlio_fee), paid, remaining: Number(m.bondlio_fee) - paid, late, thisMonth }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }).filter(b => inR(b.m.start_date)), [matches, inst, inR])

  const totals = useMemo(() => {
    const by = new Map<string, { fee: number; paid: number; remaining: number; late: number; thisMonth: number }>()
    for (const b of balances) {
      const g = by.get(b.cur) ?? { fee: 0, paid: 0, remaining: 0, late: 0, thisMonth: 0 }
      g.fee += b.fee; g.paid += b.paid; g.remaining += b.remaining; g.late += b.late; g.thisMonth += b.thisMonth
      by.set(b.cur, g)
    }
    return [...by.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [balances])

  // Tüm para birimlerinin toplamı, seçilen para biriminde
  const equiv = useMemo(() => {
    const missing = new Set<string>()
    const conv = (v: number, c: string) => {
      if (!v) return 0
      const a = tryRate(c), b = tryRate(target)
      if (a == null || b == null) { missing.add(a == null ? c : target); return 0 }
      return v * a / b
    }
    const sum = (k: 'fee' | 'paid' | 'remaining' | 'late' | 'thisMonth') => totals.reduce((s, [c, g]) => s + conv(g[k], c), 0)
    return { fee: sum('fee'), paid: sum('paid'), remaining: sum('remaining'), late: sum('late'), thisMonth: sum('thisMonth'), missing: [...missing] }
  }, [totals, target, tryRate])

  const paidPct = equiv.fee > 0 ? Math.round(equiv.paid / equiv.fee * 100) : 0
  const leftPct = equiv.fee > 0 ? 100 - paidPct : 0   // ikisi hep 100'e tamamlanır

  async function togglePaid(i: I) {
    const { error } = await supabase.from('installments').update({ paid: !i.paid, paid_date: !i.paid ? new Date().toISOString().slice(0, 10) : null }).eq('id', i.id)
    if (error) return notify(error.message)
    load(); gcalSyncSoon()
  }
  async function toggleAgentPaid(r: { m: M; side: 'employer' | 'candidate'; agent: string; agentId: number; share: number; cur: string }) {
    const { m, side } = r
    const f = `${side}_agent_paid` as const
    if (!m[f]) {
      const about = [m.employers?.full_name, m.candidates?.full_name].filter(Boolean).join(' → ')
      if (await payCommission({ matchId: m.id, side, agentId: r.agentId, agentName: r.agent, amount: r.share, currency: r.cur, about })) load()
      return
    }
    if (!await askConfirm(tx(lang, 'Ödeme işareti kaldırılsın mı? Giderlere yazılmış ödeme kaydı silinmez; gerekirse Giderler sayfasından silin.', 'Mark as unpaid? The expense already recorded is kept; delete it on the Expenses page if needed.'))) return
    const { error } = await supabase.from('matches').update({ [f]: false }).eq('id', m.id)
    if (error) return notify(error.message)
    load()
  }

  const th = 'px-3 py-2.5 text-left text-xs font-semibold'
  const num = 'px-3 py-2 text-right whitespace-nowrap'
  const empLink = (m?: M) => m?.employer_id
    ? <Link href={`/dashboard/employers/${m.employer_id}`} className="font-medium hover:underline" style={{ color: C.text }}>{m.employers?.full_name ?? '—'}</Link>
    : '—'
  const selectSt = { background: C.bg, border: `1px solid ${C.border}`, color: C.text }

  // ----- sıralama: başlığa tıkla; tutarlar farklı para birimlerinde olsa da kurla karşılaştırılır -----
  const worth = (v: number, c: string) => v * (tryRate(c) ?? 1)
  const sh = (key: string, label: string, right = false) => {
    const s = sort[tab]?.key === key ? sort[tab] : undefined
    const Icon = !s ? ChevronsUpDown : s.dir === 1 ? ChevronUp : ChevronDown
    // İlk tıklama: metin A→Z, tutar büyükten küçüğe
    const next = s ? (-s.dir as 1 | -1) : right ? -1 : 1
    return (
      <th className={`${th} ${right ? 'text-right' : ''}`} aria-sort={!s ? 'none' : s.dir === 1 ? 'ascending' : 'descending'}>
        <button type="button" onClick={() => setSort(o => ({ ...o, [tab]: { key, dir: next } }))} className="inline-flex items-center gap-0.5 whitespace-nowrap hover:underline">
          {label} <Icon size={12} style={{ opacity: s ? 1 : 0.5 }} />
        </button>
      </th>
    )
  }
  const sortRows = <T,>(which: Tab, rows: T[], get: Record<string, (x: T) => string | number | null | undefined>) => {
    const s = sort[which]
    if (!s || !get[s.key]) return rows
    const g = get[s.key]
    return [...rows].sort((a, b) => {
      const x = g(a), y = g(b)
      const ex = x == null || x === '', ey = y == null || y === ''
      if (ex || ey) return Number(ex) - Number(ey)   // boşlar hep en altta
      return s.dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'tr'))
    })
  }

  // ----- tab contents -----
  const employerRows = useMemo(() => {
    const g = new Map<string, { empId: number | null; name: string; m: M; cur: string; fee: number; paid: number; remaining: number; late: number; n: number }>()
    for (const b of balances) {
      const k = `${b.m.employer_id}|${b.cur}`
      const x = g.get(k) ?? { empId: b.m.employer_id, name: b.m.employers?.full_name ?? '—', m: b.m, cur: b.cur, fee: 0, paid: 0, remaining: 0, late: 0, n: 0 }
      x.fee += b.fee; x.paid += b.paid; x.remaining += b.remaining; x.late += b.late; x.n++
      g.set(k, x)
    }
    return [...g.values()].filter(x => !onlyOpen || x.remaining > 0.004).sort((a, b) => b.late - a.late || b.remaining - a.remaining)
  }, [balances, onlyOpen])

  const instRows = useMemo(() => inst.filter(i => {
    const m = byMatch.get(i.match_id)
    if (!m || !inR(m.start_date)) return false
    const d = daysUntil(i.due_date)
    switch (instFilter) {
      case 'late': return !i.paid && d != null && d < 0
      case 'week': return !i.paid && d != null && d >= 0 && d <= 7
      case 'open': return !i.paid
      case 'paid': return i.paid
      default: return true
    }
     
  }).sort((a, b) => (instFilter === 'paid' ? (b.paid_date ?? '').localeCompare(a.paid_date ?? '') : (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))), [inst, instFilter, inR, byMatch])

  const monthly = useMemo(() => {
    const g = new Map<string, { m: string; cur: string; due: number; collected: number }>()
    for (const i of inst) {
      const c = feeCurOf(byMatch.get(i.match_id))
      const kDue = `${month(i.due_date)}|${c}`
      if (inR(i.due_date)) {
        const a = g.get(kDue) ?? { m: month(i.due_date), cur: c, due: 0, collected: 0 }
        a.due += eq(i); g.set(kDue, a)
      }
      if (i.paid && inR(i.paid_date ?? i.due_date)) {
        const kPaid = `${month(i.paid_date ?? i.due_date)}|${c}`
        const b = g.get(kPaid) ?? { m: month(i.paid_date ?? i.due_date), cur: c, due: 0, collected: 0 }
        b.collected += eq(i); g.set(kPaid, b)
      }
    }
    return [...g.values()].sort((a, b) => b.m.localeCompare(a.m) || a.cur.localeCompare(b.cur))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inst, inR, byMatch])

  const agentRows = useMemo(() => matches.flatMap(m => (['employer', 'candidate'] as const).map(side => {
    const id = m[`${side}_agent_id`]; const rate = Number(m[`${side}_agent_rate`] ?? 0)
    const paid = !!m[`${side}_agent_paid`]
    if (m.fee_waived_amount != null && !paid) return null
    const commissionBase = Number(m.bondlio_fee ?? 0) + Number(m.fee_waived_amount ?? 0)
    if (!id || !rate || !commissionBase) return null
    if (!inR(m.start_date)) return null
    return { m, side, agent: agents.get(id) ?? `#${id}`, agentId: id, rate, share: Math.round(commissionBase * rate) / 100, cur: feeCurOf(m), paid }
     
  })).filter(Boolean) as { m: M; side: 'employer' | 'candidate'; agent: string; agentId: number; rate: number; share: number; cur: string; paid: boolean }[], [matches, agents, inR])

  const agentTotals = useMemo(() => {
    const g = new Map<string, { agent: string; cur: string; owed: number; paid: number }>()
    for (const r of agentRows) {
      const k = `${r.agentId}|${r.cur}`
      const x = g.get(k) ?? { agent: r.agent, cur: r.cur, owed: 0, paid: 0 }
      if (r.paid) x.paid += r.share; else x.owed += r.share
      g.set(k, x)
    }
    return [...g.values()].sort((a, b) => b.owed - a.owed)
  }, [agentRows])

  const tabs: { key: Tab; label: string; icon: typeof Wallet }[] = [
    { key: 'employer', label: tx(lang, 'İşverene göre', 'By employer'), icon: Building2 },
    { key: 'installments', label: tx(lang, 'Taksitler', 'Instalments'), icon: ListChecks },
    { key: 'monthly', label: tx(lang, 'Aylık', 'Monthly'), icon: CalendarRange },
    { key: 'agents', label: tx(lang, 'Aracı komisyonları', 'Agent commissions'), icon: Handshake },
  ]

  return (
    <div className="space-y-3">
      {/* başlık + filtreler */}
      <div className="bg-white rounded-2xl px-4 py-3 flex flex-wrap items-center gap-3" style={{ border: `1px solid ${C.border}` }}>
        <h2 className="text-lg font-bold" style={{ color: C.text }}>{tx(lang, 'Tahsilat', 'Collections')}</h2>
        <PeriodPicker kind={kind} setKind={setKind} from={from} setFrom={setFrom} to={to} setTo={setTo} range={range} lang={lang} />
        <span className="flex-1" />
        {/* kartlardaki büyük rakamların para birimi */}
        <label className="flex items-center gap-2 text-xs" style={{ color: C.muted }}>
          <span className="text-right leading-tight">
            {tx(lang, 'Toplamlar', 'Totals in')}
            <span className="block text-[10px]">{bulletin ? tx(lang, `TCMB kuru · ${fmtDate(bulletin.date)}`, `CBRT rate · ${fmtDate(bulletin.date)}`) : tx(lang, 'Admin → Kurlar', 'Admin → Rates')}</span>
          </span>
          <select value={target} onChange={e => setTarget(e.target.value)} aria-label={tx(lang, 'Para birimi', 'Currency')}
            className="px-2 py-1.5 rounded-lg text-sm font-semibold outline-none bg-white" style={selectSt}>
            {currencyChoices.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>

      {loading ? <p className="p-8 text-center text-sm" style={{ color: C.muted }}>{tx(lang, 'Yükleniyor...', 'Loading...')}</p> : (
        <>
          {/* her kart tek soruya cevap verir: üstte toplam (seçilen para biriminde), altta para birimi bazında gerçek tutarlar */}
          {totals.length > 0 && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {([
                { k: 'fee', label: tx(lang, 'Toplam ücret', 'Total fees'), hint: tx(lang, 'Anlaşılan ücretler', 'Agreed fees'), color: C.text, icon: Wallet },
                { k: 'paid', label: tx(lang, 'Tahsil edilen', 'Collected'), hint: tx(lang, `Alınan oran: %${paidPct}`, `${paidPct}% of fees received`), color: C.green, icon: CheckCircle2, bar: paidPct },
                { k: 'remaining', label: tx(lang, 'Kalan', 'To collect'), hint: tx(lang, `Kalan oran: %${leftPct}`, `${leftPct}% of fees still due`), color: '#e1a086', icon: Hourglass, bar: leftPct },
                { k: 'thisMonth', label: tx(lang, 'Bu ay vadeli', 'Due this month'), hint: tx(lang, 'Bu ay ödenmesi gereken', 'Should be paid this month'), color: C.amber, icon: CalendarRange },
                { k: 'late', label: tx(lang, 'Gecikmiş', 'Overdue'), hint: tx(lang, 'Vadesi geçti, ödenmedi', 'Past due, not paid'), color: C.red, icon: AlertTriangle },
              ] as const).map(x => (
                <SumCard key={x.k} label={x.label} hint={x.hint} color={x.color} icon={x.icon} bar={'bar' in x ? x.bar : undefined}
                  className={x.k === 'fee' ? 'col-span-2 lg:col-span-1' : ''} total={equiv[x.k]} cur={target}
                  parts={totals.map(([c, g]) => [c, g[x.k]])} />
              ))}
            </div>
          )}
          {equiv.missing.length > 0 && (
            <p className="inline-flex items-center gap-1 text-[11px]" style={{ color: C.amber }}>
              <AlertTriangle size={12} /> {tx(lang, `Kur bulunamadı, toplama katılmadı: ${equiv.missing.join(', ')}`, `No rate, left out: ${equiv.missing.join(', ')}`)}
            </p>
          )}

          {/* sekmeler */}
          <div className="flex flex-wrap gap-1 bg-white rounded-2xl p-1.5" style={{ border: `1px solid ${C.border}` }}>
            {tabs.map(t => (
              <button key={t.key} onClick={() => setTab(t.key)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium"
                style={tab === t.key ? { background: C.brand, color: '#fff' } : { color: 'var(--muted2)' }}>
                <t.icon size={14} /> {t.label}
              </button>
            ))}
          </div>

          {tab === 'employer' && (
            <div className="bg-white rounded-2xl overflow-x-auto" style={{ border: `1px solid ${C.border}` }}>
              <div className="px-3 py-2"><label className="inline-flex items-center gap-2 text-xs" style={{ color: C.text }}>
                <input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} /> {tx(lang, 'Sadece kalanı olanlar', 'Only with balance')}
              </label></div>
              <table className="w-full text-sm">
                <thead><tr style={{ background: TINT.income, color: '#8bb29a' }}>
                  {sh('name', tx(lang, 'İşveren', 'Employer'))}{sh('cur', tx(lang, 'Para b.', 'Cur.'))}
                  {sh('fee', tx(lang, 'Ücret', 'Fee'), true)}{sh('paid', tx(lang, 'Tahsil', 'Collected'), true)}
                  {sh('remaining', tx(lang, 'Kalan', 'Remaining'), true)}{sh('late', tx(lang, 'Gecikmiş', 'Overdue'), true)}
                </tr></thead>
                <tbody>
                  {employerRows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-xs" style={{ color: C.muted }}>{tx(lang, 'Kalan bakiye yok', 'Nothing to collect')}</td></tr>}
                  {sortRows('employer', employerRows, {
                    name: x => x.name, cur: x => x.cur, fee: x => worth(x.fee, x.cur), paid: x => worth(x.paid, x.cur), remaining: x => worth(x.remaining, x.cur), late: x => worth(x.late, x.cur),
                  }).map(r => (
                    <tr key={`${r.empId}|${r.cur}`} style={{ borderTop: '1px solid var(--line2)' }}>
                      <td className="px-3 py-2">{empLink(r.m)} {r.n > 1 && <span className="text-xs" style={{ color: C.muted }}>({r.n} {tx(lang, 'yerleşme', 'placements')})</span>}</td>
                      <td className="px-3 py-2">{r.cur}</td>
                      <td className={num}>{fmtMoney(r.fee, r.cur)}</td>
                      <td className={num} style={{ color: C.green }}>{fmtMoney(r.paid, r.cur)}</td>
                      <td className={`${num} font-semibold`} style={{ color: r.remaining > 0 ? '#e1a086' : undefined }}>{fmtMoney(r.remaining, r.cur)}</td>
                      <td className={num} style={{ color: r.late > 0 ? C.red : C.faint }}>{r.late > 0 ? fmtMoney(r.late, r.cur) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'installments' && (
            <div className="bg-white rounded-2xl overflow-x-auto" style={{ border: `1px solid ${C.border}` }}>
              <div className="px-3 py-2 flex flex-wrap gap-1">
                {([['open', tx(lang, 'Bekleyen', 'Open'), C.text], ['late', tx(lang, 'Gecikmiş', 'Overdue'), C.red], ['week', tx(lang, '7 gün içinde', 'Next 7 days'), '#D97706'], ['paid', tx(lang, 'Ödenen', 'Paid'), C.green], ['all', tx(lang, 'Tümü', 'All'), C.muted]] as const).map(([k, label, color]) => (
                  <button key={k} onClick={() => setInstFilter(k)} className="px-2.5 py-1 rounded-full text-xs font-semibold"
                    style={instFilter === k ? { background: C.brand, color: '#fff' } : { background: C.bg, color }}>{label}</button>
                ))}
              </div>
              <table className="w-full text-sm">
                <thead><tr style={{ background: TINT.income, color: '#8bb29a' }}>
                  <th className={th} />{sh('due', tx(lang, 'Vade', 'Due'))}{sh('emp', tx(lang, 'İşveren', 'Employer'))}
                  {sh('cand', tx(lang, 'Aday', 'Applicant'))}{sh('amount', tx(lang, 'Tutar', 'Amount'), true)}
                  {sh('status', tx(lang, 'Durum', 'Status'))}{sh('account', tx(lang, 'Hesap', 'Account'))}
                </tr></thead>
                <tbody>
                  {instRows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-xs" style={{ color: C.muted }}>{tx(lang, 'Kayıt yok.', 'Nothing here.')}</td></tr>}
                  {sortRows('installments', instRows, {
                    due: x => x.due_date, emp: x => byMatch.get(x.match_id)?.employers?.full_name, cand: x => byMatch.get(x.match_id)?.candidates?.full_name,
                    amount: x => worth(Number(x.amount), x.currency), status: x => (x.paid ? 1e6 : daysUntil(x.due_date)), account: x => x.account,
                  }).map(i => {
                    const m = byMatch.get(i.match_id)
                    const d = daysUntil(i.due_date)
                    const late = !i.paid && d != null && d < 0
                    return (
                      <tr key={i.id} style={{ borderTop: '1px solid var(--line2)', background: late ? 'rgba(255,247,247,0.13)' : undefined }}>
                        <td className="px-3 py-2">
                          {m?.fee_waived_amount != null ? <CheckCircle2 size={15} color={C.green} /> : <Tip label={i.paid ? tx(lang, 'Ödendi — tıkla: geri al', 'Paid — click to undo') : tx(lang, 'Tıkla: ödendi', 'Click: paid')}>
                            <button onClick={() => togglePaid(i)}>{i.paid ? <CheckCircle2 size={15} color={C.green} /> : <Circle size={15} color={late ? C.red : C.muted} />}</button>
                          </Tip>}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">{fmtDate(i.due_date) || '—'}</td>
                        <td className="px-3 py-2">{empLink(m)}</td>
                        <td className="px-3 py-2 text-xs" style={{ color: C.muted }}>{m?.candidates?.full_name ?? '—'} · {i.seq}.</td>
                        <td className={`${num} font-semibold`}>{fmtMoney(i.amount, i.currency)}</td>
                        <td className="px-3 py-2">
                          {i.paid ? <Pill color={C.green}>{tx(lang, 'Ödendi', 'Paid')} {fmtDate(i.paid_date)}</Pill>
                            : late ? <Pill color={C.red}>{tx(lang, `${-d!} gün gecikti`, `${-d!} days late`)}</Pill>
                              : <Pill color="#D97706">{d === 0 ? tx(lang, 'Bugün', 'Today') : tx(lang, `${d} gün`, `${d} days`)}</Pill>}
                        </td>
                        <td className="px-3 py-2 text-xs" style={{ color: C.muted }}>{i.account ?? ''}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'monthly' && (
            <div className="bg-white rounded-2xl overflow-x-auto" style={{ border: `1px solid ${C.border}` }}>
              <table className="w-full text-sm">
                <thead><tr style={{ background: TINT.income, color: '#8bb29a' }}>
                  {sh('m', tx(lang, 'Ay', 'Month'))}{sh('cur', tx(lang, 'Para b.', 'Cur.'))}
                  {sh('due', tx(lang, 'Vadesi gelen', 'Scheduled'), true)}{sh('collected', tx(lang, 'Tahsil edilen', 'Collected'), true)}
                </tr></thead>
                <tbody>
                  {sortRows('monthly', monthly, {
                    m: x => x.m, cur: x => x.cur, due: x => worth(x.due, x.cur), collected: x => worth(x.collected, x.cur),
                  }).map(r => (
                    <tr key={`${r.m}|${r.cur}`} style={{ borderTop: '1px solid var(--line2)' }}>
                      <td className="px-3 py-2 font-medium">{r.m}</td><td className="px-3 py-2">{r.cur}</td>
                      <td className={num}>{fmtMoney(r.due, r.cur)}</td>
                      <td className={`${num} font-semibold`} style={{ color: C.green }}>{r.collected ? fmtMoney(r.collected, r.cur) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'agents' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {agentTotals.map(a => (
                  <div key={`${a.agent}|${a.cur}`} className="bg-white rounded-xl px-3 py-2" style={{ border: `1px solid ${C.border}` }}>
                    <p className="text-xs font-semibold" style={{ color: C.text }}><Handshake size={12} className="inline -mt-0.5" color="#c5aefb" /> {a.agent}</p>
                    <p className="text-xs"><span style={{ color: '#e1a086' }}>{tx(lang, 'Borç', 'Owed')} {fmtMoney(a.owed, a.cur)}</span> · <span style={{ color: C.green }}>{tx(lang, 'Ödendi', 'Paid')} {fmtMoney(a.paid, a.cur)}</span></p>
                  </div>
                ))}
              </div>
              <div className="bg-white rounded-2xl overflow-x-auto" style={{ border: `1px solid ${C.border}` }}>
                <table className="w-full text-sm">
                  <thead><tr style={{ background: TINT.agents, color: '#ad90db' }}>
                    <th className={th} />{sh('agent', tx(lang, 'Aracı', 'Agent'))}{sh('side', tx(lang, 'Taraf', 'Side'))}
                    {sh('emp', tx(lang, 'İşveren', 'Employer'))}{sh('cand', tx(lang, 'Aday', 'Applicant'))}
                    {sh('rate', tx(lang, 'Oran', 'Rate'), true)}{sh('share', tx(lang, 'Komisyon', 'Commission'), true)}
                  </tr></thead>
                  <tbody>
                    {sortRows('agents', [...agentRows].sort((a, b) => Number(a.paid) - Number(b.paid)), {
                      agent: x => x.agent, side: x => x.side, emp: x => x.m.employers?.full_name, cand: x => x.m.candidates?.full_name, rate: x => x.rate, share: x => worth(x.share, x.cur),
                    }).map(r => (
                      <tr key={`${r.m.id}|${r.side}`} style={{ borderTop: '1px solid var(--line2)' }}>
                        <td className="px-3 py-2">
                          <Tip label={r.paid ? tx(lang, 'Ödendi — tıkla: geri al', 'Paid — click to undo') : tx(lang, 'Tıkla: aracıya ödendi', 'Click: paid to agent')}>
                            <button onClick={() => toggleAgentPaid(r)}>{r.paid ? <CheckCircle2 size={15} color={C.green} /> : <Circle size={15} color="#e1a086" />}</button>
                          </Tip>
                        </td>
                        <td className="px-3 py-2 font-medium">{r.agent}</td>
                        <td className="px-3 py-2 text-xs" style={{ color: C.muted }}>{r.side === 'employer' ? tx(lang, 'İşveren tarafı', 'Employer side') : tx(lang, 'Aday tarafı', 'Applicant side')}</td>
                        <td className="px-3 py-2">{empLink(r.m)}</td>
                        <td className="px-3 py-2 text-xs" style={{ color: C.muted }}>{r.m.candidates?.full_name ?? '—'}</td>
                        <td className={num}>%{r.rate}</td>
                        <td className={`${num} font-semibold`} style={{ color: r.paid ? C.green : '#e1a086' }}>{fmtMoney(r.share, r.cur)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// Her para biriminin kendi tonu; temanın yazı rengiyle karışır, iki temada da okunur
const CUR_TONE: Record<string, string> = { USD: '#38BDF8', EUR: '#A78BFA', GBP: '#F472B6', AED: '#2DD4BF' }
const curTone = (c: string) => (CUR_TONE[c] ? `color-mix(in srgb, ${CUR_TONE[c]} 75%, var(--tx))` : 'var(--muted2)')

/** Tek bir soruya cevap veren özet kartı: büyük rakam = toplam, altında her para biriminin kendi tutarı. */
function SumCard({ label, hint, color, icon: Icon, total, cur, parts, bar, className }: {
  label: string; hint: string; color: string; icon: typeof Wallet; total: number; cur: string
  parts: [string, number][]; bar?: number; className?: string
}) {
  const some = parts.filter(([, n]) => Math.abs(n) > 0.004)
  return (
    <div className={`bg-white rounded-2xl p-3 min-w-0 ${className ?? ''}`} style={{ border: `1px solid ${C.border}` }}>
      <p className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: C.text }}><Icon size={14} color={color} /> {label}</p>
      <p className="mt-1.5 text-base xl:text-lg font-bold tabular-nums whitespace-nowrap" style={{ color: some.length ? color : C.muted }}>{fmtMoney(Math.round(total), cur)}</p>
      <p className="text-[11px]" style={{ color: C.muted }}>{hint}</p>
      {bar != null && (
        <div className="mt-1.5 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--line)' }}>
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, bar))}%`, background: color }} />
        </div>
      )}
      {/* tek para birimi varsa ve toplam da aynı birimdeyse tekrar yazmaya gerek yok */}
      {some.length > 0 && !(some.length === 1 && some[0][0] === cur) && (
        <div className="mt-2 pt-2 space-y-0.5" style={{ borderTop: `1px solid ${C.border}` }}>
          {some.map(([c, n]) => (
            <p key={c} className="text-xs tabular-nums whitespace-nowrap font-medium" style={{ color: curTone(c) }}>{fmtMoney(Math.round(n * 100) / 100, c)}</p>
          ))}
        </div>
      )}
    </div>
  )
}
