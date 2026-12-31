'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePageName } from '@/lib/page-title'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft, Pencil, Phone, Mail, MapPin, Baby, DoorClosed, Megaphone, CalendarDays, ClipboardList,
  UserCheck, Wallet, Plus, Handshake, Trash2, Flag, Printer, CalendarCheck2, Users,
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
import { DebtBox, InfoTiles, partsText, placementSpan, spanText } from '@/components/DebtBox'
import { sumParts, type Parts } from '@/components/MoneyTable'
import { openMoney } from '@/components/MoneyDialog'
import { cents, clientLeft, equivOf } from '@/lib/money'
import { Initials, C, TINT, tx, Card, Stars, BlacklistMark, CardTag, Pill, Tip, fmtDate, ageFrom, daysUntil, isOpenRequest, YellowCardMark, clientResult, ResultPill,
} from '@/components/ui'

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
  // Tahsilatlar'dan gelince (#odeme) Ödemeler sekmesi açılır
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (window.location.hash === '#odeme') setTab('payments') }, [])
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

  // Yerleşme kaydedilince ücreti hemen borç olarak görünür
  const dueList = placements.map(p => ({ p, cur: p.fee_currency ?? 'USD', left: clientLeft(p, installments.filter(i => i.paid)) })).filter(x => x.left > 0.004)
  const due = sumParts(dueList.map(x => [x.cur, x.left]))
  const openInst = installments.filter(i => !i.paid && dueList.some(x => x.p.id === i.match_id))
  const curOf = (i: Installment) => placements.find(p => p.id === i.match_id)?.fee_currency ?? 'USD'
  const late = sumParts(openInst.filter(i => (daysUntil(i.due_date) ?? 0) < 0).map(i => [curOf(i), cents(equivOf(i, curOf(i)))] as Parts[number]))
  const nextDue = openInst.map(i => i.due_date).filter((d): d is string => !!d && (daysUntil(d) ?? 0) >= 0).sort()[0]
  // Ayrılanın yerine gelen: ücret aynı talebin ilk yerleşmesinde
  const feeElsewhere = (p: Placement) => !p.bondlio_fee && p.fee_waived_amount == null && p.request_id != null && placements.some(x => x.id !== p.id && x.request_id === p.request_id && (x.bondlio_fee || x.fee_waived_amount != null))
  const noFee = placements.filter(p => p.is_active && !p.bondlio_fee && p.fee_waived_amount == null && !feeElsewhere(p)).length
  async function addPayment() {
    if (!emp) return
    const debts = dueList.map(x => ({ key: String(x.p.id), label: [emp.full_name, candidates.get(x.p.candidate_id ?? -1)?.full_name].filter(Boolean).join(' → '), remaining: x.left, currency: x.cur, matchId: x.p.id }))
    if (await openMoney({ dir: 'in', debts, pick: debts.length === 1 ? debts[0].key : undefined })) changed()
  }

  if (loading) return <div className="p-12 text-center text-gray-400">{tx(lang, 'Yükleniyor...', 'Loading...')}</div>
  if (!emp) return (
    <div className="p-12 text-center text-gray-400">
      {tx(lang, 'İşveren bulunamadı.', 'Employer not found.')} <Link href="/dashboard/employers" className="underline">{tx(lang, 'Listeye dön', 'Back to list')}</Link>
    </div>
  )

  const span = placementSpan(placements)
  const workers = placements.filter(p => p.is_active).map(p => candidates.get(p.candidate_id ?? -1)).filter(c => c != null)
  const agentLinks = (ids: (number | null | undefined)[]) => [...new Set(ids)].filter(x => x != null).map(x => ({ id: x, name: agents.find(a => a.id === x)?.full_name ?? `#${x}`, path: 'agents' }))
  // Kişi adları kendi kartına gider; aracılar birbirlerinin sayfasına geçmez
  const names = (list: { id: number; name: string; path: string }[]) => list.length === 0 ? '-' : list.map(x => x.path === 'agents' && !canSeeMoney ? <span key={x.id} className="block">{x.name}</span> : (
    <Link key={x.id} href={`/dashboard/${x.path}/${x.id}`} className="block underline decoration-dotted underline-offset-2 hover:decoration-solid">{x.name}</Link>
  ))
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
        <div className="px-4 py-4 flex flex-wrap items-start gap-3" style={{ background: emp.blacklist ? 'rgba(255,241,241,0.13)' : emp.yellow_card ? TINT.yellowCard : TINT.employers }}>
          <button onClick={() => router.push('/dashboard/employers')} className="p-1 mt-1.5 rounded-lg hover:bg-white/70" title={tx(lang, 'Geri', 'Back')}>
            <ArrowLeft size={18} color={C.text} />
          </button>
          <Initials name={emp.full_name} tone={emp.blacklist ? 'red' : 'orange'} strong />
          <div className="flex-1 min-w-[220px]">
            <div className="flex flex-wrap items-center gap-x-2">
              {(emp.blacklist || emp.yellow_card) && <span className="inline-flex shrink-0">{emp.blacklist ? <BlacklistMark on lang={lang} size={16} /> : <YellowCardMark lang={lang} size={16} />}</span>}
              <h2 className="text-lg font-bold" style={{ color: C.text }}>{emp.full_name}</h2>
              <span className="text-xs font-medium" style={{ color: C.muted }}>#{emp.id}</span>
              {emp.blacklist && <CardTag kind="black">{tx(lang, 'KARA LİSTE', 'BLACKLIST')}</CardTag>}
              {!emp.blacklist && emp.yellow_card && <CardTag kind="yellow">{tx(lang, 'SARI KART', 'YELLOW CARD')}</CardTag>}
              <ResultPill result={clientResult(jobs, placements.length > 0)} lang={lang} />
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
              <span title={tx(lang, 'Kayıt tarihi', 'Registered on')} className="inline-flex items-center gap-1" style={{ color: C.muted }}><CalendarDays size={12} /> {fmtDate(emp.created_at)}</span>
              {age != null && age >= 18 && <span style={{ color: C.muted }}>{age} {tx(lang, 'yaş', 'yo')}</span>}
            </div>
            {/* Not bir talepte de aynen yazıyorsa iki kez gösterilmez */}
            <JobNote text={jobs.some(j => j.notes?.trim() === emp.notes?.trim()) ? null : emp.notes} lang={lang} />
            <InfoTiles items={[
              { icon: Handshake, color: '#f08c5f', label: tx(lang, 'İşveren aracısı', 'Employer agent'), value: names(agentLinks([emp.agent_id, ...placements.map(p => p.employer_agent_id)])) },
              { icon: Users, color: '#5eead4', label: tx(lang, 'Çalışan aday', 'Working applicant'), value: names(workers.map(w => ({ id: w.id, name: w.full_name, path: 'candidates' }))) },
              { icon: Handshake, color: '#a78bfa', label: tx(lang, 'Çalışan aracısı', 'Applicant agent'), value: names(agentLinks((activePlacements ? placements.filter(p => p.is_active) : placements).map(p => p.candidate_agent_id ?? candidates.get(p.candidate_id ?? -1)?.agent_id))) },
              { icon: UserCheck, color: '#4ade80', label: tx(lang, `Yerleşme (${placements.length})`, `Placements (${placements.length})`), value: tx(lang, `${activePlacements} çalışan`, `${activePlacements} working`) },
              { icon: CalendarCheck2, color: '#38bdf8', label: tx(lang, 'Yerleşim Tarihleri', 'Placement dates'), value: spanText(span) },
              { icon: ClipboardList, color: '#a78bfa', label: tx(lang, `Talep (${jobs.length})`, `Orders (${jobs.length})`), value: tx(lang, `${openJobs} açık`, `${openJobs} open`) },
            ]} />
          </div>
          <div className="w-full sm:w-auto sm:ml-auto flex flex-col sm:items-end gap-2">
          <div className="flex flex-wrap sm:justify-end gap-2">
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
          {canSeeMoney && placements.length > 0 && (
            <Link href={`/rapor/musteri/${id}`} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium bg-white hover:opacity-90" style={{ border: `1px solid ${C.border}`, color: C.text }}>
              <Printer size={13} /> {tx(lang, 'Bilgi Kartı', 'Info card')}
            </Link>
          )}
          {canSeeMoney && dueList.length > 0 && (
            <button onClick={addPayment} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold brand-btn hover:opacity-90">
              <Plus size={14} /> {tx(lang, 'Tahsilat Ekle', 'Add payment')}
            </button>
          )}
          </div>
          {canSeeMoney && placements.length > 0 && (
            <DebtBox label={tx(lang, 'Bize borcu', 'Owes us')} parts={due} clear={tx(lang, 'Borcu yok', 'Nothing due')} lines={[
              ...(money.length ? [
                { label: tx(lang, 'Toplam ücret', 'Total fee'), value: partsText(money.map(([c, g]) => [c, g.fee])) },
                { label: tx(lang, 'Ödenen', 'Paid'), value: partsText(money.map(([c, g]) => [c, cents(g.paid)])), tone: 'ok' as const },
              ] : []),
              ...(late.length ? [{ label: tx(lang, 'Gecikmiş', 'Overdue'), value: partsText(late), tone: 'late' as const }] : []),
              ...(due.length && nextDue ? [{ label: tx(lang, 'Vade', 'Due'), value: fmtDate(nextDue) }] : []),
              ...(due.length && !nextDue && !late.length ? [{ label: tx(lang, 'Vade', 'Due'), value: tx(lang, 'girilmemiş', 'not set'), tone: 'wait' as const }] : []),
              ...(noFee ? [{ label: tx(lang, 'Ücreti girilmemiş yerleşme', 'Placements without a fee'), value: String(noFee), tone: 'wait' as const }] : []),
            ]} />
          )}
          </div>
        </div>
      </div>

      {/* ---------- Sekmeler ---------- */}
      <div className="flex flex-wrap items-center gap-1 bg-white rounded-2xl p-1.5" style={{ border: `1px solid ${C.border}` }}>
        {([
          { key: 'jobs', label: tx(lang, 'Talepler', 'Orders'), icon: ClipboardList, count: jobs.length },
          ...(canSeeMoney ? [{ key: 'payments', label: tx(lang, 'Ödemeler', 'Payments'), icon: Wallet, count: placements.filter(p => p.bondlio_fee || p.fee_waived_amount != null).length }] : []),
        ] as const).map(t => (
          <button key={t.key} onClick={() => setTab(t.key as typeof tab)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium transition-colors ${tab === t.key ? 'brand-soft' : ''}`}
            style={tab === t.key ? undefined : { color: 'var(--muted2)' }}>
            <t.icon size={14} /> {t.label}
            {t.count > 0 && <span className="text-[11px] px-1.5 rounded-full" style={{ background: tab === t.key ? 'color-mix(in srgb, var(--brand) 25%, transparent)' : 'var(--line2)' }}>{t.count}</span>}
          </button>
        ))}
        <span className="flex-1" />
        {tab === 'jobs' && (
          <button onClick={() => setJobForm('new')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium brand-btn hover:opacity-90">
            <Plus size={14} /> {tx(lang, 'Yeni talep', 'New order')}
          </button>
        )}
      </div>

      {/* ---------- Ödemeler ---------- */}
      {tab === 'payments' && canSeeMoney && (
        placements.length === 0
          ? <Card><p className="p-6 text-sm text-center" style={{ color: C.muted }}>{tx(lang, 'Henüz yerleşme yok.', 'No placements yet.')}</p></Card>
          : placements.filter(p => !feeElsewhere(p)).sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? '')).map(p => {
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
                <Installments title={[emp.full_name, candidates.get(p.candidate_id ?? -1)?.full_name].filter(Boolean).join(' → ')} placement={p} installments={inst} fee={mny.fee} feeCur={mny.feeCur} remaining={mny.remaining} planned={mny.planned}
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
        // Çalışan (yoksa en son başlayan) üstte, aynı talepten ayrılanlar geçmişte
        const [placement = null, ...past] = placements.filter(p => p.request_id === j.id)
          .sort((a, b) => Number(b.is_active ?? false) - Number(a.is_active ?? false) || (b.start_date ?? '').localeCompare(a.start_date ?? ''))
        return (
          <JobCard
            key={j.id}
            job={j}
            index={n}
            funnel={funnel.filter(f => f.request_id === j.id)}
            placement={placement}
            past={past}
            allInstallments={installments}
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
