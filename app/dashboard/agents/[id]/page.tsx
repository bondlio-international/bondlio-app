'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePageName } from '@/lib/page-title'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft, Pencil, Phone, Mail, MapPin, ClipboardList, UserCheck, Wallet, StickyNote,
  Building2, User, CheckCircle2, Percent, Receipt, Printer,
} from 'lucide-react'
import { WhatsAppIcon } from '@/components/WhatsAppIcon'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { useLang } from '@/lib/LangContext'
import { showName } from '@/lib/i18n'
import { AgentModal, type Agent } from '@/components/AgentForm'
import { askConfirm, notify } from '@/components/Dialogs'
import { payCommission } from '@/components/MoneyDialog'
import { DebtBox, StatCards, partsText, placedCounts } from '@/components/DebtBox'
import { FUNNEL, FUNNEL_LOST } from '@/components/JobCard'
import { sumParts } from '@/components/MoneyTable'
import { openMoney } from '@/components/MoneyDialog'
import { agentCommissions, cents, clientLeft, commissionEarned, hasCommissionPayment } from '@/lib/money'
import { Initials, C, TINT, tx, Card, Pill, StageProgress, Tip, BlacklistMark, fmtDate, fmtMoney, REQ_DONE, REQ_LOST, isOpenRequest } from '@/components/ui'

type Side = 'employer' | 'candidate'
type Order = {
  id: number; employer_id: number; stage: string | null; service: string | null; work_type: string | null; city: string | null
  max_salary: number | null; salary_currency: string | null; is_active: boolean | null; created_at: string
  employer_agent_id: number | null; candidate_agent_id: number | null
  employers: { id: number; full_name: string; blacklist: boolean | null } | null
}
type Placement = {
  id: number; employer_id: number | null; candidate_id: number | null; request_id: number | null
  start_date: string | null; end_date: string | null; status: string | null; is_active: boolean | null; service_type: string | null
  bondlio_fee: number | null; fee_currency: string | null; fee_waived_amount: number | null
  employer_agent_id: number | null; employer_agent_rate: number | null; employer_agent_paid: boolean | null
  candidate_agent_id: number | null; candidate_agent_rate: number | null; candidate_agent_paid: boolean | null
  employers: { full_name: string } | null; candidates: { id: number; full_name: string } | null
}
type Expense = { id: number; amount: number | null; currency: string | null; expense_date: string | null; description: string | null; category: string | null; match_id: number | null; commission_side: Side | null; debt_amount: number | null }
type Tab = 'brought' | 'orders' | 'placements' | 'payments' | 'notes'
type Brought = { id: number; full_name: string; blacklist: boolean | null; city: string | null; origin_country?: string | null; availability?: string | null }

type Offer = { candidate_id: number; status: string; updated_at: string }
const NOT_OFFERED = 'Henüz önerilmedi'

/** Adayın son durumu: yerleştiyse Yerleşti, yoksa en son güncellenen talepteki durumu (aynı gün ise süren ve ileri olan). */
function stageOf(rows: Offer[], placed: boolean) {
  if (placed || rows.some(r => r.status === REQ_DONE)) return REQ_DONE
  const rank = (r: Offer) => (FUNNEL_LOST.includes(r.status) ? -100 : 0) + FUNNEL.findIndex(x => x.name === r.status)
  return [...rows].sort((a, b) => b.updated_at.localeCompare(a.updated_at) || rank(b) - rank(a))[0]?.status ?? NOT_OFFERED
}

export default function AgentCardPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const supabase = createClient()
  const { lookups } = useLookups()
  const { lang, canSeeMoney } = useLang()

  const [agent, setAgent] = useState<Agent | null>(null)
  usePageName(agent?.full_name)
  const [orders, setOrders] = useState<Order[]>([])
  const [placements, setPlacements] = useState<Placement[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [broughtEmp, setBroughtEmp] = useState<Brought[]>([])
  const [broughtCand, setBroughtCand] = useState<Brought[]>([])
  const [offers, setOffers] = useState<Offer[]>([])   // adaylarının taleplerdeki durumları
  const [stage, setStage] = useState('')              // seçilen aşama: aday listesini süzer
  const [loading, setLoading] = useState(true)
  const [clientPaid, setClientPaid] = useState<{ match_id: number; amount: number; currency: string; fee_equiv: number | null }[]>([])   // müşterilerden gelen ödemeler
  const [tab, setTab] = useState<Tab>('brought')
  const [editing, setEditing] = useState(false)

  const load = useCallback(async () => {
    const aid = Number(id)
    const either = `employer_agent_id.eq.${aid},candidate_agent_id.eq.${aid}`
    const [{ data: a }, { data: o }, { data: p }, { data: e }, { data: be }, { data: bc }, { data: sent }] = await Promise.all([
      supabase.from('agents').select('*').eq('id', aid).single(),
      supabase.from('requests').select('id, employer_id, stage, service, work_type, city, max_salary, salary_currency, is_active, created_at, employer_agent_id, candidate_agent_id, employers(id, full_name, blacklist)').or(either).order('created_at', { ascending: false }),
      supabase.from('matches').select('id, employer_id, candidate_id, request_id, start_date, end_date, status, is_active, service_type, bondlio_fee, fee_currency, fee_waived_amount, employer_agent_id, employer_agent_rate, employer_agent_paid, candidate_agent_id, candidate_agent_rate, candidate_agent_paid, employers(full_name), candidates(id, full_name)').or(either).order('start_date', { ascending: false }),
      // agent rolü için boş döner (RLS)
      supabase.from('expenses').select('id, amount, currency, expense_date, description, category, match_id, commission_side, debt_amount').eq('agent_id', aid).order('expense_date', { ascending: false }),
      supabase.from('employers').select('id, full_name, blacklist, city').eq('agent_id', aid).order('full_name'),
      supabase.from('candidates').select('id, full_name, blacklist, current_city, origin_country, availability').eq('agent_id', aid).order('full_name'),
      supabase.from('request_candidates').select('candidate_id, status, updated_at, candidates!inner(agent_id)').eq('candidates.agent_id', aid),
    ])
    // agent rolü için boş döner (RLS)
    const ids = (p ?? []).map(x => x.id)
    const { data: inst } = ids.length ? await supabase.from('installments').select('match_id, amount, currency, fee_equiv').eq('paid', true).in('match_id', ids) : { data: [] }
    setClientPaid(inst ?? [])
    setAgent(a as Agent | null)
    setOrders((o ?? []) as unknown as Order[])
    setPlacements((p ?? []) as unknown as Placement[])
    setExpenses((e ?? []) as Expense[])
    setBroughtEmp((be ?? []) as Brought[])
    setBroughtCand(((bc ?? []) as (Brought & { current_city: string | null })[]).map(c => ({ ...c, city: c.current_city })))
    setOffers((sent ?? []) as unknown as Offer[])
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])
  // Listede borcu görünen aracıya basınca (#odeme) komisyonlar açılır
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (window.location.hash === '#odeme') setTab('placements') }, [])

  const aid = Number(id)
  const commissions = useMemo(() => agentCommissions(placements, aid, expenses), [placements, aid, expenses])

  const totals = useMemo(() => {
    const by = new Map<string, { owed: number; paid: number }>()
    for (const c of commissions) {
      const g = by.get(c.cur) ?? { owed: 0, paid: 0 }
      g.paid += c.part; g.owed += c.share - c.part
      by.set(c.cur, g)
    }
    return [...by.entries()]
  }, [commissions])

  async function togglePaid(p: Placement, side: Side, cur: string) {
    const f = `${side}_agent_paid` as const
    if (!p[f]) {
      const about = [p.employers?.full_name, p.candidates?.full_name].filter(Boolean).join(' → ')
      if (agent && await payCommission({ matchId: p.id, side, agentName: agent.full_name, currency: cur, about, lang })) load()
      return
    }
    if (await hasCommissionPayment(p.id, side)) return notify(tx(lang, 'Bu komisyonun ödeme kaydı var. Geri almak için Giderler sayfasından ödemeyi silin.', 'This commission has a recorded payment. To undo it, delete the payment on the Expenses page.'))
    if (!await askConfirm(tx(lang, 'Ödeme işareti kaldırılsın mı? Giderlere yazılmış ödeme kaydı silinmez; gerekirse Giderler sayfasından silin.', 'Mark as unpaid? The expense already recorded is kept; delete it on the Expenses page if needed.'))) return
    const { error } = await supabase.from('matches').update({ [f]: false }).eq('id', p.id)
    if (error) return notify(error.message)
    load()
  }

  // Borç yalnız hakedişi doğmuş komisyonlardır; gerisi müşteri ödeyince doğar
  const dueOf = (c: (typeof commissions)[number]) => c.paid || !commissionEarned(c.p, clientPaid) ? 0 : cents(c.share - c.part)
  const open = commissions.map(c => ({ ...c, left: dueOf(c) })).filter(c => c.left > 0.004)
  const due = sumParts(open.map(c => [c.cur, c.left]))
  const waiting = sumParts(commissions.filter(c => !c.paid).map(c => [c.cur, cents(c.share - c.part - dueOf(c))]))
  async function pay() {
    const debts = open.map(c => ({
      key: `${c.p.id}-${c.side}`, label: [c.p.employers?.full_name, c.p.candidates?.full_name].filter(Boolean).join(' → '),
      remaining: c.left, currency: c.cur, matchId: c.p.id, side: c.side,
    }))
    if (await openMoney({ dir: 'out', debts, pick: debts.length === 1 ? debts[0].key : undefined })) load()
  }

  if (loading) return <div className="p-12 text-center text-gray-400">{tx(lang, 'Yükleniyor...', 'Loading...')}</div>
  if (!agent) return (
    <div className="p-12 text-center text-gray-400">
      {tx(lang, 'Aracı bulunamadı.', 'Agent not found.')} <Link href="/dashboard/agents" className="underline">{tx(lang, 'Listeye dön', 'Back to list')}</Link>
    </div>
  )

  const waPhone = agent.phone?.replace(/[^\d]/g, '')
  const placed = placedCounts(placements, aid)
  // Ücretinden vazgeçilen yerleşmenin komisyonu doğmaz; listede yine de görünür
  const lines = placements.flatMap(p => (['employer', 'candidate'] as Side[]).filter(side => p[`${side}_agent_id`] === aid)
    .map(side => ({ p, side, c: commissions.find(c => c.p.id === p.id && c.side === side) })))
  const openOrders = orders.filter(isOpenRequest).length
  const stages = new Map(broughtCand.map(c => [c.id, stageOf(offers.filter(o => o.candidate_id === c.id), placements.some(p => p.candidate_id === c.id))]))
  const stageCount = (name: string) => [...stages.values()].filter(x => x === name).length
  const stageList = [{ name: NOT_OFFERED, name_en: 'Not suggested yet', color: 'var(--muted2)' }, ...FUNNEL].map(x => ({ ...x, n: stageCount(x.name) })).filter(x => x.n > 0)
  const SideBadge = ({ side }: { side: Side }) => side === 'employer'
    ? <Pill color="#cd9a89"><Building2 size={11} className="inline -mt-0.5 mr-1" />{tx(lang, 'İşveren tarafı', 'Employer side')}</Pill>
    : <Pill color="#87bbb7"><User size={11} className="inline -mt-0.5 mr-1" />{tx(lang, 'Aday tarafı', 'Applicant side')}</Pill>
  const statusColor = (s: string | null) => lookups.matchStatus.find(x => x.name === s)?.color ?? C.muted

  const tabs: { key: Tab; label: string; icon: typeof ClipboardList; count: number; hidden?: boolean }[] = [
    { key: 'brought', label: tx(lang, 'Getirdikleri', 'Referred'), icon: UserCheck, count: broughtEmp.length + broughtCand.length },
    { key: 'placements', label: canSeeMoney ? tx(lang, 'Yerleşmeler & Komisyon', 'Placements & Commission') : tx(lang, 'Yerleşmeler', 'Placements'), icon: UserCheck, count: lines.length },
    { key: 'orders', label: tx(lang, 'Talepler', 'Orders'), icon: ClipboardList, count: orders.length },
    { key: 'payments', label: tx(lang, 'Yapılan ödemeler', 'Payments made'), icon: Receipt, count: expenses.length, hidden: !canSeeMoney },
    { key: 'notes', label: tx(lang, 'Notlar', 'Notes'), icon: StickyNote, count: agent.notes ? 1 : 0 },
  ]

  return (
    <div className="space-y-3">
      {/* ---------- Kimlik ---------- */}
      <div className="rounded-2xl overflow-hidden bg-white" style={{ border: `1px solid ${C.border}` }}>
        <div className="px-4 py-4 flex flex-wrap items-start gap-3" style={{ background: TINT.agents }}>
          <button onClick={() => router.push('/dashboard/agents')} className="p-1 mt-1.5 rounded-lg hover:bg-white/70" title={tx(lang, 'Geri', 'Back')}>
            <ArrowLeft size={18} color={C.text} />
          </button>
          <Initials name={agent.full_name} tone="purple" strong />
          <div className="flex-1 min-w-[220px]">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold" style={{ color: C.text }}>{agent.full_name}</h2>
              <Pill color={agent.active ? C.green : C.muted}>{agent.active ? tx(lang, 'Aktif', 'Active') : tx(lang, 'Pasif', 'Inactive')}</Pill>
              {agent.default_rate != null && (
                <Tip label={tx(lang, 'Varsayılan komisyon oranı', 'Default commission rate')}>
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-xs font-bold" style={{ background: 'var(--card)', color: '#b694ec' }}>
                    <Percent size={11} />{agent.default_rate}
                  </span>
                </Tip>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs mt-0.5" style={{ color: C.text }}>
              {agent.phone && <a href={`tel:${agent.phone}`} className="inline-flex items-center gap-1 hover:underline"><Phone size={12} color="#9dc1fb" /> {agent.phone}</a>}
              {waPhone && <a href={`https://wa.me/${waPhone}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline"><WhatsAppIcon size={12} /> WhatsApp</a>}
              {agent.email && <a href={`mailto:${agent.email}`} className="inline-flex items-center gap-1 hover:underline"><Mail size={12} color={C.brand} /> {agent.email}</a>}
              <span className="inline-flex items-center gap-1"><MapPin size={12} color={C.brand} />
                {[showName(agent.city, lookups.cities, lang), showName(agent.country, lookups.countries, lang)].filter(x => x && x !== '—').join(', ') || '—'}
              </span>
              {agent.nationality && <span style={{ color: C.muted }}>{showName(agent.nationality, lookups.nationalities, lang)}</span>}
            </div>
            <StatCards items={[
              { icon: User, color: '#5eead4', title: tx(lang, 'Adaylar', 'Applicants'), stats: [{ n: broughtCand.length, text: tx(lang, 'getirdi', 'referred') }, { n: stageCount(REQ_DONE), text: tx(lang, 'yerleşti', 'placed') }] },
              { icon: Building2, color: '#f08c5f', title: tx(lang, 'İşverenler', 'Employers'), stats: [{ n: broughtEmp.length, text: tx(lang, 'getirdi', 'referred') }, { n: placed.employers, text: tx(lang, 'yerleşti', 'placed') }] },
              { icon: ClipboardList, color: '#a78bfa', title: tx(lang, 'Talepler', 'Orders'), stats: [{ n: openOrders, text: tx(lang, 'açık', 'open') }, { n: orders.filter(o => o.stage === REQ_DONE).length, text: tx(lang, 'yerleşti', 'placed') }] },
            ]} />
            {stageList.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                  {stageList.map(x => (
                    <button key={x.name} type="button" aria-pressed={stage === x.name} onClick={() => { setStage(stage === x.name ? '' : x.name); setTab('brought') }}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] hover:opacity-80"
                      style={{ color: C.text, background: `color-mix(in srgb, ${x.color} ${stage === x.name ? 32 : 12}%, transparent)`, border: `1px solid color-mix(in srgb, ${x.color} ${stage === x.name ? 80 : 30}%, transparent)` }}>
                      <b className="text-[13px] tabular-nums">{x.n}</b> {lang === 'en' ? x.name_en : x.name}
                    </button>
                  ))}
                </div>
            )}
          </div>
          <div className="w-full sm:w-auto sm:ml-auto flex flex-col sm:items-end gap-2">
          <div className="flex flex-wrap sm:justify-end gap-2">
          <button onClick={() => setEditing(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium bg-white hover:opacity-90"
            style={{ border: `1px solid ${C.border}`, color: C.text }}>
            <Pencil size={13} /> {tx(lang, 'Düzenle', 'Edit')}
          </button>
          {canSeeMoney && (
            <Link href={`/rapor/araci/${id}`} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium bg-white hover:opacity-90" style={{ border: `1px solid ${C.border}`, color: C.text }}>
              <Printer size={13} /> {tx(lang, 'Bilgi Kartı', 'Info card')}
            </Link>
          )}
          {canSeeMoney && open.length > 0 && (
            <button onClick={pay} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold brand-btn hover:opacity-90">
              <Wallet size={14} /> {tx(lang, 'Ödeme Yap', 'Pay')}
            </button>
          )}
          </div>
          {canSeeMoney && commissions.length > 0 && (
            <DebtBox label={tx(lang, 'Aracı Hakedişi', 'Agent earnings due')} parts={due} clear={tx(lang, 'Ödenecek yok', 'Nothing due')} lines={[
              ...(waiting.length ? [{ label: tx(lang, 'Müşteri ödeyince doğacak', 'Due once client pays'), value: partsText(waiting), tone: 'wait' as const }] : []),
              ...(totals.some(([, g]) => g.paid > 0.004) ? [{ label: tx(lang, 'Bugüne kadar ödenen', 'Paid to date'), value: partsText(sumParts(totals.map(([c, g]) => [c, g.paid]))) }] : []),
              { label: tx(lang, 'Toplam komisyon', 'Total commission'), value: partsText(sumParts(commissions.map(c => [c.cur, c.share]))) || '0' },
            ]} />
          )}
          </div>
        </div>
      </div>

      {/* ---------- Sekmeler ---------- */}
      <div className="flex flex-wrap items-center gap-1 bg-white rounded-2xl p-1.5" style={{ border: `1px solid ${C.border}` }}>
        {tabs.filter(t => !t.hidden).map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium transition-colors ${tab === t.key ? 'brand-soft' : ''}`}
            style={tab === t.key ? undefined : { color: 'var(--muted2)' }}>
            <t.icon size={14} /> {t.label}
            {t.count > 0 && <span className="text-[11px] px-1.5 rounded-full" style={{ background: tab === t.key ? 'color-mix(in srgb, var(--brand) 25%, transparent)' : 'var(--line2)' }}>{t.count}</span>}
          </button>
        ))}
      </div>

      {/* ---------- Getirdikleri ---------- */}
      {tab === 'brought' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {([
            ['employers', tx(lang, 'İşverenler', 'Employers'), broughtEmp, TINT.employers, Building2, '#cd9a89'],
            ['candidates', tx(lang, 'Adaylar', 'Applicants'), stage ? broughtCand.filter(c => stages.get(c.id) === stage) : broughtCand, TINT.candidates, User, '#87bbb7'],
          ] as const).map(([path, title, list, tint, Icon, fg]) => (
            <Card key={path} title={<>{title} <span style={{ color: C.muted }}>({list.length})</span>{path === 'candidates' && stage && <button type="button" onClick={() => setStage('')} className="ml-2 text-xs font-medium underline underline-offset-2" style={{ color: C.muted }}>{tx(lang, 'Tümünü göster', 'Show all')}</button>}</>} icon={<Icon size={15} color={fg} />} tint={tint}>
              {list.length === 0 ? <p className="p-4 text-sm" style={{ color: C.muted }}>{tx(lang, 'Yok.', 'None.')}</p> : list.map(x => (
                <Link key={x.id} href={`/dashboard/${path}/${x.id}`} className="flex items-center gap-2 px-4 py-2.5 hover:bg-orange-50" style={{ borderTop: `1px solid ${C.border}` }}>
                  <BlacklistMark on={x.blacklist} lang={lang} size={13} />
                  <span className="text-sm font-medium flex-1" style={{ color: C.text }}>{x.full_name}</span>
                  <span className="text-xs" style={{ color: 'var(--muted2)' }}>
                    {[x.origin_country ? showName(x.origin_country, lookups.countries, lang) : null, x.city ? showName(x.city, lookups.cities, lang) : null].filter(Boolean).join(' · ')}
                  </span>
                  {x.availability && <Pill color={lookups.availability.find(a => a.name === x.availability)?.color ?? C.muted}>{showName(x.availability, lookups.availability, lang)}</Pill>}
                </Link>
              ))}
            </Card>
          ))}
        </div>
      )}

      {/* ---------- Yerleşmeler & komisyon ---------- */}
      {tab === 'placements' && (
        placements.length === 0
          ? <Card><p className="p-6 text-sm text-center" style={{ color: C.muted }}>{tx(lang, 'Bu aracının yerleşmesi yok.', 'No placements for this agent.')}</p></Card>
          : (
            <div className="bg-white rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
              {lines.map(({ p, side, c }) => (
                <div key={`${p.id}-${side}`} className="flex flex-wrap items-center gap-3 px-4 py-3" style={{ borderTop: `1px solid ${C.border}` }}>
                  <div className="flex-1 min-w-[220px]">
                    <p className="text-sm font-semibold flex flex-wrap items-center gap-1.5" style={{ color: C.text }}>
                      {p.employer_id ? <Link href={`/dashboard/employers/${p.employer_id}`} className="hover:underline">{p.employers?.full_name ?? '—'}</Link> : '—'}
                      <span style={{ color: C.muted }}>→</span>
                      {p.candidates ? <Link href={`/dashboard/candidates/${p.candidates.id}`} className="hover:underline">{p.candidates.full_name}</Link> : '—'}
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--muted2)' }}>
                      {[showName(p.service_type ?? '', lookups.services, lang), `${fmtDate(p.start_date) || '—'} → ${fmtDate(p.end_date) || '…'}`].filter(x => x && x !== '—').join(' · ')}
                    </p>
                  </div>
                  {canSeeMoney && !c && <Pill color={C.muted}>{tx(lang, 'Ücret alınmadı, komisyon yok', 'Fee waived, no commission')}</Pill>}
                  {canSeeMoney && c && !c.paid && (clientLeft(c.p, clientPaid) <= 0.05
                    ? <Pill color={C.green}>{tx(lang, 'Müşteri ödedi', 'Client paid')}</Pill>
                    : <Pill color={C.amber}>{tx(lang, `Müşteriden ${fmtMoney(clientLeft(c.p, clientPaid), c.cur)} bekliyoruz`, `Client still owes ${fmtMoney(clientLeft(c.p, clientPaid), c.cur)}`)}</Pill>)}
                  <SideBadge side={side} />
                  {p.status && <Pill color={statusColor(p.status)}>{showName(p.status, lookups.matchStatus, lang)}</Pill>}
                  {canSeeMoney && c && (
                    <>
                      <Tip label={`${tx(lang, 'Ücret', 'Fee')} ${fmtMoney(c.fee, c.cur)} × %${c.rate}`}>
                        <span className="text-sm font-bold min-w-[90px] text-right" style={{ color: c.paid ? C.green : dueOf(c) > 0.004 ? '#e1a086' : C.muted }}>{fmtMoney(c.paid ? c.share : cents(c.share - c.part), c.cur)}</span>
                      </Tip>
                      {c.paid ? (
                        <Tip label={tx(lang, 'Aracıya ödendi — tıkla: geri al', 'Paid to agent — click to undo')}>
                          <button onClick={() => togglePaid(c.p, c.side, c.cur)} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold" style={{ background: 'rgba(236,253,245,0.13)', color: C.green }}>
                            <CheckCircle2 size={13} /> {tx(lang, 'Ödendi', 'Paid')}
                          </button>
                        </Tip>
                      ) : dueOf(c) > 0.004 && (
                        <button onClick={() => togglePaid(c.p, c.side, c.cur)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold brand-btn">
                          <Wallet size={13} /> {tx(lang, 'Ödeme Yap', 'Pay')}
                        </button>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          )
      )}

      {/* ---------- Talepler ---------- */}
      {tab === 'orders' && (
        orders.length === 0
          ? <Card><p className="p-6 text-sm text-center" style={{ color: C.muted }}>{tx(lang, 'Bu aracının talebi yok.', 'No orders for this agent.')}</p></Card>
          : (
            <div className="bg-white rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
              {orders.map(o => (
                <div key={o.id} className="flex flex-wrap items-center gap-3 px-4 py-3" style={{ borderTop: `1px solid ${C.border}`, opacity: isOpenRequest(o) ? 1 : 0.75 }}>
                  <div className="flex-1 min-w-[200px]">
                    <p className="text-sm font-semibold flex items-center gap-1.5" style={{ color: C.text }}>
                      {o.employers ? <Link href={`/dashboard/employers/${o.employers.id}`} className="hover:underline">{o.employers.full_name}</Link> : '—'}
                      <BlacklistMark on={o.employers?.blacklist} lang={lang} size={12} />
                    </p>
                    <p className="text-xs" style={{ color: 'var(--muted2)' }}>
                      {[showName(o.service ?? '', lookups.services, lang), o.work_type ? showName(o.work_type, lookups.workTypes, lang) : null, o.max_salary ? fmtMoney(o.max_salary, o.salary_currency) : null].filter(x => x && x !== '—').join(' · ')}
                    </p>
                  </div>
                  {o.employer_agent_id === aid && <SideBadge side="employer" />}
                  {o.candidate_agent_id === aid && <SideBadge side="candidate" />}
                  <StageProgress stages={lookups.requestStages} current={o.stage} lost={REQ_LOST} lang={lang} compact />
                </div>
              ))}
            </div>
          )
      )}

      {/* ---------- Yapılan ödemeler (giderlerden) ---------- */}
      {tab === 'payments' && canSeeMoney && (
        <Card title={tx(lang, 'Giderlere bu aracı adına girilen ödemeler', 'Expenses recorded for this agent')} icon={<Receipt size={15} color={C.red} />} tint={TINT.expenses}>
          {expenses.length === 0 ? (
            <p className="p-4 text-sm" style={{ color: C.muted }}>{tx(lang, 'Kayıt yok. Giderler sayfasında aracı seçilerek girilen ödemeler burada görünür.', 'None. Expenses entered with this agent selected appear here.')}</p>
          ) : expenses.map(e => (
            <div key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5" style={{ borderTop: `1px solid ${C.border}` }}>
              <span className="text-xs w-24" style={{ color: 'var(--muted2)' }}>{fmtDate(e.expense_date) || '—'}</span>
              <span className="flex-1 text-sm" style={{ color: C.text }}>{e.description || showName(e.category ?? '', lookups.categories, lang)}</span>
              <span className="text-sm font-semibold" style={{ color: C.text }}>{fmtMoney(e.amount, e.currency)}</span>
            </div>
          ))}
        </Card>
      )}

      {/* ---------- Notlar ---------- */}
      {tab === 'notes' && (
        <Card title={tx(lang, 'Notlar', 'Notes')} icon={<StickyNote size={15} color={C.amber} />}
          action={<button className="text-xs" style={{ color: C.brand }} onClick={() => setEditing(true)}>{tx(lang, 'Düzenle', 'Edit')}</button>}>
          <p className="px-4 py-3 text-sm whitespace-pre-wrap" style={{ color: agent.notes ? C.text : C.muted }}>{agent.notes || tx(lang, 'Not yok.', 'No notes.')}</p>
        </Card>
      )}

      {editing && (
        <AgentModal agent={agent} lookups={lookups} lang={lang} onClose={() => setEditing(false)} onSave={() => { setEditing(false); load() }} />
      )}
    </div>
  )
}
