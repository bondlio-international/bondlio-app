'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePageName } from '@/lib/page-title'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft, Pencil, Phone, Mail, MapPin, Baby, DoorClosed, Megaphone, CalendarClock, ClipboardList,
  UserCheck, Wallet, Plus, Handshake, Trash2, Flag,
} from 'lucide-react'
import { askConfirm, notify } from '@/components/Dialogs'
import { WhatsAppIcon } from '@/components/WhatsAppIcon'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { useLang } from '@/lib/LangContext'
import { showName } from '@/lib/i18n'
import { EmployerModal, type Employer } from '@/components/EmployerForm'
import { formatChildAges } from '@/lib/child-ages'
import { JobForm, type JobRow } from '@/components/JobForm'
import { JobCard, JobNote, Installments, placementMoney, type FunnelRow, type Placement, type Installment, type AgentLite } from '@/components/JobCard'
import { gcalSyncSoon } from '@/lib/gcal-client'
import { CAREGIVER_HISTORY, otherCaregiverText } from '@/lib/web-leads'
import { MATCH_CANDIDATE_COLUMNS, type MatchCandidate } from '@/lib/matching'
import { C, TINT, tx, Card, Stars, BlacklistMark, Pill, Tip, fmtDate, fmtMoney, ageFrom, isOpenRequest, YellowCardMark } from '@/components/ui'

export default function EmployerCardPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const supabase = createClient()
  const { lookups, legalColor } = useLookups()
  const { lang, canSeeMoney, isAdmin } = useLang()

  const [emp, setEmp] = useState<Employer | null>(null)
  usePageName(emp?.full_name)
  const [jobs, setJobs] = useState<JobRow[]>([])
  const [funnel, setFunnel] = useState<FunnelRow[]>([])
  const [placements, setPlacements] = useState<Placement[]>([])
  const [installments, setInstallments] = useState<Installment[]>([])
  const [candidates, setCandidates] = useState<Map<number, MatchCandidate>>(new Map())
  const [placedIds, setPlacedIds] = useState<Set<number>>(new Set())
  const [agents, setAgents] = useState<AgentLite[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [jobForm, setJobForm] = useState<JobRow | 'new' | null>(null)
  const [tab, setTab] = useState<'jobs' | 'payments'>('jobs')

  const load = useCallback(async () => {
    const empId = Number(id)
    const [{ data: e }, { data: j }, { data: m }, { data: c }, { data: act }, { data: a }] = await Promise.all([
      supabase.from('employers').select('*').eq('id', empId).single(),
      supabase.from('requests').select('*').eq('employer_id', empId).order('created_at', { ascending: true }),
      supabase.from('matches').select('*').eq('employer_id', empId),
      supabase.from('candidates').select(MATCH_CANDIDATE_COLUMNS).order('full_name'),
      supabase.from('matches').select('candidate_id').eq('is_active', true),
      supabase.from('agents').select('id, full_name, default_rate, active').order('active', { ascending: false }).order('full_name'),
    ])
    const jobIds = (j ?? []).map(x => x.id)
    const matchIds = (m ?? []).map(x => x.id)
    const [{ data: f }, { data: inst }] = await Promise.all([
      jobIds.length ? supabase.from('request_candidates').select('*').in('request_id', jobIds).order('created_at') : Promise.resolve({ data: [] }),
      // agent rolü için boş döner (RLS)
      matchIds.length ? supabase.from('installments').select('*').in('match_id', matchIds).order('seq') : Promise.resolve({ data: [] }),
    ])
    setEmp(e as Employer | null)
    setJobs((j ?? []) as JobRow[])
    setPlacements((m ?? []) as Placement[])
    setFunnel((f ?? []) as FunnelRow[])
    setInstallments((inst ?? []) as Installment[])
    setCandidates(new Map(((c ?? []) as unknown as MatchCandidate[]).map(x => [x.id, x])))
    setPlacedIds(new Set((act ?? []).map(x => x.candidate_id).filter(Boolean) as number[]))
    setAgents((a ?? []) as AgentLite[])
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])
  // Değişiklikten sonra: yeniden yükle + Google takvimini güncelle (arka planda)
  const changed = () => { load(); gcalSyncSoon() }

  // Sadece talebi ve yerleşmesi kalmamış işveren silinir (buton da ancak o zaman görünür)
  const deleteEmployer = async () => {
    if (!emp) return
    if (!await askConfirm(tx(lang, `${emp.full_name} silinsin mi? Bu geri alınamaz.`, `Delete ${emp.full_name}? This cannot be undone.`))) return
    const { data: leads } = await supabase.from('web_leads').select('id').eq('employer_id', emp.id)
    const { data: deleted, error } = await supabase.from('employers').delete().eq('id', emp.id).select('id')
    if (error || !deleted?.length) {
      await notify(error
        ? tx(lang, `İşveren silinemedi: ${error.message}`, `Could not delete the employer: ${error.message}`)
        : tx(lang, 'İşveren silinemedi. Silme yetkiniz olmayabilir.', 'The employer was not deleted. You may not have permission.'))
      load()
      return
    }
    // Web sitesinden geldiyse Web Talepleri'nde tekrar "Yeni" olsun
    if (leads?.length) await supabase.from('web_leads').update({ status: 'new' }).in('id', leads.map(l => l.id))
    router.push('/dashboard/employers')
  }

  // En yeni talep üstte; numara açılış sırasına göre (Talep 1, Talep 2 …)
  const ordered = useMemo(() => jobs.map((j, i) => ({ j, n: i + 1 })).reverse(), [jobs])
  const openJobs = jobs.filter(isOpenRequest).length
  const activePlacements = placements.filter(p => p.is_active).length

  // Para birimi bazında: ücret / tahsil / kalan
  const money = useMemo(() => {
    const by = new Map<string, { fee: number; paid: number }>()
    for (const p of placements) {
      if (!p.bondlio_fee) continue
      const cur = p.fee_currency ?? 'USD'
      const paid = installments.filter(i => i.match_id === p.id && i.paid)
        .reduce((s, i) => s + Number(i.fee_equiv ?? (i.currency === cur ? i.amount : 0)), 0)
      const g = by.get(cur) ?? { fee: 0, paid: 0 }
      g.fee += Number(p.bondlio_fee); g.paid += paid
      by.set(cur, g)
    }
    return [...by.entries()]
  }, [placements, installments])

  if (loading) return <div className="p-12 text-center text-gray-400">{tx(lang, 'Yükleniyor...', 'Loading...')}</div>
  if (!emp) return (
    <div className="p-12 text-center text-gray-400">
      {tx(lang, 'İşveren bulunamadı.', 'Employer not found.')} <Link href="/dashboard/employers" className="underline">{tx(lang, 'Listeye dön', 'Back to list')}</Link>
    </div>
  )

  const age = ageFrom(emp.birth_date)
  const whatsappNumber = emp.whatsapp_phone || emp.phone
  const whatsappDigits = whatsappNumber?.replace(/\D/g, '').replace(/^00/, '')
  const waPhone = emp.country === 'Türkiye' && whatsappDigits && /^0?\d{10}$/.test(whatsappDigits)
    ? `90${whatsappDigits.slice(-10)}`
    : whatsappDigits

  return (
    <div className="space-y-3">
      {/* ---------- Kimlik ---------- */}
      <div className="rounded-2xl overflow-hidden bg-white" style={{ border: `1px solid ${emp.blacklist ? '#FCA5A5' : emp.yellow_card ? 'rgba(239,215,139,0.13)' : C.border}` }}>
        <div className="px-4 py-3 flex flex-wrap items-center gap-3" style={{ background: emp.blacklist ? 'rgba(255,241,241,0.13)' : emp.yellow_card ? TINT.yellowCard : TINT.employers }}>
          <button onClick={() => router.push('/dashboard/employers')} className="p-1 rounded-lg hover:bg-white/70" title={tx(lang, 'Geri', 'Back')}>
            <ArrowLeft size={18} color={C.text} />
          </button>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold text-white flex-shrink-0"
            style={{ background: emp.blacklist ? C.red : C.brand }}>
            {emp.full_name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()}
          </div>
          <div className="flex-1 min-w-[220px]">
            <div className="flex items-center gap-2">
              <span className="inline-flex w-4 shrink-0">
                {emp.blacklist ? <BlacklistMark on lang={lang} size={16} /> : emp.yellow_card && <YellowCardMark lang={lang} size={16} />}
              </span>
              <h2 className="text-lg font-bold" style={{ color: C.text }}>{emp.full_name}</h2>
              <span className="text-xs font-medium" style={{ color: C.muted }}>#{emp.id}</span>
              {emp.blacklist && <Pill color={C.red} solid>{tx(lang, 'KARA LİSTE', 'BLACKLIST')}</Pill>}
              <Stars value={emp.rank} size={12} />
              {emp.origin_country && emp.origin_country !== 'Türkiye' && (
                <Tip label={tx(lang, 'Uyruk / Memleket', 'Country of origin')}>
                  <Pill color="#87bac8"><Flag size={11} className="mr-1" /> {showName(emp.origin_country, lookups.countries, lang)}</Pill>
                </Tip>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs mt-0.5" style={{ color: C.text }}>
              {emp.phone && <a href={`tel:${emp.phone}`} className="inline-flex items-center gap-1 hover:underline"><Phone size={12} color="#9dc1fb" /> {emp.phone}</a>}
              {waPhone && <a href={`https://wa.me/${waPhone}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline"><WhatsAppIcon size={12} /> WhatsApp{emp.whatsapp_phone && ` · ${emp.whatsapp_phone}`}</a>}
              {emp.email && <a href={`mailto:${emp.email}`} className="inline-flex items-center gap-1 hover:underline"><Mail size={12} color={C.brand} /> {emp.email}</a>}
              <span className="inline-flex items-center gap-1"><MapPin size={12} color={C.brand} />
                {[showName(emp.city, lookups.cities, lang), emp.district, showName(emp.country, lookups.countries, lang)].filter(x => x && x !== '—').join(', ') || '—'}
              </span>
              <span className="inline-flex items-center gap-1"><Baby size={12} color={emp.num_kids ? '#e1a086' : C.faint} /> {emp.num_kids ?? 0}{emp.num_kids > 0 && emp.kids_ages ? ` (${formatChildAges(emp.kids_ages, lang)})` : ''}</span>
              <Tip label={emp.private_room ? tx(lang, 'Özel oda var', 'Private room') : tx(lang, 'Özel oda yok', 'No private room')}>
                <DoorClosed size={12} color={emp.private_room ? '#0EA5E9' : C.faint} />
              </Tip>
              {emp.caregiver_history && CAREGIVER_HISTORY[emp.caregiver_history] && (
                <span className="inline-flex items-center gap-1"><UserCheck size={12} color={C.brand} /> {tx(lang, CAREGIVER_HISTORY[emp.caregiver_history].tr, CAREGIVER_HISTORY[emp.caregiver_history].en)}</span>
              )}
              {emp.other_caregiver && (
                <span className="inline-flex items-center gap-1"><UserCheck size={12} color={C.brand} /> {tx(lang, otherCaregiverText(true)!.tr, otherCaregiverText(true)!.en)}</span>
              )}
              <span className="inline-flex items-center gap-1" style={{ color: C.muted }}><Megaphone size={12} /> {showName(emp.source, lookups.sources, lang)}</span>
              {age != null && age >= 18 && <span style={{ color: C.muted }}>{age} {tx(lang, 'yaş', 'yo')}</span>}
            </div>
            {/* Not bir talepte de aynen yazıyorsa iki kez gösterilmez */}
            <JobNote text={jobs.some(j => j.notes?.trim() === emp.notes?.trim()) ? null : emp.notes} lang={lang} />
          </div>
          <button onClick={() => setEditing(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium bg-white hover:opacity-90"
            style={{ border: `1px solid ${C.border}`, color: C.text }}>
            <Pencil size={13} /> {tx(lang, 'Düzenle', 'Edit')}
          </button>
          {isAdmin && jobs.length === 0 && placements.length === 0 && (
            <button onClick={deleteEmployer}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium bg-white hover:opacity-90"
              style={{ border: `1px solid ${C.border}`, color: C.red }}>
              <Trash2 size={13} /> {tx(lang, 'Sil', 'Delete')}
            </button>
          )}
        </div>

        {/* Özet rozetler + para */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-2" style={{ borderTop: `1px solid ${C.border}` }}>
          {emp.agent_id && (
            <Link href={`/dashboard/agents/${emp.agent_id}`} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold hover:underline" style={{ background: TINT.agents, color: '#b694ec' }}>
              <Handshake size={13} /> {tx(lang, 'İşveren Aracısı', 'Employer Agent')}: {agents.find(a => a.id === emp.agent_id)?.full_name ?? `#${emp.agent_id}`}
            </Link>
          )}
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold" style={{ background: TINT.requests, color: '#87bac8' }}>
            <ClipboardList size={13} /> {openJobs} <span className="font-normal">{tx(lang, 'açık talep', 'open orders')}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold" style={{ background: 'rgba(236,253,245,0.13)', color: C.green }}>
            <UserCheck size={13} /> {activePlacements} <span className="font-normal">{tx(lang, 'çalışan', 'working')}</span>
          </span>
          {canSeeMoney && money.map(([cur, g]) => (
            <Tip key={cur} label={`${tx(lang, 'Ücret', 'Fee')} ${fmtMoney(g.fee, cur)} · ${tx(lang, 'Tahsil', 'Collected')} ${fmtMoney(g.paid, cur)}`}>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                style={{ background: g.fee - g.paid > 0 ? 'rgba(255,247,237,0.13)' : 'rgba(236,253,245,0.13)', color: g.fee - g.paid > 0 ? '#e1a086' : C.green }}>
                <Wallet size={13} /> {g.fee - g.paid > 0 ? `${tx(lang, 'Kalan', 'Due')} ${fmtMoney(g.fee - g.paid, cur)}` : `${fmtMoney(g.fee, cur)} ✓`}
              </span>
            </Tip>
          ))}
          <span className="flex-1" />
          <span className="inline-flex items-center gap-1 text-xs" style={{ color: C.muted }}>
            <CalendarClock size={12} /> {tx(lang, 'Kayıt', 'Since')} {fmtDate(emp.created_at)}
          </span>
        </div>
      </div>

      {/* ---------- Sekmeler ---------- */}
      <div className="flex flex-wrap items-center gap-1 bg-white rounded-2xl p-1.5" style={{ border: `1px solid ${C.border}` }}>
        {([
          { key: 'jobs', label: tx(lang, 'Talepler', 'Orders'), icon: ClipboardList, count: jobs.length },
          ...(canSeeMoney ? [{ key: 'payments', label: tx(lang, 'Ödemeler', 'Payments'), icon: Wallet, count: placements.filter(p => p.bondlio_fee || p.fee_waived_amount != null).length }] : []),
        ] as const).map(t => (
          <button key={t.key} onClick={() => setTab(t.key as typeof tab)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium transition-colors"
            style={tab === t.key ? { background: C.brand, color: '#fff' } : { color: 'var(--muted2)' }}>
            <t.icon size={14} /> {t.label}
            {t.count > 0 && <span className="text-[11px] px-1.5 rounded-full" style={{ background: tab === t.key ? 'rgba(255,255,255,0.25)' : 'var(--line2)' }}>{t.count}</span>}
          </button>
        ))}
        <span className="flex-1" />
        {tab === 'jobs' && (
          <button onClick={() => setJobForm('new')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium text-white hover:opacity-90" style={{ background: C.brand }}>
            <Plus size={14} /> {tx(lang, 'Yeni talep', 'New order')}
          </button>
        )}
      </div>

      {/* ---------- Ödemeler ---------- */}
      {tab === 'payments' && canSeeMoney && (
        placements.length === 0
          ? <Card><p className="p-6 text-sm text-center" style={{ color: C.muted }}>{tx(lang, 'Henüz yerleşme yok.', 'No placements yet.')}</p></Card>
          : placements.slice().sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? '')).map(p => {
            const inst = installments.filter(i => i.match_id === p.id)
            const mny = placementMoney(p, inst)
            const job = jobs.find(j => j.id === p.request_id)
            return (
              <div key={p.id} className="bg-white rounded-2xl p-3" style={{ border: `1px solid ${C.border}` }}>
                <p className="text-sm font-semibold flex flex-wrap items-center gap-2" style={{ color: C.text }}>
                  <UserCheck size={15} color={p.is_active ? C.green : C.muted} />
                  {candidates.get(p.candidate_id ?? -1)?.full_name ?? '—'}
                  <span className="text-xs font-normal" style={{ color: C.muted }}>
                    {job ? `${tx(lang, 'Talep', 'Order')} ${jobs.indexOf(job) + 1} · ` : ''}{showName(p.service_type ?? '', lookups.services, lang)} · {fmtDate(p.start_date) || '—'}
                  </span>
                </p>
                <Installments placement={p} installments={inst} fee={mny.fee} feeCur={mny.feeCur} remaining={mny.remaining} planned={mny.planned}
                  lang={lang} accounts={lookups.accounts} currencies={lookups.currencies}
                  onEditFee={() => { setTab('jobs') }} onChanged={changed} />
              </div>
            )
          })
      )}

      {/* ---------- İşler ---------- */}
      {tab === 'jobs' && jobs.length === 0 && (
        <Card><p className="p-6 text-sm text-center" style={{ color: C.muted }}>{tx(lang, 'Bu işverenin henüz talebi yok. "Yeni talep" ile ihtiyacını girin; sistem uygun adayları önerir.', 'No orders yet. Add one and the system will suggest applicants.')}</p></Card>
      )}

      {tab === 'jobs' && ordered.map(({ j, n }) => {
        const placement = placements.find(p => p.request_id === j.id) ?? null
        return (
          <JobCard
            key={j.id}
            job={j}
            index={n}
            funnel={funnel.filter(f => f.request_id === j.id)}
            placement={placement}
            installments={placement ? installments.filter(i => i.match_id === placement.id) : []}
            candidates={candidates}
            placedIds={placedIds}
            agents={agents}
            employerAgentId={emp.agent_id ?? null}
            lookups={lookups}
            legalColor={legalColor}
            lang={lang}
            canSeeMoney={canSeeMoney}
            onEdit={() => setJobForm(j)}
            onChanged={changed}
          />
        )
      })}

      {editing && (
        <EmployerModal employer={emp} lookups={lookups} onClose={() => setEditing(false)} onSave={() => { setEditing(false); changed() }} />
      )}
      {jobForm && (
        <JobForm
          request={jobForm === 'new' ? null : jobForm}
          employerId={emp.id}
          lookups={lookups}
          lang={lang}
          onClose={() => setJobForm(null)}
          onSave={() => { setJobForm(null); changed() }}
        />
      )}
    </div>
  )
}
