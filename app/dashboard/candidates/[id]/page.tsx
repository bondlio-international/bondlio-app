'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePageName } from '@/lib/page-title'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft, Pencil, Phone, Mail, MapPin, FolderOpen, ClipboardList, Sparkles, UserCheck, StickyNote,
  Cigarette, Wine, Waves, PawPrint, ArrowRightFromLine, Languages, BookOpen, Briefcase, Wallet, CalendarClock, Plus, ShieldCheck, Building2, Handshake, MessageSquare
} from 'lucide-react'
import { WhatsAppIcon } from '@/components/WhatsAppIcon'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { useLang } from '@/lib/LangContext'
import { showName } from '@/lib/i18n'
import { countryFromNationality } from '@/lib/candidate-origin'
import { CandidateModal, type Candidate } from '@/components/CandidateForm'
import type { JobRow } from '@/components/JobForm'
import { FUNNEL, FUNNEL_LOST, JobNote, ScoreBadge, ScoreLamps } from '@/components/JobCard'
import { scoreCandidate, type MatchCandidate } from '@/lib/matching'
import { notify } from '@/components/Dialogs'
import {
  Initials, C, TINT, tx, Card, Stars, BlacklistMark, YellowCardMark, CardTag, LegalDot, Lamp, Pill, StageProgress, Tip, fmtDate, fmtMoney, ageFrom, daysUntil,
  REQ_LOST, CAND_LOST, isOpenRequest, AgentChips,
} from '@/components/ui'

type EmpLite = { id: number; full_name: string; city: string | null; blacklist: boolean | null }
type JobWithEmp = JobRow & { employers: EmpLite | null }
type Membership = { id: number; request_id: number; status: string; note: string | null; created_at: string; updated_at: string; requests: JobWithEmp | null }
type Placement = {
  id: number; employer_id: number | null; request_id: number | null; start_date: string | null; end_date: string | null
  status: string | null; is_active: boolean | null; salary: number | null; salary_currency: string | null; service_type: string | null
  employers: { full_name: string } | null
}
type Tab = 'jobs' | 'fit' | 'placements' | 'notes'

const GUARANTEE_MONTHS = 3
const addMonths = (d: string, m: number) => { const x = new Date(d); x.setMonth(x.getMonth() + m); return x.toISOString().slice(0, 10) }
const funnelColor = (s: string) => FUNNEL.find(f => f.name === s)?.color ?? C.muted

export default function CandidateCardPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const supabase = createClient()
  const { lookups, legalColor } = useLookups()
  const { lang } = useLang()

  const [cand, setCand] = useState<Candidate | null>(null)
  usePageName(cand?.full_name)
  const [members, setMembers] = useState<Membership[]>([])
  const [placements, setPlacements] = useState<Placement[]>([])
  const [openJobs, setOpenJobs] = useState<JobWithEmp[]>([])
  const [isPlaced, setIsPlaced] = useState(false)
  const [agents, setAgents] = useState<Map<number, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('jobs')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const cid = Number(id)
    const [{ data: c }, { data: m }, { data: p }, { data: j }, { data: ag }] = await Promise.all([
      supabase.from('candidates').select('*').eq('id', cid).single(),
      supabase.from('request_candidates').select('*, requests(*, employers(id, full_name, city, blacklist))').eq('candidate_id', cid).order('updated_at', { ascending: false }),
      supabase.from('matches').select('id, employer_id, request_id, start_date, end_date, status, is_active, salary, salary_currency, service_type, employers(full_name)').eq('candidate_id', cid).order('start_date', { ascending: false }),
      supabase.from('requests').select('*, employers(id, full_name, city, blacklist)').order('created_at', { ascending: false }),
      supabase.from('agents').select('id, full_name'),
    ])
    setCand(c as Candidate | null)
    setMembers((m ?? []) as unknown as Membership[])
    setPlacements((p ?? []) as unknown as Placement[])
    setOpenJobs(((j ?? []) as unknown as JobWithEmp[]).filter(isOpenRequest))
    setIsPlaced((p ?? []).some(x => x.is_active))
    setAgents(new Map((ag ?? []).map(a => [a.id, a.full_name])))
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  const inJobs = useMemo(() => new Set(members.map(m => m.request_id)), [members])
  const fits = useMemo(() => {
    if (!cand) return []
    return openJobs
      .filter(j => !inJobs.has(j.id))
      .map(j => ({ j, score: scoreCandidate(j, cand as unknown as MatchCandidate, legalColor(cand.legal_status)) }))
      .sort((a, b) => b.score.percent - a.score.percent)
  }, [openJobs, inJobs, cand, legalColor])

  async function addToJob(job: JobWithEmp) {
    if (!cand) return
    setBusy(true)
    const { error } = await supabase.from('request_candidates').insert({ request_id: job.id, candidate_id: cand.id, status: 'Önerildi' })
    if (error) { setBusy(false); return notify(error.message) }
    // işin aşamasını en az "Aday Aranıyor"a getir
    const flow = lookups.requestStages.filter(s => !REQ_LOST.includes(s.name)).map(s => s.name)
    if (flow.indexOf(job.stage ?? '') < flow.indexOf('Aday Aranıyor')) await supabase.from('requests').update({ stage: 'Aday Aranıyor' }).eq('id', job.id)
    setBusy(false); load()
  }

  if (loading) return <div className="p-12 text-center text-gray-400">{tx(lang, 'Yükleniyor...', 'Loading...')}</div>
  if (!cand) return (
    <div className="p-12 text-center text-gray-400">
      {tx(lang, 'Aday bulunamadı.', 'Applicant not found.')} <Link href="/dashboard/candidates" className="underline">{tx(lang, 'Listeye dön', 'Back to list')}</Link>
    </div>
  )

  const age = ageFrom(cand.birth_date)
  const whatsappNumber = cand.whatsapp_phone || cand.phone
  const waPhone = whatsappNumber?.replace(/\D/g, '').replace(/^00/, '')
  const legalCol = legalColor(cand.legal_status)
  const statusColor = (s: string | null) => lookups.matchStatus.find(x => x.name === s)?.color ?? C.muted
  const jobTitle = (j: JobRow) => [showName(j.service ?? '', lookups.services, lang), j.work_type ? showName(j.work_type, lookups.workTypes, lang) : null].filter(x => x && x !== '—').join(' · ')

  const traits = [
    { icon: Waves, on: cand.can_swim, color: '#9dc1fb', tr: cand.can_swim ? 'Yüzme biliyor' : 'Yüzme bilmiyor', en: cand.can_swim ? 'Can swim' : 'Cannot swim' },
    { icon: Cigarette, on: cand.smokes, color: '#F59E0B', tr: cand.smokes ? 'Sigara içiyor' : 'Sigara içmiyor', en: cand.smokes ? 'Smokes' : 'Does not smoke' },
    { icon: Wine, on: cand.drinks, color: '#c5aefb', tr: cand.drinks ? 'Alkol kullanıyor' : 'Alkol kullanmıyor', en: cand.drinks ? 'Drinks' : 'Does not drink' },
    { icon: Sparkles, on: cand.tattoo, color: '#f7a2a2', tr: cand.tattoo ? 'Dövmesi var' : 'Dövmesi yok', en: cand.tattoo ? 'Has tattoo' : 'No tattoo' },
    { icon: PawPrint, on: cand.pet_ok, color: '#10B981', tr: cand.pet_ok ? 'Evcil hayvan olur' : 'Evcil hayvan olmaz', en: cand.pet_ok ? 'OK with pets' : 'Not OK with pets' },
    { icon: ArrowRightFromLine, on: cand.ok_to_relocate, color: '#10B981', tr: cand.ok_to_relocate ? 'Taşınabilir' : 'Taşınamaz', en: cand.ok_to_relocate ? 'Can relocate' : 'Cannot relocate' },
  ]

  const tabs: { key: Tab; label: string; icon: typeof ClipboardList; count: number }[] = [
    { key: 'jobs', label: tx(lang, 'Talepler', 'Orders'), icon: ClipboardList, count: members.length },
    { key: 'fit', label: tx(lang, 'Uygun talepler', 'Matching orders'), icon: Sparkles, count: fits.filter(f => f.score.percent >= 50).length },
    { key: 'placements', label: tx(lang, 'Yerleşmeler', 'Placements'), icon: UserCheck, count: placements.length },
    { key: 'notes', label: tx(lang, 'Notlar', 'Notes'), icon: StickyNote, count: cand.notes ? 1 : 0 },
  ]

  return (
    <div className="space-y-3">
      {/* ---------- Kimlik ---------- */}
      <div className="rounded-2xl overflow-hidden bg-white" style={{ border: `1px solid ${cand.blacklist ? '#FCA5A5' : cand.yellow_card ? 'rgba(239,215,139,0.13)' : C.border}` }}>
        <div className="px-4 py-3 flex flex-wrap items-center gap-3" style={{ background: cand.blacklist ? 'rgba(255,241,241,0.13)' : cand.yellow_card ? TINT.yellowCard : TINT.candidates }}>
          <button onClick={() => router.push('/dashboard/candidates')} className="p-1 rounded-lg hover:bg-white/70" title={tx(lang, 'Geri', 'Back')}>
            <ArrowLeft size={18} color={C.text} />
          </button>
          <Initials name={cand.full_name} tone={cand.blacklist ? 'red' : 'green'} strong />
          <div className="flex-1 min-w-[240px]">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold" style={{ color: C.text }}>{cand.full_name}</h2>
              <BlacklistMark on={cand.blacklist} lang={lang} size={16} />
              {!cand.blacklist && cand.yellow_card && <YellowCardMark lang={lang} size={16} />}
              {!cand.blacklist && cand.yellow_card && <CardTag kind="yellow">{tx(lang, 'SARI KART', 'YELLOW CARD')}</CardTag>}
              {cand.blacklist && <CardTag kind="black">{tx(lang, 'KARA LİSTE', 'BLACKLIST')}</CardTag>}
              <Stars value={cand.rank} size={12} />
              {isPlaced && <Pill color={C.green} solid>{tx(lang, 'Çalışıyor', 'Working')}</Pill>}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs mt-0.5" style={{ color: C.text }}>
              {cand.phone && <a href={`tel:${cand.phone}`} className="inline-flex items-center gap-1 hover:underline"><Phone size={12} color="#9dc1fb" /> {cand.phone}</a>}
              {waPhone && <a href={`https://wa.me/${waPhone}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline"><WhatsAppIcon size={12} /> WhatsApp{cand.whatsapp_phone && ` · ${cand.whatsapp_phone}`}</a>}
              {cand.email && <a href={`mailto:${cand.email}`} className="inline-flex items-center gap-1 hover:underline"><Mail size={12} color={C.brand} /> {cand.email}</a>}
              <span className="inline-flex items-center gap-1"><MapPin size={12} color={C.brand} />
                {[cand.current_district, showName(cand.current_city, lookups.cities, lang), showName(cand.current_country, lookups.countries, lang)].filter(x => x && x !== '—').join(', ') || '—'}
                {cand.origin_city || cand.origin_country
                  ? <span style={{ color: C.muted }}> · {tx(lang, 'memleket', 'from')} {[showName(cand.origin_city, lookups.cities, lang), showName(cand.origin_country, lookups.countries, lang)].filter(x => x && x !== '—').join(', ')}</span>
                  : null}
              </span>
              {cand.documents_url && (
                <a href={cand.documents_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline"><FolderOpen size={12} color="#8bd1a5" /> {tx(lang, 'Belgeler', 'Documents')}</a>
              )}
            </div>
          </div>
          <StageProgress stages={lookups.availability} current={cand.availability} lost={CAND_LOST} lang={lang} />
          <button onClick={() => setEditing(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium bg-white hover:opacity-90"
            style={{ border: `1px solid ${C.border}`, color: C.text }}>
            <Pencil size={13} /> {tx(lang, 'Düzenle', 'Edit')}
          </button>
        </div>

        {/* Özellikler: tek satır, ikonik */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2 text-xs" style={{ borderTop: `1px solid ${C.border}`, color: C.text }}>
          {cand.agent_id && (
            <Link href={`/dashboard/agents/${cand.agent_id}`} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold hover:underline" style={{ background: TINT.agents, color: '#b694ec' }}>
              <Handshake size={13} /> {tx(lang, 'Getiren', 'Referred by')}: {agents.get(cand.agent_id) ?? `#${cand.agent_id}`}
            </Link>
          )}
          <span>{showName(cand.origin_country || countryFromNationality(cand.nationality) || '', lookups.countries, lang)}{age != null ? ` · ${age} ${tx(lang, 'yaş', 'yo')}` : ''}</span>
          {cand.legal_status && (
            <span className="inline-flex items-center gap-1.5"><LegalDot color={legalCol} label={cand.legal_status} /> {showName(cand.legal_status, lookups.legalStatus, lang)}</span>
          )}
          {cand.married && <span>{tx(lang, 'Evli', 'Married')}</span>}
          {cand.work_type && <span className="inline-flex items-center gap-1"><Briefcase size={12} color={C.muted} /> {showName(cand.work_type, lookups.workTypes, lang)}</span>}
          {!!cand.languages?.length && <span className="inline-flex items-center gap-1"><Languages size={12} color={C.muted} /> {cand.languages.map(l => showName(l, lookups.languages, lang)).join(', ')}</span>}
          {cand.religion && <span className="inline-flex items-center gap-1"><BookOpen size={12} color={C.muted} /> {showName(cand.religion, lookups.religions, lang)}{cand.religion_consent_at && <span style={{ color: C.muted }}>({tx(lang, 'din bilgisi onayı', 'religion consent')}: {fmtDate(cand.religion_consent_at)})</span>}</span>}
          {cand.expected_salary ? <span className="inline-flex items-center gap-1"><Wallet size={12} color={C.muted} /> {fmtMoney(cand.expected_salary, cand.salary_currency)}</span> : null}
          {cand.available_from && <span className="inline-flex items-center gap-1"><CalendarClock size={12} color={C.muted} /> {tx(lang, 'Müsait', 'Available')} {fmtDate(cand.available_from)}</span>}
          <span className="inline-flex items-center gap-2">{traits.map(t => <Lamp key={t.tr} icon={t.icon} on={!!t.on} color={t.color} label={lang === 'en' ? t.en : t.tr} />)}</span>
          {!!cand.skills?.length && (
            <span className="inline-flex flex-wrap gap-1">
              {cand.skills.map(s => <span key={s} className="px-1.5 py-0.5 rounded-md text-[11px]" style={{ background: TINT.candidates, color: '#87bbb7' }}>{showName(s, lookups.services, lang)}</span>)}
            </span>
          )}
        </div>
        {cand.notes?.trim() && (
          <div className="candidate-profile-note mx-4 mb-3 rounded-lg px-2.5 py-1.5">
            <JobNote text={cand.notes} lang={lang} />
          </div>
        )}
      </div>

      {/* ---------- Sekmeler ---------- */}
      <div className="flex flex-wrap items-center gap-1 bg-white rounded-2xl p-1.5" style={{ border: `1px solid ${C.border}` }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium transition-colors"
            style={tab === t.key ? { background: C.brand, color: '#fff' } : { color: 'var(--muted2)' }}>
            <t.icon size={14} /> {t.label}
            {t.count > 0 && <span className="text-[11px] px-1.5 rounded-full" style={{ background: tab === t.key ? 'rgba(255,255,255,0.25)' : 'var(--line2)' }}>{t.count}</span>}
          </button>
        ))}
      </div>

      {/* ---------- İşler: bu adayın sunulduğu işler ---------- */}
      {tab === 'jobs' && (
        members.length === 0
          ? <Card><p className="p-6 text-sm text-center" style={{ color: C.muted }}>{tx(lang, 'Henüz hiçbir talebe sunulmadı. "Uygun talepler" sekmesinden ekleyebilirsiniz.', 'Not in any order yet. See "Matching orders".')}</p></Card>
          : members.map(m => {
            const j = m.requests
            const lost = FUNNEL_LOST.includes(m.status)
            return (
              <div key={m.id} className="bg-white rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}`, opacity: lost ? 0.75 : 1 }}>
                <div className="flex flex-wrap items-center gap-3 px-4 py-2.5" style={{ background: TINT.requests }}>
                  <Building2 size={15} color="#87bac8" />
                  <div className="flex-1 min-w-[200px]">
                    <p className="text-sm font-semibold" style={{ color: C.text }}>
                      {j?.employers ? (
                        <Link href={`/dashboard/employers/${j.employers.id}`} className="hover:underline">
                          {j.employers.full_name}
                        </Link>
                      ) : '—'}
                      <BlacklistMark on={j?.employers?.blacklist} lang={lang} size={12} />
                      <span className="font-normal" style={{ color: C.muted }}> · {j ? jobTitle(j) : ''}</span>
                    </p>
                    <p className="text-xs" style={{ color: C.text }}>
                      {[j?.city && showName(j.city, lookups.cities, lang), j?.max_salary && fmtMoney(j.max_salary, j.salary_currency), `${tx(lang, 'güncellendi', 'updated')} ${fmtDate(m.updated_at)}`].filter(Boolean).join(' · ')}
                    </p>
                    {j && (
                      <div className="mt-1">
                        <AgentChips lang={lang} compact
                          employerAgent={j.employer_agent_id ? agents.get(j.employer_agent_id) ?? null : null}
                          candidateAgent={j.candidate_agent_id ? agents.get(j.candidate_agent_id) ?? null : null}
                          employerAgentId={j.employer_agent_id} candidateAgentId={j.candidate_agent_id} />
                      </div>
                    )}
                  </div>
                  {j && <StageProgress stages={lookups.requestStages} current={j.stage} lost={REQ_LOST} lang={lang} compact />}
                  <Pill color={funnelColor(m.status)} solid>{lang === 'en' ? FUNNEL.find(f => f.name === m.status)?.name_en ?? m.status : m.status}</Pill>
                </div>
                {m.note && <p className="px-4 py-2 text-xs flex items-start gap-1.5" style={{ color: C.text }}><MessageSquare size={13} className="mt-0.5 flex-shrink-0" style={{ color: C.muted }} />{m.note}</p>}
              </div>
            )
          })
      )}

      {/* ---------- Uygun işler ---------- */}
      {tab === 'fit' && (
        <Card title={tx(lang, 'Bu adaya uygun açık talepler', 'Open orders that fit this applicant')} icon={<Sparkles size={15} color="#be9df6" />} tint="rgba(245,243,255,0.13)">
          {cand.blacklist || isPlaced ? (
            <p className="p-4 text-sm" style={{ color: C.red }}>
              {cand.blacklist ? tx(lang, 'Kara listede olduğu için önerilmez.', 'Blacklisted — not suggested.') : tx(lang, 'Şu an çalıştığı için önerilmez.', 'Currently working — not suggested.')}
            </p>
          ) : fits.length === 0 ? (
            <p className="p-4 text-sm" style={{ color: C.muted }}>{tx(lang, 'Açık talep yok.', 'No open orders.')}</p>
          ) : fits.map(({ j, score }) => (
            <div key={j.id} className="flex flex-wrap items-center gap-2 px-4 py-2" style={{ borderTop: '1px solid var(--line2)' }}>
              <ScoreBadge percent={score.percent} />
              <span className="text-sm font-medium min-w-[160px]" style={{ color: C.text }}>
                {j.employers ? <Link href={`/dashboard/employers/${j.employers.id}`} className="hover:underline">{j.employers.full_name}</Link> : '—'}
              </span>
              <span className="text-xs" style={{ color: C.muted }}>{jobTitle(j)}{j.city ? ` · ${showName(j.city, lookups.cities, lang)}` : ''}</span>
              <span className="flex-1" />
              <ScoreLamps score={score} lang={lang} />
              <Tip label={tx(lang, 'Bu talebe aday olarak ekle (Önerildi)', 'Add to this order')}>
                <button onClick={() => addToJob(j)} disabled={busy}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold" style={{ background: 'rgba(237,233,254,0.13)', color: '#b694ec' }}>
                  <Plus size={11} /> {tx(lang, 'Ekle', 'Add')}
                </button>
              </Tip>
            </div>
          ))}
        </Card>
      )}

      {/* ---------- Yerleşmeler ---------- */}
      {tab === 'placements' && (
        placements.length === 0
          ? <Card><p className="p-6 text-sm text-center" style={{ color: C.muted }}>{tx(lang, 'Yerleşme yok.', 'No placements.')}</p></Card>
          : placements.map(p => {
            const gEnd = p.start_date ? addMonths(p.start_date, GUARANTEE_MONTHS) : null
            const gLeft = daysUntil(gEnd)
            const inG = gLeft != null && gLeft >= 0 && !!p.is_active
            return (
              <div key={p.id} className="bg-white rounded-2xl px-4 py-3 flex flex-wrap items-center gap-3" style={{ border: `1px solid ${C.border}` }}>
                <UserCheck size={16} color={p.is_active ? C.green : C.muted} />
                <div className="flex-1 min-w-[200px]">
                  <p className="text-sm font-semibold" style={{ color: C.text }}>
                    {p.employer_id ? <Link href={`/dashboard/employers/${p.employer_id}`} className="hover:underline">{p.employers?.full_name ?? '—'}</Link> : '—'}
                    <span className="font-normal" style={{ color: C.muted }}> · {showName(p.service_type ?? '', lookups.services, lang)}</span>
                  </p>
                  <p className="text-xs" style={{ color: C.muted }}>
                    {fmtDate(p.start_date) || '—'} → {fmtDate(p.end_date) || '…'}{p.salary != null ? ` · ${tx(lang, 'Maaş', 'Salary')} ${fmtMoney(p.salary, p.salary_currency)}` : ''}
                  </p>
                </div>
                {gEnd && (
                  <Tip label={`${tx(lang, 'Garanti bitişi', 'Guarantee ends')}: ${fmtDate(gEnd)}`}>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: inG ? '#0EA5E9' : C.muted }}>
                      <ShieldCheck size={14} /> {inG ? tx(lang, `${gLeft} gün`, `${gLeft} days`) : tx(lang, 'bitti', 'over')}
                    </span>
                  </Tip>
                )}
                {p.status && <Pill color={statusColor(p.status)} solid>{showName(p.status, lookups.matchStatus, lang)}</Pill>}
              </div>
            )
          })
      )}

      {/* ---------- Notlar ---------- */}
      {tab === 'notes' && (
        <Card title={tx(lang, 'Notlar', 'Notes')} icon={<StickyNote size={15} color={C.amber} />}
          action={<button className="text-xs" style={{ color: C.brand }} onClick={() => setEditing(true)}>{tx(lang, 'Düzenle', 'Edit')}</button>}>
          <div className="px-4 py-3 space-y-3 text-sm" style={{ color: C.text }}>
            <p className="whitespace-pre-wrap" style={{ color: cand.notes ? C.text : C.muted }}>{cand.notes || tx(lang, 'Not yok.', 'No notes.')}</p>
            {cand.reason_for_leaving && (
              <div><p className="text-[11px] font-semibold uppercase" style={{ color: C.muted }}>{tx(lang, 'Önceki işten ayrılma sebebi', 'Reason for leaving')}</p><p className="whitespace-pre-wrap">{cand.reason_for_leaving}</p></div>
            )}
            {(cand.reference_name || cand.reference_contact) && (
              <div><p className="text-[11px] font-semibold uppercase" style={{ color: C.muted }}>{tx(lang, 'Referans', 'Reference')}</p><p>{[cand.reference_name, cand.reference_contact].filter(Boolean).join(' · ')}</p></div>
            )}
          </div>
        </Card>
      )}

      {editing && (
        <CandidateModal candidate={cand} lookups={lookups} onClose={() => setEditing(false)} onSave={() => { setEditing(false); load() }} />
      )}
    </div>
  )
}
