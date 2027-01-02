'use client'

import { Section, Toggle } from '@/components/FormParts'
import { OutcomePill } from '@/components/OrderOutcome'
import { SwapPlacement } from '@/components/SwapPlacement'
import { INVOICE, vatSplit } from '@/lib/invoice'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DateInput } from '@/components/DateInput'
import Link from 'next/link'
import { createPortal } from 'react-dom'
import {
  Pencil, Megaphone, Trash, Bell, ChevronDown, ChevronRight, Sparkles, Plus, X, UserCheck, PhoneCall, ShieldCheck,
  Wallet, CheckCircle2, Circle, Trash2, Briefcase, Home, Flag, Languages, BookOpen, Cake, ShieldAlert,
  Cigarette, Wine, PawPrint, Waves, MapPin, CalendarCheck, RefreshCw, MessageSquare, StickyNote, Search
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import type { useLookups } from '@/lib/useLookups'
import { showName } from '@/lib/i18n'
import { scoreCandidate, isEligible, type MatchCandidate, type CriterionKey, type Score } from '@/lib/matching'
import type { JobRow } from '@/components/JobForm'
import {
  C, TINT, tx, Tip, Pill, StageProgress, BlacklistMark, YellowCardMark, Initials, LegalDot, fmtDate, fmtMoney, daysUntil, REQ_LOST, ageFrom, ReferringAgentBadge,
} from '@/components/ui'
import { askConfirm, notify } from '@/components/Dialogs'
import { openMoney, payCommission } from '@/components/MoneyDialog'
import { PlanDialog } from '@/components/PlanDialog'
import { equivOf, hasCommissionPayment, undoCollection } from '@/lib/money'

type Lookups = ReturnType<typeof useLookups>['lookups']

export type FunnelRow = { id: number; request_id: number; candidate_id: number; status: string; note: string | null; updated_at: string }
export type Placement = {
  id: number; request_id: number | null; candidate_id: number | null; employer_id: number | null
  start_date: string | null; end_date: string | null; status: string | null; is_active: boolean | null
  service_type: string | null; work_type: string | null
  followup_week1: boolean | null; followup_month1: boolean | null; followup_month3: boolean | null
  replacement_requested: boolean | null; replacement_requested_on?: string | null; salary: number | null; salary_currency: string | null
  bondlio_fee: number | null; fee_currency: string | null; fee_waived_amount?: number | null; invoice_type?: string | null
  employer_agent_id: number | null; employer_agent_rate: number | null; employer_agent_paid: boolean | null
  candidate_agent_id: number | null; candidate_agent_rate: number | null; candidate_agent_paid: boolean | null
  notes: string | null
}
export type Installment = {
  id: number; match_id: number; seq: number; amount: number; currency: string; fee_equiv: number | null
  due_date: string | null; paid: boolean; paid_date: string | null; account: string | null; note: string | null
}
export type AgentLite = { id: number; full_name: string; default_rate: number | null; active?: boolean | null }

/** Aday hunisi: her işte aynı aşamalar. */
export const FUNNEL = [
  { name: 'Önerildi', name_en: 'Suggested', color: '#94A3B8' },
  { name: 'Sunuldu', name_en: 'Sent', color: '#9dc1fb' },
  { name: 'Görüşme', name_en: 'Interview', color: '#F59E0B' },
  { name: 'Görüşme - Olumlu', name_en: 'Interview - Positive', color: '#4ADE80' },
  { name: 'Görüşme - Olumsuz', name_en: 'Interview - Negative', color: '#F87171' },
  { name: 'Seçildi', name_en: 'Selected', color: '#c5aefb' },
  { name: 'Yerleşti', name_en: 'Placed', color: '#8bd1a5' },
  { name: 'Ayrıldı', name_en: 'Left the job', color: '#e0b48f' },
  { name: 'Reddedildi', name_en: 'Rejected', color: '#f7a2a2' },
  { name: 'Enerjisi Uymadı', name_en: 'No Chemistry', color: '#ed93bb' },
  { name: 'Tecrübesi Yetersiz', name_en: 'Not Experienced Enough', color: '#f7a2a2' },
  { name: 'Dili Yetersiz', name_en: 'Language Not Enough', color: '#f7a2a2' },
  { name: 'Maaşta Anlaşılamadı', name_en: 'No Salary Agreement', color: '#e8c98f' },
  { name: 'Başka Aday Seçildi', name_en: 'Another Applicant Chosen', color: '#a9b8c0' },
  { name: 'Vazgeçti', name_en: 'Withdrew', color: 'var(--muted)' },
  { name: 'Şartları Beğenmedi', name_en: 'Disliked the Conditions', color: '#e8c98f' },
  { name: 'Başka İş Buldu', name_en: 'Found Another Job', color: '#87bac8' },
  { name: 'Ulaşılamadı', name_en: 'Could Not Reach', color: '#a9b8c0' },
  { name: 'Müsait Değil', name_en: 'Unavailable', color: 'var(--muted2)' },
]
const EMPLOYER_NO = ['Reddedildi', 'Enerjisi Uymadı', 'Tecrübesi Yetersiz', 'Dili Yetersiz', 'Maaşta Anlaşılamadı', 'Başka Aday Seçildi']
const APPLICANT_NO = ['Vazgeçti', 'Şartları Beğenmedi', 'Başka İş Buldu', 'Ulaşılamadı', 'Müsait Değil']
export const FUNNEL_LOST = ['Görüşme - Olumsuz', 'Ayrıldı', ...EMPLOYER_NO, ...APPLICANT_NO]
/** Açılır listedeki başlıklar */
const FUNNEL_GROUPS: { tr: string; en: string; has: (name: string) => boolean }[] = [
  { tr: 'Süreç', en: 'Progress', has: n => !EMPLOYER_NO.includes(n) && !APPLICANT_NO.includes(n) },
  { tr: 'İşveren tarafında olmadı', en: 'Not chosen', has: n => EMPLOYER_NO.includes(n) },
  { tr: 'Aday tarafında olmadı', en: 'Applicant said no', has: n => APPLICANT_NO.includes(n) },
]
// Aday durumu → işin aşaması (ileri gider, geri gitmez) ve adayın genel durumu
const JOB_STAGE_FOR: Record<string, string> = { 'Önerildi': 'Aday Aranıyor', 'Sunuldu': 'Adaylar Sunuldu', 'Görüşme': 'Görüşme Yapıldı', 'Görüşme - Olumlu': 'Görüşme Yapıldı', 'Görüşme - Olumsuz': 'Görüşme Yapıldı', 'Seçildi': 'Aday Seçildi', 'Yerleşti': 'Yerleşti' }
// 'Müsait Değil' seçilirse aday her yerde müsait değil olur (veritabanı kuralı diğer taleplerdeki açık satırları da çevirir)
const CAND_AVAIL_FOR: Record<string, string> = { 'Görüşme': 'Görüşme', 'Görüşme - Olumlu': 'Görüşme', 'Seçildi': 'Eşleşti', 'Yerleşti': 'Yerleşti', 'Müsait Değil': 'Müsait Değil' }
// Renkli zemin üstünde yazı: rengin soluk hali zemin, koyu/açık temaya göre okunur hali yazı
const tinted = (color: string) => ({ background: `color-mix(in srgb, ${color} 20%, transparent)`, color: `color-mix(in srgb, ${color} 55%, var(--tx))`, border: `1px solid color-mix(in srgb, ${color} 45%, transparent)` })
const funnelColor = (s: string) => FUNNEL.find(f => f.name === s)?.color ?? C.muted
// Çalışma şekli rozet renkleri (belirgin)
const WORK_COLOR: Record<string, string> = { 'Yatılı': '#87bac8', 'Gündüzlü': '#92b1f5', 'Yatılı & Gündüzlü': '#be9df6' }
// Aday satırı sütunları: aday · legal · uyum · not · durum · sil
// Masaüstünde sütunlar (aday · legal · uyum · not · durum · sil); telefonda alt alta akar
const FUNNEL_COLS = 'md:grid-cols-[minmax(150px,1.4fr)_minmax(100px,0.9fr)_52px_minmax(140px,2fr)_150px_24px] md:gap-3'
const FUNNEL_GRID = `flex flex-wrap items-center gap-2 md:grid ${FUNNEL_COLS}`
const FUNNEL_HEAD = `hidden md:grid ${FUNNEL_COLS}`

const CRIT_ICON: Record<CriterionKey, React.ComponentType<{ size?: number; color?: string }>> = {
  service: Briefcase, workType: Home, nationality: Flag, language: Languages, religion: BookOpen, age: Cake,
  salary: Wallet, legal: ShieldAlert, smoking: Cigarette, drinking: Wine, pet: PawPrint, swim: Waves,
  city: MapPin, availability: CalendarCheck,
}
const VERDICT_COLOR = { ok: C.green, warn: C.amber, bad: C.red }

const GUARANTEE_MONTHS = 3
const addMonths = (d: string, m: number) => { const x = new Date(d); x.setMonth(x.getMonth() + m); return x.toISOString().slice(0, 10) }
const today = () => new Date().toISOString().slice(0, 10)

/** Lamps for a score: each criterion lights green / amber / red, with tooltip. */
export function ScoreLamps({ score, lang }: { score: Score; lang: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {score.criteria.map(c => {
        const Icon = CRIT_ICON[c.key]
        return <Tip key={c.key} label={lang === 'en' ? c.en : c.tr}><Icon size={13} color={VERDICT_COLOR[c.verdict]} /></Tip>
      })}
    </span>
  )
}

export function ScoreBadge({ percent }: { percent: number }) {
  const color = percent >= 75 ? C.green : percent >= 50 ? C.amber : C.red
  return <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-md" style={{ background: `color-mix(in srgb, ${color} 10%, transparent)`, color }}>%{percent}</span>
}

export function JobCard({
  job, index, funnel, placement, past = [], allInstallments, candidates, placedIds, agents, employerAgentId, lookups, legalColor, lang, canSeeMoney, onEdit, onChanged,
}: {
  job: JobRow
  index: number
  funnel: FunnelRow[]
  placement: Placement | null
  /** Aynı talepte daha önce yerleşip ayrılanlar */
  past?: Placement[]
  allInstallments: Installment[]
  candidates: Map<number, MatchCandidate>
  placedIds: Set<number>
  agents: AgentLite[]
  employerAgentId: number | null
  lookups: Lookups
  legalColor: (name: string | null | undefined) => string | undefined
  lang: string
  canSeeMoney: boolean
  onEdit: () => void
  onChanged: () => void
}) {
  const supabase = createClient()
  const closed = job.stage === 'Yerleşti' || REQ_LOST.includes(job.stage ?? '')
  const [open, setOpen] = useState(!closed || (placement?.is_active ?? false))
  useEffect(() => {
    const anchor = `order-${job.id}`
    if (window.location.hash !== `#${anchor}`) return
    const frame = requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [job.id])
  const [showSuggest, setShowSuggest] = useState(false)
  // Yerleşme varsa aday listesi onun altında; istenirse kapatılır
  const [showFunnel, setShowFunnel] = useState(true)
  const listOpen = !placement || showFunnel
  const rank = (s: string) => (s === 'Yerleşti' ? 0 : s === 'Seçildi' ? 1 : FUNNEL_LOST.includes(s) ? 3 : 2)
  const people = [...funnel].sort((a, b) => rank(a.status) - rank(b.status))
  const [editingNote, setEditingNote] = useState<number | null>(null)
  const [noteText, setNoteText] = useState('')
  const [placing, setPlacing] = useState<number | null>(null)   // candidate id being placed
  const [editPlacement, setEditPlacement] = useState<Placement | null>(null)
  const [leaving, setLeaving] = useState(false)   // form "Ayrıldı" seçilince açıldı
  const [swapTo, setSwapTo] = useState<number | null>(null)   // ayrılanın yerine gelen aday
  const [busy, setBusy] = useState(false)

  const { isAdmin } = useLang()
  const deleteJob = async () => {
    if (placement) {
      notify(tx(lang, 'Bu talepte yerleştirme var. Önce yerleştirmeyi kaldırın ya da talebi "Vazgeçti" yapın.', 'This order has a placement. Remove the placement first, or mark the order as lost.'))
      return
    }
    const msg = funnel.length
      ? tx(lang, `Talep #${job.id} ve içindeki ${funnel.length} aday kaydı silinsin mi? Bu geri alınamaz.`, `Delete order #${job.id} and its ${funnel.length} applicant rows? This cannot be undone.`)
      : tx(lang, `Talep #${job.id} silinsin mi? Bu geri alınamaz.`, `Delete order #${job.id}? This cannot be undone.`)
    if (!await askConfirm(msg)) return
    const { error } = await supabase.from('requests').delete().eq('id', job.id)
    if (error) { notify(error.message); return }
    onChanged()
  }

  const inFunnel = useMemo(() => new Set(funnel.map(f => f.candidate_id)), [funnel])

  const suggestions = useMemo(() => {
    if (!showSuggest) return []
    return [...candidates.values()]
      .filter(c => !inFunnel.has(c.id) && isEligible(c, placedIds))
      .map(c => ({ c, score: scoreCandidate(job, c, legalColor(c.legal_status)) }))
      .sort((a, b) => b.score.percent - a.score.percent)
      .slice(0, 8)
  }, [showSuggest, candidates, inFunnel, placedIds, job, legalColor])

  // ---------- stage helpers ----------
  const flowStages = lookups.requestStages.filter(s => !REQ_LOST.includes(s.name))
  const stageIndex = (name: string | null) => flowStages.findIndex(s => s.name === name)
  async function advanceJob(target: string) {
    if (REQ_LOST.includes(job.stage ?? '')) return
    if (stageIndex(target) > stageIndex(job.stage)) await supabase.from('requests').update({ stage: target }).eq('id', job.id)
  }

  async function addCandidate(candidateId: number, status = 'Önerildi') {
    setBusy(true)
    const { error } = await supabase.from('request_candidates').insert({ request_id: job.id, candidate_id: candidateId, status })
    if (error) notify(error.message)
    else await advanceJob(JOB_STAGE_FOR[status])
    setBusy(false); onChanged()
  }

  async function setStatus(row: FunnelRow, status: string) {
    // Hâlâ çalışıyor görünen kişi ayrıldıysa önce yerleşme kapatılır: tarih, neden ve ücret orada sorulur
    if (status === 'Ayrıldı' && placement?.is_active && placement.candidate_id === row.candidate_id) { setLeaving(true); setEditPlacement(placement); return }
    if (status === 'Yerleşti' && !placement) { setPlacing(row.candidate_id); return }
    if (status === 'Yerleşti' && placement && placement.candidate_id !== row.candidate_id && !past.some(p => p.candidate_id === row.candidate_id)) { setSwapTo(row.candidate_id); return }
    setBusy(true)
    const { error } = await supabase.from('request_candidates').update({ status, updated_at: new Date().toISOString() }).eq('id', row.id)
    if (error) { setBusy(false); return notify(error.message) }
    if (JOB_STAGE_FOR[status]) await advanceJob(JOB_STAGE_FOR[status])
    const cand = candidates.get(row.candidate_id)
    if (CAND_AVAIL_FOR[status]) {
      await supabase.from('candidates').update({ availability: CAND_AVAIL_FOR[status] }).eq('id', row.candidate_id)
    } else if (FUNNEL_LOST.includes(status) && cand && ['Görüşme', 'Eşleşti'].includes(cand.availability ?? '')) {
      await supabase.from('candidates').update({ availability: 'Havuzda' }).eq('id', row.candidate_id).in('availability', ['Görüşme', 'Eşleşti'])
    }
    setBusy(false); onChanged()
  }

  async function saveNote(row: FunnelRow) {
    await supabase.from('request_candidates').update({ note: noteText || null, updated_at: new Date().toISOString() }).eq('id', row.id)
    setEditingNote(null); onChanged()
  }

  async function removeRow(row: FunnelRow) {
    if (!await askConfirm(tx(lang, 'Bu adayı bu talepten çıkarayım mı?', 'Remove this applicant from the order?'))) return
    await supabase.from('request_candidates').delete().eq('id', row.id)
    onChanged()
  }

  async function toggleFollowup(field: 'followup_week1' | 'followup_month1' | 'followup_month3') {
    if (!placement) return
    await supabase.from('matches').update({ [field]: !placement[field] }).eq('id', placement.id)
    onChanged()
  }

  async function requestReplacement() {
    if (!placement) return
    if (!await askConfirm(tx(lang, 'Garanti kapsamında aynı kriterlerle yeni bir talep açılsın mı?', 'Open a new order with the same criteria under guarantee?'))) return
    const { id: _id, created_at: _c, ...criteria } = job
    void _id; void _c
    const ins = await supabase.from('requests').insert({
      ...criteria, stage: 'Aday Aranıyor', is_active: true, alert_date: null, alert_time: null,
      notes: tx(lang, `Garanti değişimi — Talep #${job.id}, yerleşme #${placement.id}`, `Guarantee replacement — order #${job.id}, placement #${placement.id}`),
    })
    if (ins.error) return notify(ins.error.message)
    const up = await supabase.from('matches').update({ replacement_requested: true, replacement_requested_on: today() }).eq('id', placement.id)
    if (up.error) return notify(up.error.message)
    onChanged()
  }

  async function clearReplacement() {
    if (!placement) return
    if (!await askConfirm(tx(lang, 'Değişim talebi işareti kaldırılsın mı? Açılmış yeni talep varsa o kalır.', 'Remove the replacement flag? Any new order already opened stays.'))) return
    const { error } = await supabase.from('matches').update({ replacement_requested: false, replacement_requested_on: null }).eq('id', placement.id)
    if (error) return notify(error.message)
    onChanged()
  }

  // ---------- money ----------
  // Değişimde tahsil edilmemiş ücret yeni kişiye geçer; para alınmışsa ilk yerleşmede durur
  const feeOn = placement && !placement.bondlio_fee && placement.fee_waived_amount == null ? past.find(p => p.bondlio_fee || p.fee_waived_amount != null) ?? placement : placement
  const installments = allInstallments.filter(i => i.match_id === feeOn?.id)
  const feeCur = feeOn?.fee_currency ?? 'USD'
  const fee = Number(feeOn?.bondlio_fee ?? 0)
  const paidEquiv = installments.filter(i => i.paid).reduce((s, i) => s + Number(i.fee_equiv ?? (i.currency === feeCur ? i.amount : 0)), 0)
  const remaining = fee - paidEquiv
  const planned = installments.reduce((s, i) => s + Number(i.fee_equiv ?? (i.currency === feeCur ? i.amount : 0)), 0)

  const service = showName(job.service ?? '', lookups.services, lang)
  const placedCand = placement?.candidate_id ? candidates.get(placement.candidate_id) : undefined
  const gEnd = placement?.start_date ? addMonths(placement.start_date, GUARANTEE_MONTHS) : null
  const gLeft = daysUntil(gEnd)
  const inGuarantee = gLeft != null && gLeft >= 0 && !!placement?.is_active
  const statusColor = (s: string | null) => lookups.matchStatus.find(x => x.name === s)?.color ?? C.muted

  const agentName = (id: number | null | undefined) => (id ? agents.find(a => a.id === id)?.full_name ?? `#${id}` : null)
  // Kriter etiketleri (soluk değil, kutu içinde)
  const tags: string[] = [
    job.city ? showName(job.city, lookups.cities, lang) : '',
    job.home_type ? (lang === 'en' ? job.home_type.replace('kat)', job.home_type.includes('(1') ? 'floor)' : 'floors)') : job.home_type) : '',
    job.num_kids ? `${job.num_kids} ${tx(lang, 'kişi evde', 'at home')}` : '',
    job.other_help === true ? tx(lang, 'Evde başka yardımcı var', 'Other help at home') : job.other_help === false ? tx(lang, 'Başka yardımcı yok', 'No other help') : '',
    job.desired_nationality?.length ? job.desired_nationality.map(n => showName(n, lookups.nationalities, lang)).join(', ') : '',
    job.language_pref?.length ? job.language_pref.map(n => showName(n, lookups.languages, lang)).join(', ') : '',
    job.min_age || job.max_age ? `${job.min_age ?? '?'}–${job.max_age ?? '?'} ${tx(lang, 'yaş', 'yo')}` : '',
    job.desired_start ? `${tx(lang, 'Başlangıç', 'Start')} ${fmtDate(job.desired_start)}` : '',
  ].filter(Boolean)
  const extraServices = (job.responsibilities ?? []).map(n => showName(n, lookups.services, lang))
  const workColor = WORK_COLOR[job.work_type ?? ''] ?? 'var(--muted2)'

  return (
    <div id={`order-${job.id}`} className="scroll-mt-3 bg-white rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
      {/* ---------- Başlık ---------- */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-3" style={{ background: TINT.requests }}>
        <button onClick={() => setOpen(o => !o)} className="p-0.5 rounded hover:bg-white/60">
          {open ? <ChevronDown size={16} color={C.text} /> : <ChevronRight size={16} color={C.text} />}
        </button>
        <div className="flex-1 min-w-[240px] space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold" style={{ color: C.text }}>
              {tx(lang, 'Talep', 'Order')} {index}
              <span className="font-mono text-[11px] font-normal ml-1.5" style={{ color: C.muted }}>#{job.id}</span>
              <span> · {service || '—'}</span>
            </p>
            {job.work_type && (
              <span className="px-2 py-0.5 rounded-md text-xs font-bold" style={tinted(workColor)}>
                {showName(job.work_type, lookups.workTypes, lang)}
                {job.work_type.includes('Gündüzlü') && job.work_start && job.work_end && ` · ${job.work_start.slice(0, 5)}–${job.work_end.slice(0, 5)}`}
              </span>
            )}
            {job.max_salary ? (
              <Tip label={tx(lang, 'Maaş bütçesi', 'Salary budget')}>
                <span className="px-2 py-0.5 rounded-md text-xs font-bold" style={{ background: 'rgba(220,252,231,0.13)', color: '#8bb29a' }}>
                  {job.min_salary ? `${Number(job.min_salary).toLocaleString('tr-TR')}–` : ''}{fmtMoney(job.max_salary, job.salary_currency)}
                </span>
              </Tip>
            ) : null}
            <OutcomePill job={job} lang={lang} />
          </div>
          {(extraServices.length > 0 || tags.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {extraServices.map(n => (
                <span key={n} className="px-1.5 py-0.5 rounded-md text-[11px] font-medium" style={{ background: TINT.candidates, color: '#87bbb7' }}>+ {n}</span>
              ))}
              {tags.map(t => (
                <span key={t} className="px-1.5 py-0.5 rounded-md text-[11px]" style={{ background: 'var(--card)', border: `1px solid ${C.border}`, color: C.text }}>{t}</span>
              ))}
            </div>
          )}
          <JobNote text={job.notes} lang={lang} boxed />
        </div>
        <StageProgress stages={lookups.requestStages} current={job.stage} lost={REQ_LOST} lang={lang} />
        <div className="flex items-center gap-1">
          <Tip label={tx(lang, 'İş ilanı', 'Job offer')}>
            <Link href="/dashboard/reports" className="p-1.5 rounded-lg hover:bg-white/70 inline-flex"><Megaphone size={15} color="#daa984" /></Link>
          </Tip>
          <Tip label={tx(lang, 'Kriterleri düzenle', 'Edit criteria')}>
            <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-white/70"><Pencil size={15} color="var(--muted2)" /></button>
          </Tip>
          {isAdmin && (
            <Tip label={tx(lang, 'Talebi sil', 'Delete order')}>
              <button onClick={deleteJob} className="p-1.5 rounded-lg hover:bg-red-50"><Trash size={15} color={C.red} /></button>
            </Tip>
          )}
        </div>
      </div>

      <DateBoxes job={job} lang={lang} onChanged={onChanged} />

      {open && (
        <div className="divide-y divide-[var(--line2)]">
          {/* ---------- Yerleşme ---------- */}
          {placement && (
            <div className="p-3 sm:p-4">
             <div className="rounded-2xl p-3 sm:p-4" style={{ background: `color-mix(in srgb, ${placement.is_active ? C.green : '#e0b48f'} 7%, transparent)`, border: `1px solid color-mix(in srgb, ${placement.is_active ? C.green : '#e0b48f'} 38%, transparent)` }}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Initials name={placedCand?.full_name} tone="green" strong />
                <div className="flex-1 min-w-[180px]">
                  <p className="text-[11px]" style={{ color: placement.is_active ? 'var(--ink-ok)' : 'var(--ink-owe)' }}>{placement.is_active ? tx(lang, 'Yerleşen aday', 'Placed applicant') : tx(lang, 'Ayrılan aday', 'Applicant who left')}</p>
                  <Link href={`/dashboard/candidates/${placement.candidate_id}`} className="text-base font-semibold leading-tight hover:underline" style={{ color: C.text }}>{placedCand?.full_name ?? '—'}</Link>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                    {fmtDate(placement.start_date) || '—'} → {fmtDate(placement.end_date) || '…'}
                    {placement.salary != null && <> · {tx(lang, 'Maaş', 'Salary')}: {fmtMoney(placement.salary, placement.salary_currency)}</>}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5">
                  {([['followup_week1', tx(lang, '1. hafta araması', 'Week 1 call')], ['followup_month1', tx(lang, '1. ay araması', 'Month 1 call')], ['followup_month3', tx(lang, '3. ay araması', 'Month 3 call')]] as const).map(([f, label]) => (
                    <Tip key={f} label={`${label} — ${placement[f] ? tx(lang, 'yapıldı', 'done') : canSeeMoney ? tx(lang, 'tıkla: yapıldı', 'click: done') : tx(lang, 'yapılmadı', 'not done')}`}>
                      <button disabled={!canSeeMoney} onClick={() => toggleFollowup(f)}><PhoneCall size={14} color={placement[f] ? C.green : C.faint} /></button>
                    </Tip>
                  ))}
                </span>
                {gEnd && (
                  <Tip label={`${tx(lang, 'Garanti bitişi', 'Guarantee ends')}: ${fmtDate(gEnd)}`}>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: inGuarantee ? '#0EA5E9' : C.muted }}>
                      <ShieldCheck size={14} /> {inGuarantee ? tx(lang, `${gLeft} gün`, `${gLeft} days`) : tx(lang, 'bitti', 'over')}
                    </span>
                  </Tip>
                )}
                {placement.status && <Pill color={statusColor(placement.status)}>{showName(placement.status, lookups.matchStatus, lang)}</Pill>}
                {placement.replacement_requested && (
                  <Tip label={canSeeMoney ? tx(lang, 'İşareti kaldırmak için tıkla', 'Click to remove the flag') : tx(lang, 'Garanti değişimi', 'Guarantee replacement')}>
                    <button disabled={!canSeeMoney} onClick={clearReplacement} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                      style={{ background: 'rgba(254,243,199,0.13)', color: '#daa984' }}>
                      <RefreshCw size={11} /> {tx(lang, 'Değişim talep edildi', 'Replacement requested')}{placement.replacement_requested_on ? ` · ${fmtDate(placement.replacement_requested_on)}` : ''} {canSeeMoney && <X size={11} />}
                    </button>
                  </Tip>
                )}
                {canSeeMoney && inGuarantee && !placement.replacement_requested && (
                  <Tip label={tx(lang, 'Garanti değişimi: aynı kriterlerle yeni talep açılır', 'Guarantee replacement: opens a new order with the same criteria')}>
                    <button onClick={requestReplacement} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold hover:opacity-80"
                      style={{ background: 'rgba(224,242,254,0.13)', color: '#81b4d0' }}>
                      <RefreshCw size={11} /> {tx(lang, 'Değişim talebi ekle', 'Add replacement request')}
                    </button>
                  </Tip>
                )}
                {canSeeMoney && <Tip label={tx(lang, 'Yerleşmeyi düzenle', 'Edit placement')}>
                  <button onClick={() => setEditPlacement(placement)} className="p-1.5 rounded-lg hover:bg-white"><Pencil size={14} color="var(--muted2)" /></button>
                </Tip>}
              </div>

              {/* ---------- Ücret ve taksitler ---------- */}
              {canSeeMoney && feeOn && (
                <Installments title={candidates.get(feeOn.candidate_id ?? -1)?.full_name ?? '—'} placement={feeOn} installments={installments} fee={fee} feeCur={feeCur}
                  remaining={remaining} planned={planned} lang={lang} accounts={lookups.accounts} currencies={lookups.currencies}
                  onEditFee={() => setEditPlacement(feeOn)} onChanged={onChanged} />
              )}
             </div>
              {past.length > 0 && (
                <div className="mt-4 space-y-1.5">
                  <p className="text-xs font-semibold" style={{ color: C.muted }}>{tx(lang, 'Önceki yerleşmeler', 'Earlier placements')}</p>
                  {past.map(p => {
                    const next = [...past, placement].filter(x => x.id > p.id).sort((a, b) => a.id - b.id)[0]
                    const days = p.start_date && p.end_date ? Math.round((Date.parse(p.end_date) - Date.parse(p.start_date)) / 86400000) : null
                    return (
                      <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl px-3 py-2 text-xs" style={{ border: `1px solid ${C.border}`, color: 'var(--muted)' }}>
                        <Initials name={candidates.get(p.candidate_id ?? -1)?.full_name} tone="green" />
                        <Link href={`/dashboard/candidates/${p.candidate_id}`} className="text-sm font-medium hover:underline" style={{ color: C.text }}>{candidates.get(p.candidate_id ?? -1)?.full_name ?? '—'}</Link>
                        <span>{fmtDate(p.start_date) || '—'} → {fmtDate(p.end_date) || '…'}{days != null && days >= 0 ? tx(lang, ` · ${days} gün çalıştı`, ` · worked ${days} days`) : ''}</span>
                        {next && <Pill color="#87bac8">{tx(lang, 'Değişim', 'Replaced')} → {candidates.get(next.candidate_id ?? -1)?.full_name ?? '—'}</Pill>}
                        {p.status && <Pill color="#e0a3a5">{showName(p.status, lookups.matchStatus, lang)}</Pill>}
                        {canSeeMoney && <button type="button" onClick={() => setEditPlacement(p)} title={tx(lang, 'Düzenle', 'Edit')} className="ml-auto p-1"><Pencil size={13} color="var(--muted2)" /></button>}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* ---------- Adaylar ---------- */}
          <div className="px-4 py-3">
            <div className={`flex flex-wrap items-center gap-2 ${listOpen ? 'mb-2' : ''}`}>
              {placement ? (
                <button type="button" aria-expanded={listOpen} onClick={() => setShowFunnel(o => !o)} className="inline-flex items-center gap-1 text-xs font-semibold hover:underline" style={{ color: C.muted }}>
                  {listOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {tx(lang, 'Sunulan adaylar', 'Applicants sent')} ({funnel.length})
                </button>
              ) : (
                <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: C.muted }}>
                  {tx(lang, 'Adaylar', 'Applicants')} ({funnel.length})
                </p>
              )}
              <span className="flex-1" />
              {listOpen && <><CandidatePicker
                options={[...candidates.values()].filter(c => !inFunnel.has(c.id) && !placedIds.has(c.id) && c.availability !== 'Yerleşti')}
                countryName={code => showName(code, lookups.countries, lang)} cityName={name => showName(name, lookups.cities, lang)} lang={lang} disabled={busy}
                onPick={id => addCandidate(id, 'Sunuldu')} />
              <button onClick={() => setShowSuggest(s => !s)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold"
                style={showSuggest ? { background: C.brand, color: '#fff' } : tinted('#be9df6')}>
                <Sparkles size={12} /> {tx(lang, 'Öneriler', 'Suggestions')}
              </button></>}
            </div>

            {/* 🤖 Öneriler */}
            {listOpen && showSuggest && (
              <div className="mb-3 rounded-xl p-2" style={{ background: 'var(--menu-bg)', border: `1px solid ${C.border}` }}>
                {suggestions.length === 0 ? (
                  <p className="text-xs p-2" style={{ color: C.muted }}>{tx(lang, 'Uygun aday bulunamadı.', 'No eligible applicants.')}</p>
                ) : suggestions.map(({ c, score }) => (
                  <div key={c.id} className="flex flex-wrap items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-orange-50">
                    <ScoreBadge percent={score.percent} />
                    <span className="text-sm font-medium min-w-[150px]" style={{ color: C.text }}>{c.full_name}</span>
                    <span className="text-xs" style={{ color: 'var(--muted2)' }}>
                      {[showName(c.origin_country ?? '', lookups.countries, lang), showName(c.current_city ?? '', lookups.cities, lang), ageFrom(c.birth_date) != null ? `${ageFrom(c.birth_date)} ${tx(lang, 'yaş', 'yo')}` : null].filter(x => x && x !== '—').join(' · ')}
                    </span>
                    <span className="flex-1" />
                    <ScoreLamps score={score} lang={lang} />
                    <button onClick={() => addCandidate(c.id)} disabled={busy}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold" style={{ background: 'rgba(237,233,254,0.13)', color: '#b694ec' }}>
                      <Plus size={11} /> {tx(lang, 'Ekle', 'Add')}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Huni: satır satır, aralarında çizgi */}
            {!listOpen ? null : funnel.length === 0 ? (
              <p className="text-xs py-1" style={{ color: C.muted }}>{tx(lang, 'Henüz aday yok. "Öneriler" ile uygun adayları görün.', 'No applicants yet. Use "Suggestions".')}</p>
            ) : (
              <div className="rounded-xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
                <div className={`${FUNNEL_HEAD} px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide`} style={{ background: C.bg, color: C.muted }}>
                  <span>{tx(lang, 'Aday', 'Applicant')}</span>
                  <span>{tx(lang, 'Legal', 'Legal')}</span>
                  <span>{tx(lang, 'Uyum', 'Fit')}</span>
                  <span>{tx(lang, 'Notlar', 'Notes')}</span>
                  <span>{tx(lang, 'Durum', 'Status')}</span>
                  <span />
                </div>
                {people.map(row => {
                  const c = candidates.get(row.candidate_id)
                  const score = c ? scoreCandidate(job, c, legalColor(c.legal_status)) : null
                  const unavailable = c?.availability === 'Müsait Değil' && row.status !== 'Yerleşti'
                  const lost = FUNNEL_LOST.includes(row.status) || unavailable
                  const age = ageFrom(c?.birth_date ?? null)
                  const referringAgentId = c?.agent_id
                  const referringAgent = agentName(referringAgentId)
                  return (
                    <div key={row.id} className={`${FUNNEL_GRID} px-3 py-2 items-center`}
                      style={{ borderTop: `1px solid ${C.border}`, background: lost ? 'rgba(250,250,250,0.13)' : rank(row.status) < 2 ? `color-mix(in srgb, ${funnelColor(row.status)} 20%, transparent)` : 'var(--card)', opacity: lost ? 0.7 : 1 }}>
                      {/* aday */}
                      <div className="min-w-0 w-full md:w-auto">
                        <p className="text-sm font-semibold flex items-center gap-1.5 truncate" style={{ color: C.text, textDecoration: lost ? 'line-through' : undefined }}>
                          {c?.blacklist ? <BlacklistMark on lang={lang} size={13} /> : c?.yellow_card && <YellowCardMark lang={lang} size={13} />}
                          <Link href={`/dashboard/candidates/${row.candidate_id}`} className="hover:underline truncate">{c?.full_name ?? `#${row.candidate_id}`}</Link>
                        </p>

                        {unavailable && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ background: 'var(--line)', color: 'var(--muted2)' }}>
                            {tx(lang, 'Müsait değil', 'Unavailable')}
                          </span>
                        )}
                        <p className="text-[11px]" style={{ color: 'var(--muted2)' }}>
                          {[showName(c?.origin_country ?? '', lookups.countries, lang), age != null ? `${age} ${tx(lang, 'yaş', 'yo')}` : null].filter(x => x && x !== '—').join(' · ')}
                        </p>
                        {referringAgent && referringAgentId != null && (
                          <ReferringAgentBadge agentId={referringAgentId} name={referringAgent} />
                        )}
                      </div>
                      {/* legal */}
                      <span className="inline-flex items-center gap-1.5 text-[11px] min-w-0" style={{ color: C.text }}>
                        {c?.legal_status ? <><LegalDot color={legalColor(c.legal_status)} label={c.legal_status} /><span className="truncate">{showName(c.legal_status, lookups.legalStatus, lang)}</span></> : <span style={{ color: C.faint }}>—</span>}
                      </span>
                      {/* uyum */}
                      <span>{score && <Tip label={<ScoreLamps score={score} lang={lang} />}><ScoreBadge percent={score.percent} /></Tip>}</span>
                      {/* not */}
                      {editingNote === row.id ? (
                        <span className="flex items-center gap-1 min-w-0 w-full md:w-auto order-last md:order-none">
                          <input autoFocus value={noteText} onChange={e => setNoteText(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') saveNote(row); if (e.key === 'Escape') setEditingNote(null) }}
                            className="flex-1 min-w-0 px-2 py-1 rounded text-xs outline-none" style={{ border: `1px solid ${C.brand}` }}
                            placeholder={tx(lang, 'Notlar (ör. işveren reddetti: Türkçe bilmiyor)', 'Notes')} />
                          <button onClick={() => saveNote(row)}><CheckCircle2 size={15} color={C.green} /></button>
                        </span>
                      ) : (
                        <button onClick={() => { setEditingNote(row.id); setNoteText(row.note ?? '') }}
                          className="text-left text-xs inline-flex items-start gap-1 min-w-0 w-full md:w-auto order-last md:order-none" style={{ color: row.note ? C.text : C.muted }}>
                          <MessageSquare size={12} className="flex-shrink-0 mt-0.5" /> <span className="line-clamp-2">{row.note || tx(lang, 'notlar ekle', 'add notes')}</span>
                        </button>
                      )}
                      {/* durum */}
                      <select value={row.status} onChange={e => setStatus(row, e.target.value)} disabled={busy || (!canSeeMoney && row.status === 'Yerleşti')}
                        className="w-auto md:w-full ml-auto md:ml-0 px-2 py-1 rounded-full text-[11px] font-semibold outline-none cursor-pointer"
                        style={tinted(funnelColor(row.status))}>
                        {FUNNEL_GROUPS.map(g => (
                          <optgroup key={g.tr} label={tx(lang, g.tr, g.en)}>
                            {FUNNEL.filter(f => g.has(f.name) && (
                              row.status === f.name ||
                              (f.name === 'Ayrıldı'
                                ? canSeeMoney && (placement?.candidate_id === row.candidate_id || past.some(p => p.candidate_id === row.candidate_id))
                                : canSeeMoney || f.name !== 'Yerleşti')
                            )).map(f => <option key={f.name} value={f.name}>{lang === 'en' ? f.name_en : f.name}</option>)}
                          </optgroup>
                        ))}
                      </select>
                      {!canSeeMoney && row.status === 'Yerleşti' ? <span /> : <button onClick={() => removeRow(row)} className="p-1 rounded hover:bg-red-50 justify-self-end" title={tx(lang, 'Çıkar', 'Remove')}><X size={14} color={C.muted} /></button>}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {swapTo != null && placement && (
        <SwapPlacement
          old={{ id: placement.id, candidateId: placement.candidate_id, name: placedCand?.full_name ?? '—', start: placement.start_date,
            before: { end_date: placement.end_date, is_active: placement.is_active, status: placement.status, replacement_requested: placement.replacement_requested, replacement_requested_on: placement.replacement_requested_on ?? null } }}
          next={{ id: swapTo, name: candidates.get(swapTo)?.full_name ?? '—', agentId: candidates.get(swapTo)?.agent_id ?? null }}
          job={job} rowOf={cid => funnel.find(f => f.candidate_id === cid)?.id} lookups={lookups} lang={lang}
          onClose={() => setSwapTo(null)} onSaved={() => { setSwapTo(null); onChanged() }} />
      )}

      {(placing != null || editPlacement) && (
        <PlacementForm
          job={job}
          placement={editPlacement}
          leaving={leaving}
          collected={editPlacement ? placementMoney(editPlacement, allInstallments.filter(i => i.match_id === editPlacement.id)).paid : 0}
          candidateId={placing ?? editPlacement?.candidate_id ?? null}
          candidate={candidates.get(placing ?? editPlacement?.candidate_id ?? -1)}
          agents={agents}
          employerAgentId={employerAgentId}
          lookups={lookups}
          lang={lang}
          canSeeMoney={canSeeMoney}
          onClose={() => { setPlacing(null); setEditPlacement(null); setLeaving(false) }}
          onSaved={async () => {
            if (placing != null) {
              const row = funnel.find(f => f.candidate_id === placing)
              if (row) await supabase.from('request_candidates').update({ status: 'Yerleşti', updated_at: new Date().toISOString() }).eq('id', row.id)
              await supabase.from('candidates').update({ availability: 'Yerleşti' }).eq('id', placing)
              await supabase.from('requests').update({ stage: 'Yerleşti' }).eq('id', job.id)
            }
            setPlacing(null); setEditPlacement(null); setLeaving(false); onChanged()
          }}
        />
      )}
    </div>
  )
}

/* ====================================================================== */

type BoxKey = 'followup_1' | 'followup_2' | 'followup_3' | 'alert' | 'desired_start'

/** Talep notu (formdaki Notlar alanı): uzunsa ilk 3 satır görünür, tıklayınca tamamı açılır. boxed: dikkat çeken amber kutu. */
export function JobNote({ text, lang, boxed }: { text: string | null; lang: string; boxed?: boolean }) {
  const [full, setFull] = useState(false)
  const note = text?.trim()
  if (!note) return null
  const long = note.length > 280 || note.split('\n').length > 3
  return (
    <div className={boxed ? 'flex items-start gap-2 w-fit max-w-full rounded-xl px-3 py-2' : 'flex items-start gap-1.5 pt-0.5'}
      style={boxed ? {
        background: 'color-mix(in srgb, #F59E0B 18%, transparent)',
        border: '1px solid color-mix(in srgb, #F59E0B 55%, transparent)',
        borderLeft: '4px solid #F59E0B',
      } : undefined}>
      <StickyNote size={boxed ? 16 : 14} color={boxed ? '#F59E0B' : C.amber} className="flex-shrink-0 mt-0.5" />
      <div className="min-w-0 text-[13px]" style={{ color: C.text }}>
        <p className={`whitespace-pre-wrap break-words ${long && !full ? 'line-clamp-3' : ''}`}>
          <span className={boxed ? 'font-bold' : 'font-semibold'} style={boxed ? { color: 'color-mix(in srgb, #F59E0B 65%, var(--tx))' } : undefined}>{tx(lang, 'Notlar', 'Notes')}: </span>{note}
        </p>
        {long && (
          <button type="button" onClick={() => setFull(v => !v)} className="mt-0.5 text-xs font-semibold hover:underline" style={{ color: C.brand }}>
            {full ? tx(lang, 'Kısalt', 'Show less') : tx(lang, 'Devamını göster', 'Show more')}
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * SMT'deki planlanan / onaylanan / tamamlanan tarih kutuları gibi: her işin üstünde satış takip aramaları,
 * alarm ve istenen başlangıç. Kutuya tıklayınca tarih girilir; aramalar "yapıldı" diye işaretlenir.
 */
function DateBoxes({ job, lang, onChanged }: { job: JobRow; lang: string; onChanged: () => void }) {
  const supabase = createClient()
  const [edit, setEdit] = useState<BoxKey | null>(null)
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [done, setDone] = useState(false)

  const boxes: { key: BoxKey; label: string; date: string | null; time?: string | null; done?: boolean | null; icon: React.ComponentType<{ size?: number; color?: string }> }[] = [
    { key: 'followup_1', label: tx(lang, '1. arama', '1st call'), date: job.followup_1, done: job.followup_1_done, icon: PhoneCall },
    { key: 'followup_2', label: tx(lang, '2. arama', '2nd call'), date: job.followup_2, done: job.followup_2_done, icon: PhoneCall },
    { key: 'followup_3', label: tx(lang, '3. arama', '3rd call'), date: job.followup_3, done: job.followup_3_done, icon: PhoneCall },
    { key: 'alert', label: tx(lang, 'Alarm', 'Alert'), date: job.alert_date, time: job.alert_time, icon: Bell },
    { key: 'desired_start', label: tx(lang, 'İstenen başlangıç', 'Wanted start'), date: job.desired_start, icon: CalendarCheck },
  ]

  function open(b: (typeof boxes)[number]) {
    setEdit(b.key); setDate(b.date ?? today()); setTime(b.time?.slice(0, 5) ?? ''); setDone(!!b.done)
  }
  async function save(clear = false) {
    if (!edit) return
    const d = clear ? null : (date || null)
    const patch: Record<string, unknown> =
      edit === 'alert' ? { alert_date: d, alert_time: clear ? null : (time || null) }
        : edit === 'desired_start' ? { desired_start: d }
          : { [edit]: d, [`${edit}_done`]: clear ? false : done }
    const { error } = await supabase.from('requests').update(patch).eq('id', job.id)
    if (error) return notify(error.message)
    setEdit(null); onChanged()
  }
  async function quickDone(b: (typeof boxes)[number]) {
    await supabase.from('requests').update({ [`${b.key}_done`]: !b.done }).eq('id', job.id)
    onChanged()
  }

  const st = { background: 'var(--card)', border: `1px solid ${C.border}`, color: C.text }
  return (
    <div className="flex flex-wrap gap-2 px-4 py-2.5" style={{ borderTop: `1px solid ${C.border}` }}>
      {boxes.map(b => {
        const d = daysUntil(b.date)
        const isCall = b.key.startsWith('followup')
        // SMT renkleri: 🟠 planlı · ✅ yapıldı · 🔴 geçti · boş = kesikli
        const state = !b.date ? 'empty' : b.done ? 'done' : d != null && d < 0 ? (isCall || b.key === 'alert' ? 'late' : 'past') : d === 0 ? 'today' : 'planned'
        const color = { empty: C.muted, done: C.green, late: C.red, past: C.muted, today: '#e1a086', planned: '#D97706' }[state]
        const bg = { empty: 'var(--bg2)', done: 'rgba(236,253,245,0.13)', late: 'rgba(254,242,242,0.13)', past: C.bg, today: 'rgba(255,247,237,0.13)', planned: 'rgba(255,251,235,0.13)' }[state]
        const Icon = b.icon
        if (edit === b.key) {
          return (
            <div key={b.key} className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 rounded-xl" style={{ border: `1px solid ${C.brand}`, background: 'var(--card)' }}>
              <span className="text-[11px] font-semibold" style={{ color: C.text }}>{b.label}</span>
              <DateInput value={date} onValueChange={value => setDate(value)} className="px-1.5 py-0.5 rounded text-xs outline-none" style={st} autoFocus />
              {b.key === 'alert' && <input type="time" value={time} onChange={e => setTime(e.target.value)} className="px-1.5 py-0.5 rounded text-xs outline-none" style={st} />}
              {isCall && (
                <label className="inline-flex items-center gap-1 text-[11px]" style={{ color: C.text }}>
                  <input type="checkbox" checked={done} onChange={e => setDone(e.target.checked)} /> {tx(lang, 'yapıldı', 'done')}
                </label>
              )}
              <button onClick={() => save()} title={tx(lang, 'Kaydet', 'Save')}><CheckCircle2 size={15} color={C.green} /></button>
              {b.date && <button onClick={() => save(true)} title={tx(lang, 'Temizle', 'Clear')}><Trash2 size={13} color={C.red} /></button>}
              <button onClick={() => setEdit(null)} title={tx(lang, 'Vazgeç', 'Cancel')}><X size={14} color={C.muted} /></button>
            </div>
          )
        }
        return (
          <div key={b.key} className="flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-xl min-w-[118px]"
            style={{ background: bg, border: `1px ${state === 'empty' ? 'dashed' : 'solid'} ${state === 'empty' ? C.border : `color-mix(in srgb, ${color} 33%, transparent)`}` }}>
            {isCall && b.date ? (
              <Tip label={b.done ? tx(lang, 'Yapıldı — tıkla: geri al', 'Done — click to undo') : tx(lang, 'Tıkla: arama yapıldı', 'Click: call done')}>
                <button onClick={() => quickDone(b)}>{b.done ? <CheckCircle2 size={14} color={C.green} /> : <Circle size={14} color={color} />}</button>
              </Tip>
            ) : <Icon size={13} color={color} />}
            <button onClick={() => open(b)} className="text-left leading-tight flex-1">
              <span className="block text-[10px] uppercase tracking-wide font-semibold" style={{ color: C.muted }}>{b.label}</span>
              <span className="block text-xs font-semibold" style={{ color }}>
                {b.date ? `${fmtDate(b.date)}${b.time ? ` ${b.time.slice(0, 5)}` : ''}` : tx(lang, '+ tarih', '+ date')}
                {state === 'late' && <span className="font-normal"> · {tx(lang, 'geçti', 'overdue')}</span>}
                {state === 'today' && <span className="font-normal"> · {tx(lang, 'bugün', 'today')}</span>}
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
}


/** Fatura türü ve ücretin içindeki KDV. Ücret müşterinin ödediği toplamdır. */
function InvoiceSelect({ value, onChange, fee, cur, lang, big }: { big?: boolean; value: string; onChange: (v: string | null) => void; fee: number; cur: string; lang: string }) {
  const split = vatSplit(fee, value)
  return (
    <span className={big ? 'contents' : 'inline-flex flex-wrap items-center gap-2 text-xs'}>
      <select data-keep={big || undefined} value={value} onChange={e => onChange(e.target.value || null)} aria-label={tx(lang, 'Fatura', 'Invoice')} className={big ? 'h-10 w-[7.4rem] rounded-xl px-2 text-sm outline-none sm:w-36' : 'rounded-lg px-2 py-1 text-xs outline-none'}
        style={{ background: 'var(--card)', border: `1px solid ${value ? C.border : 'var(--ink-wait)'}`, color: value ? C.text : 'var(--ink-wait)' }}>
        <option value="">{tx(lang, 'Fatura seç', 'Set invoice')}</option>
        {INVOICE.map(i => <option key={i.key} value={i.key}>{tx(lang, i.tr, i.en)}</option>)}
      </select>
      {split && <span className={big ? 'basis-full text-xs' : ''} style={{ color: C.muted }}>{tx(lang, `${fmtMoney(split.net, cur)} + KDV ${fmtMoney(split.vat, cur)}`, `${fmtMoney(split.net, cur)} + VAT ${fmtMoney(split.vat, cur)}`)}</span>}
    </span>
  )
}

/** Fee, collected (in fee currency), remaining and scheduled for one placement. */
export function placementMoney(p: Placement, inst: Installment[]) {
  const feeCur = p.fee_currency ?? 'USD'
  const fee = Number(p.bondlio_fee ?? 0)
  const eq = (i: Installment) => Number(i.fee_equiv ?? (i.currency === feeCur ? i.amount : 0))
  const paid = inst.filter(i => i.paid).reduce((s, i) => s + eq(i), 0)
  const planned = inst.reduce((s, i) => s + eq(i), 0)
  return { fee, feeCur, paid, remaining: fee - paid, planned }
}

/** Kalan alınmadığında yerleşme notuna yazılan satırın başı */
const WAIVE_NOTE = 'Kalan alınmadı'

type InstForm = { amount: string; currency: string; fee_equiv: string; due_date: string; paid: boolean; paid_date: string; account: string; note: string }

export function Installments({ placement, installments, fee, feeCur, remaining, planned, lang, accounts, currencies, onEditFee, onChanged, title }: {
  title: string; placement: Placement; installments: Installment[]; fee: number; feeCur: string; remaining: number; planned: number; lang: string
  accounts: { id: number; name: string }[]; currencies: { id: number; code: string }[]; onEditFee: () => void; onChanged: () => void
}) {
  const supabase = createClient()
  const blank = (): InstForm => ({ amount: '', currency: feeCur, fee_equiv: '', due_date: today(), paid: false, paid_date: '', account: '', note: '' })
  const [editing, setEditing] = useState<number | null>(null)
  const [form, setForm] = useState<InstForm>(blank())
  const [busy, setBusy] = useState(false)
  const [planning, setPlanning] = useState(false)
  const set = (k: keyof InstForm, v: string | boolean) => setForm(f => ({ ...f, [k]: v }))
  const waived = placement.fee_waived_amount
  const noteLines = (placement.notes ?? '').split('\n')
  const waiveNote = noteLines.findLast(l => l.startsWith(WAIVE_NOTE))

  async function undoWaive() {
    if (busy || waived == null) return
    if (!await askConfirm(tx(lang,
      `"Kalanı alma" geri alınsın mı? ${fmtMoney(waived, feeCur)} yeniden alacak olarak görünür. Silinen taksitler geri gelmez.`,
      `Undo? ${fmtMoney(waived, feeCur)} becomes due again. Deleted instalments do not come back.`))) return
    setBusy(true)
    const { error } = await supabase.rpc('undo_placement_waiver', { p_match_id: placement.id })
    if (!error && waiveNote) {
      const { error: noteError } = await supabase.from('matches').update({ notes: noteLines.filter(l => l !== waiveNote).join('\n') || null }).eq('id', placement.id)
      if (noteError) notify(noteError.message)
    }
    setBusy(false)
    if (error) return notify(error.message)
    onChanged()
  }

  /** Tahsilat penceresi: tek taksit seçiliyse önce o kapanır. */
  async function collect(i?: Installment) {
    const r = await openMoney({
      dir: 'in', pick: 'm', debts: [{ key: 'm', label: title, remaining, currency: feeCur, matchId: placement.id }],
      ...(i ? { amount: Math.min(equivOf(i, feeCur), remaining), first: i.id } : {}),
    })
    if (r) onChanged()
  }

  async function setInvoice(v: string | null) {
    const { error } = await supabase.from('matches').update({ invoice_type: v }).eq('id', placement.id)
    if (error) return notify(error.message)
    onChanged()
  }

  function startEdit(i: Installment) {
    setEditing(i.id)
    setForm({
      amount: String(i.amount), currency: i.currency, fee_equiv: i.fee_equiv != null ? String(i.fee_equiv) : '',
      due_date: i.due_date ?? '', paid: i.paid, paid_date: i.paid_date ?? '', account: i.account ?? '', note: i.note ?? '',
    })
  }

  async function save() {
    const amount = Number(form.amount)
    if (!amount) return notify(tx(lang, 'Tutar girin.', 'Enter an amount.'))
    const sameCur = form.currency === feeCur
    const old = installments.find(i => i.id === editing)
    // Tutar değişmediyse borçtan düşen karşılık korunur (borcu kapatan ödemelerde tutardan farklı olabilir)
    const same = old && Number(old.amount) === amount && old.currency === form.currency
    const row = {
      amount, currency: form.currency,
      fee_equiv: sameCur ? (same && old.fee_equiv != null ? old.fee_equiv : amount) : (form.fee_equiv ? Number(form.fee_equiv) : null),
      due_date: form.due_date || null,
      paid: form.paid, paid_date: form.paid ? (form.paid_date || today()) : null,
      account: form.account || null, note: form.note || null,
    }
    setBusy(true)
    const { error } = await supabase.from('installments').update(row).eq('id', editing as number)
    setBusy(false)
    if (error) return notify(error.message)
    setEditing(null); onChanged()
  }

  async function togglePaid(i: Installment) {
    if (!i.paid) return collect(i)
    if (!await askConfirm(tx(lang, `${fmtMoney(i.amount, i.currency)} tahsilat geri alınsın mı? Hesaptan düşer ve yeniden bekleyen taksit olur.`, `Undo the ${fmtMoney(i.amount, i.currency)} payment? It leaves the account and becomes an open instalment again.`))) return
    const error = await undoCollection(i, feeCur)
    if (error) notify(error)
    onChanged()
  }
  async function remove(i: Installment) {
    if (!await askConfirm(tx(lang, `${i.seq}. taksit (${fmtMoney(i.amount, i.currency)}) silinsin mi?`, `Delete instalment ${i.seq}?`))) return
    const { error } = await supabase.from('installments').delete().eq('id', i.id)
    if (error) notify(error.message)
    if (editing === i.id) setEditing(null)
    onChanged()
  }
  const inputStyle = { background: 'var(--card)', border: `1px solid ${C.border}`, color: C.text }
  const editor = (
    <div className="flex flex-wrap items-center gap-2 p-2 rounded-lg" style={{ background: 'rgba(240,253,244,0.13)', border: '1px solid rgba(187,247,208,0.13)' }}>
      <input type="number" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder={tx(lang, 'Tutar', 'Amount')}
        className="w-24 px-2 py-1 rounded text-xs outline-none" style={inputStyle} autoFocus />
      <select value={form.currency} onChange={e => set('currency', e.target.value)} className="px-2 py-1 rounded text-xs outline-none" style={inputStyle}>
        {currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}
      </select>
      {form.currency !== feeCur && (
        <Tip label={tx(lang, `Ücret para birimindeki karşılığı (${feeCur}) — kalan bununla hesaplanır`, `Equivalent in ${feeCur}`)}>
          <input type="number" value={form.fee_equiv} onChange={e => set('fee_equiv', e.target.value)}
            placeholder={`≈ ${feeCur}`} className="w-20 px-2 py-1 rounded text-xs outline-none" style={inputStyle} />
        </Tip>
      )}
      <Tip label={tx(lang, 'Vade tarihi', 'Due date')}>
        <DateInput value={form.due_date} onValueChange={value => set('due_date', value)} className="px-2 py-1 rounded text-xs outline-none" style={inputStyle} />
      </Tip>
      <label className="inline-flex items-center gap-1 text-xs" style={{ color: C.text }}>
        <input type="checkbox" checked={form.paid} onChange={e => set('paid', e.target.checked)} /> {tx(lang, 'Ödendi', 'Paid')}
      </label>
      {form.paid && (
        <Tip label={tx(lang, 'Ödeme tarihi', 'Paid on')}>
          <DateInput value={form.paid_date || today()} onValueChange={value => set('paid_date', value)} className="px-2 py-1 rounded text-xs outline-none" style={inputStyle} />
        </Tip>
      )}
      <select value={form.account} onChange={e => set('account', e.target.value)} className="px-2 py-1 rounded text-xs outline-none" style={inputStyle}>
        <option value="">{tx(lang, 'Hesap', 'Account')}</option>
        {accounts.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
      </select>
      <input value={form.note} onChange={e => set('note', e.target.value)} placeholder={tx(lang, 'Notlar', 'Notes')}
        className="flex-1 min-w-[100px] px-2 py-1 rounded text-xs outline-none" style={inputStyle} />
      <button onClick={save} disabled={busy} className="px-3 py-1 rounded-lg text-xs font-semibold text-white" style={{ background: C.green }}>{tx(lang, 'Kaydet', 'Save')}</button>
      <button onClick={() => setEditing(null)} title={tx(lang, 'Vazgeç', 'Cancel')}><X size={14} color={C.muted} /></button>
    </div>
  )

  return (
    <div className="mt-3 rounded-2xl p-3" style={{ background: 'var(--bg2)', border: `1px solid ${C.border}` }}>
      <div className="flex flex-wrap items-center gap-3">
        <Wallet size={15} color={C.green} />
        {waived == null && <Tip label={tx(lang, 'Ücreti düzenle', 'Edit fee')}>
          <button onClick={onEditFee} className="text-sm inline-flex items-center gap-1 hover:underline" style={{ color: C.text }}>
            {tx(lang, 'Ücret', 'Fee')}: <b>{fee ? fmtMoney(fee, feeCur) : <span style={{ color: C.red }}>{tx(lang, 'girilmedi', 'not set')}</span>}</b>
            <Pencil size={11} color={C.muted} />
          </button>
        </Tip>}
        {waived != null && (
          <>
            <Pill color="#b694ec">{tx(lang, 'Kalan alınmadı', 'Rest not collected')}: {fmtMoney(waived, feeCur)}</Pill>
            {waiveNote && <span className="text-xs" style={{ color: C.muted }}>{waiveNote.slice(waiveNote.indexOf(': ') + 2)}</span>}
            <button type="button" onClick={undoWaive} disabled={busy} className="rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-900 disabled:opacity-50">
              {tx(lang, 'Geri al', 'Undo')}
            </button>
          </>
        )}
        <InvoiceSelect value={placement.invoice_type ?? ''} onChange={setInvoice} fee={fee} cur={feeCur} lang={lang} />
        {fee > 0 && (
          <>
            <span className="text-xs" style={{ color: C.green }}>{tx(lang, 'Tahsil', 'Collected')} {fmtMoney(fee - remaining, feeCur)}</span>
            {waived == null && <Pill color={remaining > 0 ? '#e1a086' : C.green}>{remaining > 0 ? `${tx(lang, 'Kalan', 'Due')} ${fmtMoney(remaining, feeCur)}` : tx(lang, 'Tamamı ödendi', 'Fully paid')}</Pill>}
            {planned < fee && remaining > 0 && (
              <span className="text-[11px]" style={{ color: C.amber }}>{tx(lang, `${fmtMoney(fee - planned, feeCur)} taksite bölünmedi`, `${fmtMoney(fee - planned, feeCur)} not scheduled`)}</span>
            )}
          </>
        )}
        <span className="flex-1" />
        {waived == null && fee > 0 && remaining > 0 && (
          <button type="button" onClick={() => setPlanning(true)} className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold" style={{ background: C.bg, color: C.text }}>
            <CalendarCheck size={12} /> {tx(lang, 'Tahsilat planı', 'Payment plan')}
          </button>
        )}
        {waived == null && remaining > 0 && <button type="button" onClick={() => collect()} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold brand-btn">
          <Plus size={12} /> {tx(lang, 'Tahsilat Ekle', 'Add payment')}
        </button>}
      </div>

      {installments.length > 0 && (
        <div className="mt-2 space-y-1">
          {installments.map(i => {
            if (waived == null && editing === i.id) return <div key={i.id}>{editor}</div>
            const late = !i.paid && !!i.due_date && (daysUntil(i.due_date) ?? 0) < 0
            const soon = !i.paid && !late && (daysUntil(i.due_date) ?? 99) <= 7
            const color = i.paid ? C.green : late ? C.red : C.text
            return (
              <div key={i.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl text-xs"
                style={{ background: `color-mix(in srgb, ${i.paid ? '#8bd1a5' : late ? '#ee9a9a' : soon ? '#e8c98f' : '#a9b8c0'} 12%, transparent)`, color }}>
                {waived != null ? <CheckCircle2 size={14} /> : <Tip label={i.paid ? tx(lang, 'Ödendi — tıkla: geri al', 'Paid — click to undo') : tx(lang, 'Tıkla: tahsilat ekle', 'Click: add payment')}>
                  <button onClick={() => togglePaid(i)}>{i.paid ? <CheckCircle2 size={14} /> : <Circle size={14} />}</button>
                </Tip>}
                <b className="w-5">{i.seq}.</b>
                <span className="font-semibold min-w-[90px]">{fmtMoney(i.amount, i.currency)}</span>
                {i.currency !== feeCur && i.fee_equiv != null && <span style={{ color: C.muted }}>≈ {fmtMoney(i.fee_equiv, feeCur)}</span>}
                <span style={{ color: C.muted }}>{tx(lang, 'vade', 'due')} {fmtDate(i.due_date) || '—'}</span>
                {i.paid && <span>· {tx(lang, 'ödendi', 'paid')} {fmtDate(i.paid_date)}</span>}
                {late && <span className="font-semibold">· {tx(lang, 'gecikti', 'overdue')}</span>}
                {i.account && <span style={{ color: C.muted }}>· {i.account}</span>}
                {i.note && <span className="truncate max-w-[200px]" style={{ color: C.muted }}>· {i.note}</span>}
                <span className="flex-1" />
                {waived == null && <><Tip label={tx(lang, 'Düzenle', 'Edit')}>
                  <button onClick={() => startEdit(i)} className="p-1 rounded hover:bg-white"><Pencil size={12} color="var(--muted2)" /></button>
                </Tip>
                <Tip label={tx(lang, 'Sil', 'Delete')}>
                  <button onClick={() => remove(i)} className="p-1 rounded hover:bg-white"><Trash2 size={12} color={C.red} /></button>
                </Tip></>}
              </div>
            )
          })}
        </div>
      )}

      {planning && <PlanDialog matchId={placement.id} title={title} remaining={remaining} currency={feeCur} startDate={placement.start_date} lang={lang}
        current={installments.filter(i => !i.paid).map(i => ({ due: i.due_date, amount: equivOf(i, feeCur) }))} onClose={() => setPlanning(false)} onSaved={() => { setPlanning(false); onChanged() }} />}
    </div>
  )
}

/* ====================================================================== */

function PlacementForm({ job, placement, leaving, candidateId, collected, candidate, agents, employerAgentId, lookups, lang, canSeeMoney, onClose, onSaved }: {
  job: JobRow; placement: Placement | null; candidateId: number | null; candidate?: MatchCandidate
  /** Kişi ayrıldı: form pasif ve bugünün bitiş tarihiyle açılır */
  leaving?: boolean
  /** Bu yerleşmede müşteriden alınmış para, ücretin para biriminde */
  collected: number
  employerAgentId: number | null
  agents: AgentLite[]; lookups: Lookups; lang: string; canSeeMoney: boolean; onClose: () => void; onSaved: () => void
}) {
  const supabase = createClient()
  const rateOf = (id: number | null) => agents.find(a => a.id === id)?.default_rate ?? null
  const candidateAgentId = candidate?.agent_id ?? null
  const [f, setF] = useState({
    start_date: placement?.start_date ?? today(),
    end_date: placement?.end_date ?? (leaving ? today() : ''),
    salary: String((placement ? placement.salary : (job.max_salary ?? job.min_salary)) ?? ''),
    salary_currency: (placement ? placement.salary_currency : job.salary_currency) ?? 'USD',
    status: placement?.status ?? 'Devam Ediyor',
    is_active: leaving ? false : placement?.is_active ?? true,
    replacement_requested: placement?.replacement_requested ?? false,
    replacement_requested_on: placement?.replacement_requested_on ?? '',
    bondlio_fee: placement ? String(placement.bondlio_fee ?? '') : null,
    fee_currency: placement ? (placement.fee_currency ?? 'USD') : null,
    employer_agent_id: String((placement ? placement.employer_agent_id : employerAgentId) ?? ''),
    employer_agent_rate: String((placement ? placement.employer_agent_rate : rateOf(employerAgentId)) ?? ''),
    employer_agent_paid: placement?.employer_agent_paid ?? false,
    candidate_agent_id: String((placement ? placement.candidate_agent_id : candidateAgentId) ?? ''),
    candidate_agent_rate: String((placement ? placement.candidate_agent_rate : rateOf(candidateAgentId)) ?? ''),
    candidate_agent_paid: placement?.candidate_agent_paid ?? false,
    invoice_type: placement?.invoice_type ?? '',
    notes: placement?.notes ?? '',
  })
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof f, v: unknown) => setF(s => ({ ...s, [k]: v }))
  const num = (v: string) => (v === '' ? null : Number(v))
  const feeAmount = f.bondlio_fee ?? f.salary
  const feeCurrency = f.fee_currency ?? f.salary_currency
  // "Kalanı alma": müşteriden kalan ücretten vazgeçilir, nedeni yerleşmenin notlarına yazılır
  const [drop, setDrop] = useState(false)
  const [dropReason, setDropReason] = useState('')
  const left = Math.round(((Number(feeAmount) || 0) - collected) * 100) / 100
  const canDrop = !!placement && placement.fee_waived_amount == null && feeCurrency === (placement.fee_currency ?? 'USD') && left > 0

  async function save() {
    const leavingNow = !!placement?.is_active && !f.is_active   // bu kayıtla ayrılıyor
    if (leavingNow && (!f.status || ['Devam Ediyor', 'Tehlike Çanları'].includes(f.status))) {
      return notify(tx(lang, 'Durum kısmından ayrılma nedenini seçin.', 'Choose the leaving reason under Status.'))
    }
    if (leavingNow && (!f.end_date || f.end_date < f.start_date)) {
      return notify(tx(lang, 'Başlangıçtan önce olmayan bir bitiş tarihi girin.', 'Enter an end date on or after the start date.'))
    }
    const dropping = canDrop && drop
    if (dropping) {
      if (!dropReason.trim()) return notify(tx(lang, 'Kalanı neden almadığınızı yazın.', 'Enter why the rest is not collected.'))
      const amount = fmtMoney(left, feeCurrency)
      if (!await askConfirm(tx(lang, `Kalan ${amount} müşteriden alınmayacak. Onaylıyor musunuz?`, `The remaining ${amount} will not be collected. Continue?`))) return
    }
    setSaving(true)
    const base = {
      start_date: f.start_date || null, end_date: f.end_date || null,
      salary: num(f.salary), salary_currency: f.salary_currency, status: f.status, is_active: f.is_active, replacement_requested: f.replacement_requested,
      replacement_requested_on: f.replacement_requested ? (f.replacement_requested_on || today()) : null, notes: f.notes || null,
    }
    const money = canSeeMoney ? {
      invoice_type: f.invoice_type || null,
      ...(placement?.fee_waived_amount == null ? { bondlio_fee: num(feeAmount), fee_currency: feeCurrency } : {}),
      employer_agent_id: num(f.employer_agent_id), employer_agent_rate: num(f.employer_agent_rate), employer_agent_paid: f.employer_agent_paid,
      candidate_agent_id: num(f.candidate_agent_id), candidate_agent_rate: num(f.candidate_agent_rate), candidate_agent_paid: f.candidate_agent_paid,
    } : {}
    const { error } = placement
      ? await supabase.from('matches').update({ ...base, ...money }).eq('id', placement.id)
      : await supabase.from('matches').insert({
        ...base, ...money, request_id: job.id, employer_id: job.employer_id, candidate_id: candidateId,
        service_type: job.service, work_type: job.work_type,
      })
    if (!error && leavingNow && placement.candidate_id != null) {
      // Aday boşa çıkar: talepte "Ayrıldı" yazar, başka yerde çalışmıyorsa havuza döner
      const cid = placement.candidate_id
      const [row, other] = await Promise.all([
        supabase.from('request_candidates').update({ status: 'Ayrıldı', updated_at: new Date().toISOString() }).eq('request_id', job.id).eq('candidate_id', cid).in('status', ['Yerleşti', 'Seçildi']),
        supabase.from('matches').select('id').eq('candidate_id', cid).eq('is_active', true).limit(1),
      ])
      const pool = !other.error && !other.data.length
        ? await supabase.from('candidates').update({ availability: 'Havuzda' }).eq('id', cid).in('availability', ['Yerleşti', 'Eşleşti']) : null
      const failed = row.error ?? other.error ?? pool?.error
      if (failed) notify(failed.message)
    }
    if (!error && dropping) {
      const { data: waived, error: dropError } = await supabase.rpc('waive_placement_balance', { p_match_id: placement!.id })
      if (dropError) { setSaving(false); return notify(dropError.message) }
      const line = `${WAIVE_NOTE} (${fmtMoney(Number(waived), feeCurrency)}): ${dropReason.trim()}`
      const { error: noteError } = await supabase.from('matches').update({ notes: [f.notes.trim(), line].filter(Boolean).join('\n') }).eq('id', placement!.id)
      if (noteError) notify(noteError.message)
    }
    setSaving(false)
    if (error) return notify(error.message)
    onSaved()
  }

  const fee = (Number(feeAmount) || 0) + Number(placement?.fee_waived_amount ?? 0)
  const share = (r: string) => Math.round(fee * (Number(r) || 0)) / 100
  const input = 'w-full px-3 py-2 rounded-lg text-sm outline-none'
  const st = { border: `1px solid ${C.border}`, color: C.text }
  const lbl = 'block text-xs text-[var(--muted)] mb-1.5'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.4)' }} onMouseDown={onClose}>
      <div className="pop w-full max-w-xl" onMouseDown={e => e.stopPropagation()}>
        <div className="pop-head">
          <h3>
            {placement ? tx(lang, 'Yerleşmeyi düzenle', 'Edit placement') : tx(lang, 'Yerleştir', 'Place')} — {candidate?.full_name ?? ''}
          </h3>
          <button onClick={onClose}><X size={18} color={C.muted} /></button>
        </div>
        <div className="pop-body space-y-5">
          <Section icon={<UserCheck size={15} strokeWidth={1.5} color="var(--brand)" />} title={tx(lang, 'Yerleşme', 'Placement')}><div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className={lbl}>{tx(lang, 'Başlangıç', 'Start')}</label><DateInput value={f.start_date} onValueChange={value => set('start_date', value)} className={input} style={st} /></div>
            <div><label className={lbl}>{tx(lang, 'Bitiş', 'End')}</label><DateInput value={f.end_date} onValueChange={value => set('end_date', value)} className={input} style={st} /></div>
            <div><label className={lbl}>{tx(lang, 'Maaş', 'Salary')}</label>
              <div className="flex gap-2">
                <input type="number" value={f.salary} onChange={e => set('salary', e.target.value)} className={input} style={st} />
                <select value={f.salary_currency} onChange={e => set('salary_currency', e.target.value)} className="px-2 rounded-lg text-sm outline-none" style={st}>
                  {lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}
                </select>
              </div>
            </div>
            <div><label className={lbl}>{tx(lang, 'Durum', 'Status')}</label>
              <select value={f.status} onChange={e => set('status', e.target.value)} className={input} style={st}>
                {lookups.matchStatus.map(s => <option key={s.id} value={s.name}>{showName(s.name, lookups.matchStatus, lang)}</option>)}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          <Toggle on={!!f.is_active} onChange={v => set('is_active', v)} color="#8bd1a5" offRed label={f.is_active ? tx(lang, 'Aktif (çalışıyor)', 'Active (working)') : tx(lang, 'Pasif (çalışmıyor)', 'Passive (not working)')} />
          {placement && (
            <Toggle on={!!f.replacement_requested} onChange={v => set('replacement_requested', v)} label={f.replacement_requested ? tx(lang, 'Değişim talep edildi', 'Replacement requested') : tx(lang, 'Değişim talebi yok', 'No replacement request')} />
          )}
          {placement && f.replacement_requested && (
            <input type="date" value={f.replacement_requested_on} onChange={e => set('replacement_requested_on', e.target.value)}
              aria-label={tx(lang, 'Değişim talep tarihi', 'Replacement request date')}
              className="px-3 text-sm outline-none" style={{ color: C.text }} />
          )}
          </div>
          </div></Section>

          {canSeeMoney && (
            <Section tint="#8bd1a5" icon={<Wallet size={15} strokeWidth={1.5} color="#8bd1a5" />} title={tx(lang, 'Ücret (bir kez girilir)', 'Fee (entered once)')}><div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <input type="number" disabled={placement?.fee_waived_amount != null} value={feeAmount} onChange={e => set('bondlio_fee', e.target.value)} placeholder={tx(lang, 'Bondlio ücreti', 'Bondlio fee')} className="w-16 min-w-0 flex-1 rounded-lg px-2 py-2 text-sm outline-none sm:px-3" style={st} />
                <select disabled={placement?.fee_waived_amount != null} value={feeCurrency} onChange={e => set('fee_currency', e.target.value)} className="px-2 rounded-lg text-sm outline-none" style={st}>
                  {lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}
                </select>
                <InvoiceSelect big value={f.invoice_type} onChange={v => set('invoice_type', v ?? '')} fee={fee} cur={feeCurrency} lang={lang} />
              </div>
              {canDrop && (
                <div className="space-y-2.5">
                  <Toggle on={drop} onChange={setDrop} color="#e0a3a5" label={tx(lang, `Kalanı alma (${fmtMoney(left, feeCurrency)})`, `Don't collect the rest (${fmtMoney(left, feeCurrency)})`)} />
                  {drop && (
                    <div>
                      <label className={lbl}>{tx(lang, 'Nedeni', 'Reason')} *</label>
                      <input value={dropReason} onChange={e => setDropReason(e.target.value)} placeholder={tx(lang, 'ör. çalışan erken ayrıldı', 'e.g. the worker left early')} className={input} style={st} />
                      <p className="mt-1.5 text-[11px]" style={{ color: C.muted }}>{tx(lang, 'Alınan ödemeler kalır, ödenmemiş taksitler ve ödenmemiş aracı komisyonu iptal olur. Karttan geri alabilirsiniz.', 'Payments received stay; unpaid instalments and unpaid agent commission are cancelled. You can undo it on the card.')}</p>
                    </div>
                  )}
                </div>
              )}
              {(['employer', 'candidate'] as const).map(side => {
                const agentId = f[`${side}_agent_id`]
                const paid = f[`${side}_agent_paid`]
                const cancelled = placement?.fee_waived_amount != null && !paid
                const commission = share(f[`${side}_agent_rate`])
                const label = side === 'employer' ? tx(lang, 'İşveren Aracısı', 'Employer Agent') : tx(lang, 'Aday Aracısı', 'Applicant Agent')
                return (
                  <fieldset key={side} className="space-y-2">
                    <legend className="mb-1.5 text-xs text-[var(--muted)]">{label}</legend>
                    <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
                      <select aria-label={label} value={agentId} onChange={e => {
                        const id = e.target.value
                        setF(current => ({
                          ...current,
                          [`${side}_agent_id`]: id,
                          [`${side}_agent_rate`]: String(rateOf(num(id)) ?? ''),
                          [`${side}_agent_paid`]: false,
                        }))
                      }} className={input} style={st}>
                        <option value="">{tx(lang, 'Aracı yok', 'No agent')}</option>
                        {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}{a.active === false ? tx(lang, ' (pasif)', ' (inactive)') : ''}</option>)}
                      </select>
                      <input type="number" aria-label={tx(lang, 'Komisyon oranı (%)', 'Commission rate (%)')} disabled={!agentId}
                        value={f[`${side}_agent_rate`]} onChange={e => set(`${side}_agent_rate`, e.target.value)} placeholder="%" className={input} style={st} />
                    </div>
                    {agentId && cancelled && <Pill color="var(--muted2)">{tx(lang, 'Komisyon iptal edildi', 'Commission cancelled')}</Pill>}
                    {agentId && !cancelled && (commission > 0 || paid) && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-medium">{fmtMoney(commission, feeCurrency)}</span>
                        <Pill color={paid ? '#8ac09e' : '#c9a087'}>{paid ? tx(lang, 'Ödendi', 'Paid') : tx(lang, 'Ödenmedi', 'Unpaid')}</Pill>
                        <button type="button" className="ml-auto rounded-md border border-gray-200 px-2 py-1 font-medium hover:bg-gray-50"
                          onClick={async () => {
                            if (paid) {
                              if (placement && await hasCommissionPayment(placement.id, side)) {
                                notify(tx(lang, 'Bu komisyonun ödeme kaydı var. Geri almak için Giderler sayfasından ödemeyi silin.', 'This commission has a recorded payment. To undo it, delete the payment on the Expenses page.'))
                                return
                              }
                              if (await askConfirm(tx(lang, 'Ödeme işareti kaldırılsın mı? Giderlere yazılmış ödeme kaydı silinmez; gerekirse Giderler sayfasından silin.', 'Mark as unpaid? The expense already recorded is kept; delete it on the Expenses page if needed.'))) set(`${side}_agent_paid`, false)
                              return
                            }
                            // Ödeme hemen Giderler'e yazılır; bunun için yerleşme ve aracı kaydedilmiş olmalı
                            if (!placement || String(placement[`${side}_agent_id`] ?? '') !== agentId) {
                              notify(tx(lang, 'Önce yerleşmeyi bu aracıyla kaydedin, sonra ödemeyi girin.', 'Save the placement with this agent first, then record the payment.'))
                              return
                            }
                            const r = await payCommission({
                              matchId: placement.id, side, agentName: agents.find(a => a.id === Number(agentId))?.full_name ?? `#${agentId}`,
                              currency: placement.fee_currency ?? 'USD', about: candidate?.full_name, lang,
                            })
                            if (r && r.left <= 0.05) set(`${side}_agent_paid`, true)
                          }}>
                          {paid ? tx(lang, 'Ödeme işaretini kaldır', 'Mark as unpaid') : tx(lang, 'Ödendi olarak işaretle', 'Mark as paid')}
                        </button>
                      </div>
                    )}
                  </fieldset>
                )
              })}
            </div></Section>
          )}

          <Section icon={<MessageSquare size={15} strokeWidth={1.5} color="var(--brand)" />} title={tx(lang, 'Notlar', 'Notes')}>
            <textarea aria-label={tx(lang, 'Notlar', 'Notes')} rows={2} value={f.notes} onChange={e => set('notes', e.target.value)} className={`${input} resize-y`} style={st} />
          </Section>
        </div>
        <div className="pop-foot">
          <button type="button" onClick={onClose} className="pop-cancel">{tx(lang, 'İptal', 'Cancel')}</button>
          <button type="button" onClick={save} disabled={saving} className="pop-save">{saving ? '…' : tx(lang, 'Kaydet', 'Save')}</button>
        </div>
      </div>
    </div>
  )
}

/* ====================================================================== */

/** Harfleri sadeleştir: büyük/küçük, Türkçe ve aksanlı harfler fark etmesin. */
const fold = (v: string) => v.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')

/** Yazdıkça arayan aday seçici: adın, ülkenin, telefonun ya da numaranın herhangi bir yerinde geçenleri getirir. */
function CandidatePicker({ options, countryName, cityName, lang, disabled, onPick }: {
  options: MatchCandidate[]; countryName: (code: string) => string; cityName: (name: string) => string; lang: string; disabled: boolean; onPick: (id: number) => void
}) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  // Liste kartın dışına (sayfanın en üstüne) açılır; böylece alttaki talep kartının arkasında kalmaz
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean } | null>(null)
  useEffect(() => {
    if (!open) return
    const place = () => {
      const r = box.current?.getBoundingClientRect()
      if (!r) return
      const width = Math.max(r.width, Math.min(420, window.innerWidth - 16))
      const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8))
      const up = window.innerHeight - r.bottom < 300 && r.top > window.innerHeight - r.bottom
      setPos({ top: up ? r.top - 4 : r.bottom + 4, left, width, up })
    }
    place()
    const close = (e: MouseEvent) => {
      const t = e.target as Node
      if (!box.current?.contains(t) && !menu.current?.contains(t)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open])
  const list = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean)
    const digits = q.replace(/\D/g, '')
    return options
      .map(c => ({ c, country: c.origin_country ? countryName(c.origin_country) : '' }))
      .filter(({ c, country }) => {
        if (!words.length) return true
        const hay = fold(`${c.full_name} ${country} #${c.id}`)
        if (words.every(w => hay.includes(w))) return true
        return digits.length >= 3 && (c.phone ?? '').replace(/\D/g, '').includes(digits)
      })
      .sort((a, b) => {
        const f = fold(q.trim())
        const sa = f && fold(a.c.full_name).startsWith(f) ? 0 : 1
        const sb = f && fold(b.c.full_name).startsWith(f) ? 0 : 1
        return sa - sb || a.c.full_name.localeCompare(b.c.full_name, 'tr')
      })
      .slice(0, 30)
  }, [q, options, countryName])
  const pick = (id: number) => { onPick(id); setQ(''); setOpen(false); setHi(0) }
  return (
    <div ref={box} className="relative w-full sm:w-[260px]">
      <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg" style={{ background: C.bg, border: `1px solid ${C.border}` }}>
        <Search size={12} color={C.muted} />
        <input value={q} disabled={disabled} placeholder={tx(lang, '+ Aday ekle: adını yaz…', '+ Add applicant: type a name…')}
          onChange={e => { setQ(e.target.value); setOpen(true); setHi(0) }} onFocus={() => setOpen(true)}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, list.length - 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)) }
            else if (e.key === 'Enter' && list[hi]) { e.preventDefault(); pick(list[hi].c.id) }
            else if (e.key === 'Escape') setOpen(false)
          }}
          className="flex-1 min-w-0 bg-transparent text-xs outline-none" style={{ color: C.text }} />
        {q && <button type="button" onClick={() => { setQ(''); setHi(0) }}><X size={12} color={C.muted} /></button>}
      </div>
      {open && pos && createPortal(
        <div ref={menu} className="fixed z-[60] max-h-72 overflow-y-auto rounded-xl bg-white shadow-lg"
          style={{ border: `1px solid ${C.border}`, left: pos.left, width: pos.width, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}>
          {list.length === 0 ? (
            <p className="px-3 py-2 text-xs" style={{ color: C.muted }}>{tx(lang, 'Eşleşen aday yok', 'No matching applicant')}</p>
          ) : list.map(({ c, country }, k) => (
            <button key={c.id} type="button" onMouseDown={e => e.preventDefault()} onClick={() => pick(c.id)} onMouseEnter={() => setHi(k)}
              className="w-full text-left px-3 py-1.5 text-xs flex items-center gap-2" style={{ background: k === hi ? 'var(--color-orange-50)' : undefined, color: C.text }}>
              {c.blacklist ? <BlacklistMark on lang={lang} size={12} /> : c.yellow_card && <YellowCardMark lang={lang} size={12} />}
              <span className="font-medium truncate">{c.full_name}</span>
              <span className="ml-auto shrink-0" style={{ color: 'var(--muted2)' }}>
                {[country, c.current_city ? cityName(c.current_city) : '', ageFrom(c.birth_date) != null ? `${ageFrom(c.birth_date)} ${tx(lang, 'yaş', 'yo')}` : ''].filter(x => x && x !== '—').join(' · ')}
              </span>
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  )
}
