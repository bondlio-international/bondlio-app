'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePageName } from '@/lib/page-title'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft, Pencil, Phone, Mail, MapPin, ClipboardList, UserCheck, Wallet, StickyNote,
  Building2, User, CheckCircle2, Circle, Percent, Receipt, Handshake,
} from 'lucide-react'
import { WhatsAppIcon } from '@/components/WhatsAppIcon'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { useLang } from '@/lib/LangContext'
import { showName } from '@/lib/i18n'
import { AgentModal, type Agent } from '@/components/AgentForm'
import { askConfirm, notify } from '@/components/Dialogs'
import { payCommission } from '@/components/CommissionPay'
import { C, TINT, tx, Card, Pill, StageProgress, Tip, BlacklistMark, fmtDate, fmtMoney, REQ_LOST, isOpenRequest } from '@/components/ui'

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
type Expense = { id: number; amount: number | null; currency: string | null; expense_date: string | null; description: string | null; category: string | null }
type Tab = 'brought' | 'orders' | 'placements' | 'payments' | 'notes'
type Brought = { id: number; full_name: string; blacklist: boolean | null; city: string | null; origin_country?: string | null; availability?: string | null }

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
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('brought')
  const [editing, setEditing] = useState(false)

  const load = useCallback(async () => {
    const aid = Number(id)
    const either = `employer_agent_id.eq.${aid},candidate_agent_id.eq.${aid}`
    const [{ data: a }, { data: o }, { data: p }, { data: e }, { data: be }, { data: bc }] = await Promise.all([
      supabase.from('agents').select('*').eq('id', aid).single(),
      supabase.from('requests').select('id, employer_id, stage, service, work_type, city, max_salary, salary_currency, is_active, created_at, employer_agent_id, candidate_agent_id, employers(id, full_name, blacklist)').or(either).order('created_at', { ascending: false }),
      supabase.from('matches').select('id, employer_id, candidate_id, request_id, start_date, end_date, status, is_active, service_type, bondlio_fee, fee_currency, fee_waived_amount, employer_agent_id, employer_agent_rate, employer_agent_paid, candidate_agent_id, candidate_agent_rate, candidate_agent_paid, employers(full_name), candidates(id, full_name)').or(either).order('start_date', { ascending: false }),
      // agent rolü için boş döner (RLS)
      supabase.from('expenses').select('id, amount, currency, expense_date, description, category').eq('agent_id', aid).order('expense_date', { ascending: false }),
      supabase.from('employers').select('id, full_name, blacklist, city').eq('agent_id', aid).order('full_name'),
      supabase.from('candidates').select('id, full_name, blacklist, current_city, origin_country, availability').eq('agent_id', aid).order('full_name'),
    ])
    setAgent(a as Agent | null)
    setOrders((o ?? []) as unknown as Order[])
    setPlacements((p ?? []) as unknown as Placement[])
    setExpenses((e ?? []) as Expense[])
    setBroughtEmp((be ?? []) as Brought[])
    setBroughtCand(((bc ?? []) as (Brought & { current_city: string | null })[]).map(c => ({ ...c, city: c.current_city })))
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  const aid = Number(id)
  // Her yerleşme bu aracı için 1 veya 2 komisyon satırı doğurabilir (iki tarafta da olabilir)
  const commissions = useMemo(() => placements.flatMap(p => (['employer', 'candidate'] as Side[])
    .filter(side => p[`${side}_agent_id`] === aid && (p.fee_waived_amount == null || p[`${side}_agent_paid`]))
    .map(side => {
      const rate = Number(p[`${side}_agent_rate`] ?? 0)
      const fee = Number(p.bondlio_fee ?? 0) + Number(p.fee_waived_amount ?? 0)
      return { p, side, rate, fee, cur: p.fee_currency ?? 'USD', share: Math.round(fee * rate) / 100, paid: !!p[`${side}_agent_paid`] }
    })), [placements, aid])

  const totals = useMemo(() => {
    const by = new Map<string, { owed: number; paid: number }>()
    for (const c of commissions) {
      const g = by.get(c.cur) ?? { owed: 0, paid: 0 }
      if (c.paid) g.paid += c.share; else g.owed += c.share
      by.set(c.cur, g)
    }
    return [...by.entries()]
  }, [commissions])

  const sideCount = (side: Side) => ({
    orders: orders.filter(o => o[`${side}_agent_id`] === aid).length,
    placements: placements.filter(p => p[`${side}_agent_id`] === aid).length,
  })

  async function togglePaid(p: Placement, side: Side, share: number, cur: string) {
    const f = `${side}_agent_paid` as const
    if (!p[f]) {
      const about = [p.employers?.full_name, p.candidates?.full_name].filter(Boolean).join(' → ')
      if (agent && await payCommission({ matchId: p.id, side, agentId: aid, agentName: agent.full_name, amount: share, currency: cur, about })) load()
      return
    }
    if (!await askConfirm(tx(lang, 'Ödeme işareti kaldırılsın mı? Giderlere yazılmış ödeme kaydı silinmez; gerekirse Giderler sayfasından silin.', 'Mark as unpaid? The expense already recorded is kept; delete it on the Expenses page if needed.'))) return
    const { error } = await supabase.from('matches').update({ [f]: false }).eq('id', p.id)
    if (error) return notify(error.message)
    load()
  }

  if (loading) return <div className="p-12 text-center text-gray-400">{tx(lang, 'Yükleniyor...', 'Loading...')}</div>
  if (!agent) return (
    <div className="p-12 text-center text-gray-400">
      {tx(lang, 'Aracı bulunamadı.', 'Agent not found.')} <Link href="/dashboard/agents" className="underline">{tx(lang, 'Listeye dön', 'Back to list')}</Link>
    </div>
  )

  const waPhone = agent.phone?.replace(/[^\d]/g, '')
  const emp = sideCount('employer'), cand = sideCount('candidate')
  const SideBadge = ({ side }: { side: Side }) => side === 'employer'
    ? <Pill color="#cd9a89"><Building2 size={11} className="inline -mt-0.5 mr-1" />{tx(lang, 'İşveren tarafı', 'Employer side')}</Pill>
    : <Pill color="#87bbb7"><User size={11} className="inline -mt-0.5 mr-1" />{tx(lang, 'Aday tarafı', 'Applicant side')}</Pill>
  const statusColor = (s: string | null) => lookups.matchStatus.find(x => x.name === s)?.color ?? C.muted

  const tabs: { key: Tab; label: string; icon: typeof ClipboardList; count: number; hidden?: boolean }[] = [
    { key: 'brought', label: tx(lang, 'Getirdikleri', 'Referred'), icon: Handshake, count: broughtEmp.length + broughtCand.length },
    { key: 'placements', label: canSeeMoney ? tx(lang, 'Yerleşmeler & Komisyon', 'Placements & Commission') : tx(lang, 'Yerleşmeler', 'Placements'), icon: UserCheck, count: placements.length },
    { key: 'orders', label: tx(lang, 'Talepler', 'Orders'), icon: ClipboardList, count: orders.length },
    { key: 'payments', label: tx(lang, 'Yapılan ödemeler', 'Payments made'), icon: Receipt, count: expenses.length, hidden: !canSeeMoney },
    { key: 'notes', label: tx(lang, 'Notlar', 'Notes'), icon: StickyNote, count: agent.notes ? 1 : 0 },
  ]

  return (
    <div className="space-y-3">
      {/* ---------- Kimlik ---------- */}
      <div className="rounded-2xl overflow-hidden bg-white" style={{ border: `1px solid ${C.border}` }}>
        <div className="px-4 py-3 flex flex-wrap items-center gap-3" style={{ background: TINT.agents }}>
          <button onClick={() => router.push('/dashboard/agents')} className="p-1 rounded-lg hover:bg-white/70" title={tx(lang, 'Geri', 'Back')}>
            <ArrowLeft size={18} color={C.text} />
          </button>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold text-white flex-shrink-0" style={{ background: '#be9df6' }}>
            {agent.full_name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()}
          </div>
          <div className="flex-1 min-w-[220px]">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold" style={{ color: C.text }}>{agent.full_name}</h2>
              <Pill color={agent.active ? C.green : C.muted} solid>{agent.active ? tx(lang, 'Aktif', 'Active') : tx(lang, 'Pasif', 'Inactive')}</Pill>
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
          </div>
          <button onClick={() => setEditing(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium bg-white hover:opacity-90"
            style={{ border: `1px solid ${C.border}`, color: C.text }}>
            <Pencil size={13} /> {tx(lang, 'Düzenle', 'Edit')}
          </button>
        </div>

        {/* İki yönlü rol + para özeti */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-2" style={{ borderTop: `1px solid ${C.border}` }}>
          <Tip label={tx(lang, 'Bu aracının getirdiği işveren ve adaylar', 'Employers and applicants this agent referred')}>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold" style={{ background: 'var(--card)', border: `1px solid ${C.border}`, color: '#b694ec' }}>
              <Handshake size={13} /> {tx(lang, 'Getirdi', 'Referred')}: {broughtEmp.length} {tx(lang, 'işveren', 'employers')} · {broughtCand.length} {tx(lang, 'aday', 'applicants')}
            </span>
          </Tip>
          <Tip label={tx(lang, 'Bu aracının işveren tarafında olduğu talep / yerleşme', 'Orders / placements where this agent is on the employer side')}>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold" style={{ background: TINT.employers, color: '#cd9a89' }}>
              <Building2 size={13} /> {tx(lang, 'İşveren tarafı', 'Employer side')}: {emp.orders} {tx(lang, 'talep', 'orders')} · {emp.placements} {tx(lang, 'yerleşme', 'placed')}
            </span>
          </Tip>
          <Tip label={tx(lang, 'Bu aracının aday tarafında olduğu talep / yerleşme', 'Orders / placements where this agent is on the applicant side')}>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold" style={{ background: TINT.candidates, color: '#87bbb7' }}>
              <User size={13} /> {tx(lang, 'Aday tarafı', 'Applicant side')}: {cand.orders} {tx(lang, 'talep', 'orders')} · {cand.placements} {tx(lang, 'yerleşme', 'placed')}
            </span>
          </Tip>
          {canSeeMoney && totals.map(([cur, g]) => (
            <Tip key={cur} label={`${tx(lang, 'Ödenen', 'Paid')} ${fmtMoney(g.paid, cur)} · ${tx(lang, 'Borç', 'Owed')} ${fmtMoney(g.owed, cur)}`}>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                style={{ background: g.owed > 0 ? 'rgba(255,247,237,0.13)' : 'rgba(236,253,245,0.13)', color: g.owed > 0 ? '#e1a086' : C.green }}>
                <Wallet size={13} /> {g.owed > 0 ? `${tx(lang, 'Borcumuz', 'We owe')} ${fmtMoney(g.owed, cur)}` : `${fmtMoney(g.paid, cur)} ✓`}
              </span>
            </Tip>
          ))}
        </div>
      </div>

      {/* ---------- Sekmeler ---------- */}
      <div className="flex flex-wrap items-center gap-1 bg-white rounded-2xl p-1.5" style={{ border: `1px solid ${C.border}` }}>
        {tabs.filter(t => !t.hidden).map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium transition-colors"
            style={tab === t.key ? { background: C.brand, color: '#fff' } : { color: 'var(--muted2)' }}>
            <t.icon size={14} /> {t.label}
            {t.count > 0 && <span className="text-[11px] px-1.5 rounded-full" style={{ background: tab === t.key ? 'rgba(255,255,255,0.25)' : 'var(--line2)' }}>{t.count}</span>}
          </button>
        ))}
      </div>

      {/* ---------- Getirdikleri ---------- */}
      {tab === 'brought' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {([
            ['employers', tx(lang, 'İşverenler', 'Employers'), broughtEmp, TINT.employers, Building2, '#cd9a89'],
            ['candidates', tx(lang, 'Adaylar', 'Applicants'), broughtCand, TINT.candidates, User, '#87bbb7'],
          ] as const).map(([path, title, list, tint, Icon, fg]) => (
            <Card key={path} title={<>{title} <span style={{ color: C.muted }}>({list.length})</span></>} icon={<Icon size={15} color={fg} />} tint={tint}>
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
              {commissions.map(c => (
                <div key={`${c.p.id}-${c.side}`} className="flex flex-wrap items-center gap-3 px-4 py-3" style={{ borderTop: `1px solid ${C.border}` }}>
                  <div className="flex-1 min-w-[220px]">
                    <p className="text-sm font-semibold flex flex-wrap items-center gap-1.5" style={{ color: C.text }}>
                      {c.p.employer_id ? <Link href={`/dashboard/employers/${c.p.employer_id}`} className="hover:underline">{c.p.employers?.full_name ?? '—'}</Link> : '—'}
                      <span style={{ color: C.muted }}>→</span>
                      {c.p.candidates ? <Link href={`/dashboard/candidates/${c.p.candidates.id}`} className="hover:underline">{c.p.candidates.full_name}</Link> : '—'}
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--muted2)' }}>
                      {[showName(c.p.service_type ?? '', lookups.services, lang), `${fmtDate(c.p.start_date) || '—'} → ${fmtDate(c.p.end_date) || '…'}`].filter(x => x && x !== '—').join(' · ')}
                    </p>
                  </div>
                  <SideBadge side={c.side} />
                  {c.p.status && <Pill color={statusColor(c.p.status)} solid>{showName(c.p.status, lookups.matchStatus, lang)}</Pill>}
                  {canSeeMoney && (
                    <>
                      <Tip label={`${tx(lang, 'Ücret', 'Fee')} ${fmtMoney(c.fee, c.cur)} × %${c.rate}`}>
                        <span className="text-sm font-bold min-w-[90px] text-right" style={{ color: c.paid ? C.green : '#e1a086' }}>{fmtMoney(c.share, c.cur)}</span>
                      </Tip>
                      <Tip label={c.paid ? tx(lang, 'Aracıya ödendi — tıkla: geri al', 'Paid to agent — click to undo') : tx(lang, 'Tıkla: aracıya ödendi', 'Click: paid to agent')}>
                        <button onClick={() => togglePaid(c.p, c.side, c.share, c.cur)} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold"
                          style={{ background: c.paid ? 'rgba(236,253,245,0.13)' : 'rgba(255,247,237,0.13)', color: c.paid ? C.green : '#e1a086' }}>
                          {c.paid ? <CheckCircle2 size={13} /> : <Circle size={13} />} {c.paid ? tx(lang, 'Ödendi', 'Paid') : tx(lang, 'Ödenmedi', 'Unpaid')}
                        </button>
                      </Tip>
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
