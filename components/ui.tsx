'use client'

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { AlertCircle, Info, Star, TriangleAlert, UserRound } from 'lucide-react'

/** Bondlio palette used across pages. */
export const C = {
  brand: 'var(--brand)',
  text: 'var(--tx)',
  muted: 'var(--muted)',
  faint: 'rgba(255,255,255,0.10)',
  border: 'var(--line)',
  bg: 'var(--bg2)',
  tipBg: '#1F2127',
  green: '#4ADE80',
  amber: '#FBBF24',
  red: '#F87171',
}

/** Per-page pastel tints (table headers, menu, cards). */
export const TINT = {
  employers: 'rgba(247,237,228,0.08)',
  yellowCard: 'rgba(255,220,90,0.10)',
  candidates: 'rgba(120,230,205,0.08)',
  agents: 'rgba(180,165,240,0.10)',
  requests: 'rgba(160,240,240,0.07)',
  matches: 'rgba(150,215,240,0.10)',
  income: 'rgba(120,230,170,0.10)',
  expenses: 'rgba(255,140,160,0.10)',
  leads: 'rgba(253,200,170,0.08)',
  applications: 'rgba(120,230,205,0.08)',
}

/** Request stages that mean the request fell out of the funnel, and the "placed" stage. */
export const REQ_LOST = ['Anlaşamadılar', 'Vazgeçti']
export const REQ_DONE = 'Yerleşti'
/** Müşterinin sonucu: yerleşmesi olduysa kazanıldı; açık talebi kalmadıysa ve "Kaybedildi" işaretli talebi varsa kaybedildi; yalnızca pasife alınan talep kayıp sayılmaz. */
export const clientResult = (requests: { stage: string | null; is_active?: boolean | null }[], placed: boolean): 'won' | 'lost' | null =>
  placed || requests.some(r => r.stage === REQ_DONE) ? 'won' : requests.some(r => REQ_LOST.includes(r.stage ?? '')) && !requests.some(isOpenRequest) ? 'lost' : null
export function ResultPill({ result, lang }: { result: 'won' | 'lost' | null; lang: string }) {
  if (!result) return null
  return result === 'won' ? <Pill color="#8bd1a5">{tx(lang, 'Kazanıldı', 'Closed Won')}</Pill> : <Pill color="#e0a3a5">{tx(lang, 'Kaybedildi', 'Closed Lost')}</Pill>
}
export const isOpenRequest = (r: { stage: string | null; is_active?: boolean | null }) =>
  r.is_active !== false && !REQ_LOST.includes(r.stage ?? '') && r.stage !== REQ_DONE

/** İsmin baş harfleri. Listede soluk ve şeffaf durur (Terapi app'teki gibi); `strong` ile kart başlığında kendi rengini alır. */
const INITIAL_TONES = { orange: '#f09a72', green: '#87bbb7', purple: '#be9df6', red: '#ee9595' }
export function Initials({ name, tone = 'orange', strong }: { name?: string | null; tone?: keyof typeof INITIAL_TONES; strong?: boolean }) {
  const text = (name ?? '').split(/\s+/).map(w => w.match(/\p{L}/u)?.[0] ?? '').join('').slice(0, 2).toLocaleUpperCase('tr')
  const c = INITIAL_TONES[tone]
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center leading-none ${strong ? 'w-10 h-10 rounded-xl text-sm font-semibold' : 'w-7 h-7 rounded-[0.6rem] text-[10.5px] font-medium'}`}
      style={strong
        ? { color: 'var(--tx)', background: `color-mix(in srgb, ${c} 50%, transparent)` }
        : { color: `color-mix(in srgb, ${c} 75%, var(--tx))`, background: `color-mix(in srgb, ${c} 14%, transparent)` }}>{text || '?'}</span>
  )
}

/** Tiny bilingual helper for new screens: tx(lang, 'Türkçe', 'English'). */
export const tx = (lang: string, tr: string, en: string) => (lang === 'en' ? en : tr)

/**
 * Dark hover tooltip (Bondlio pattern).
 * Sayfanın en üstüne (body) çizilir: kartın kenarında kesilmez, üst satırın altında kalmaz.
 */
export function Tip({ label, children, side = 'top', wide, end }: { label: ReactNode; children: ReactNode; side?: 'top' | 'bottom'; wide?: boolean; end?: boolean }) {
  const anchor = useRef<HTMLSpanElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  useLayoutEffect(() => {
    if (!open || !anchor.current || !tip.current) return
    const a = anchor.current.getBoundingClientRect()
    const el = tip.current
    const w = el.offsetWidth, h = el.offsetHeight, gap = 6, edge = 8
    const left = end ? a.right - w : a.left + a.width / 2 - w / 2
    const above = a.top - h - gap, below = a.bottom + gap
    // İstenen tarafta yer yoksa öbür tarafa açılır
    const top = side === 'top' ? (above >= edge ? above : below) : (below + h <= window.innerHeight - edge ? below : above)
    el.style.left = `${Math.max(edge, Math.min(left, window.innerWidth - w - edge))}px`
    el.style.top = `${top}px`
    el.style.visibility = 'visible'
  }, [open, label, side, end])
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('scroll', close, true)
    return () => window.removeEventListener('scroll', close, true)
  }, [open])
  return (
    <span ref={anchor} className="relative group inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      {children}
      {open && createPortal(
        <span ref={tip} role="tooltip"
          className={`pointer-events-none fixed z-[100] px-2 py-1 rounded-lg shadow-lg text-xs ${wide ? 'w-64 whitespace-pre-wrap' : 'whitespace-nowrap'}`}
          style={{ background: C.tipBg, color: '#fff', lineHeight: 1.5, visibility: 'hidden', left: 0, top: 0 }}>
          {label}
        </span>, document.body)}
    </span>
  )
}

/** Icon that "lights up" (coloured) when on, greyed when off, with a tooltip. */
export function Lamp({ icon: Icon, on, color, label, size = 14 }: {
  icon: React.ComponentType<{ size?: number; color?: string }>; on: boolean; color: string; label: string; size?: number
}) {
  return (
    <Tip label={label}>
      <Icon size={size} color={on ? color : C.faint} />
    </Tip>
  )
}

export function Stars({ value, size = 12 }: { value: number | null | undefined; size?: number }) {
  const v = Number(value ?? 0)
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map(i => (
        <Star key={i} size={size} fill={i <= v ? C.brand : 'none'} color={i <= v ? C.brand : 'rgba(255,255,255,0.22)'} />
      ))}
    </div>
  )
}

export function ReferringAgentBadge({ agentId, name }: { agentId: number; name: string }) {
  const hue = (agentId * 137.508) % 360
  return (
    <span title={name} className="flex w-fit max-w-full items-center gap-1 rounded-full px-1.5 text-[11px] leading-tight"
      style={{ backgroundColor: `hsl(${hue} 60% 60% / 0.16)`, color: `hsl(${hue} 80% 80%)` }}>
      <UserRound size={10} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate">{name}</span>
    </span>
  )
}

/** "#12" with the created date on hover. */
export function IdCell({ id, createdAt }: { id: number; createdAt?: string | null }) {
  const label = createdAt
    ? `${fmtDate(createdAt)}, ${new Date(createdAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' })}`
    : ''
  const el = <span className="text-xs font-mono cursor-default" style={{ color: C.muted }}>#{id}</span>
  return createdAt ? <Tip label={label} side="bottom">{el}</Tip> : el
}

/** Tarih üstte, saat altta (İstanbul saati) — dar tablo sütunu için. */
export function DateTimeCell({ at }: { at?: string | null }) {
  if (!at) return <span style={{ color: C.faint }}>—</span>
  const time = new Date(at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' })
  return (
    <span className="block whitespace-nowrap tabular-nums leading-tight">
      <span className="block text-xs" style={{ color: C.text }}>{fmtDate(at)}</span>
      <span className="block text-[11px]" style={{ color: C.muted }}>{time}</span>
    </span>
  )
}

/** "i" icon that shows notes on hover; faded when empty. */
export function NotesTip({ notes, quiet = false }: { notes?: string | null; quiet?: boolean }) {
  if (quiet && !notes?.trim()) return <span className="size-6" aria-hidden="true" />
  if (!notes?.trim()) return <span className="p-1.5 inline-flex"><Info size={15} color={C.faint} /></span>
  return (
    <Tip label={notes} wide end>
      <span className={quiet ? 'inline-grid size-6 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--bg2)] hover:text-[var(--tx)]' : 'p-1.5 rounded-lg hover:bg-gray-100 inline-flex cursor-default'}>
        <Info size={quiet ? 13 : 15} color={quiet ? 'currentColor' : C.text} />
      </span>
    </Tip>
  )
}

/** Pasif olan her şeyin pastel kırmızısı */
export const PASSIVE = '#ee9a9a'
/** Kara liste: siyah üstüne beyaz. Sarı kart: pastel sarı üstüne siyah. */
export const BLACK_TAG = { background: '#0c0c0c', color: '#fff', border: '1px solid rgba(255,255,255,0.35)' }
export const YELLOW_TAG = { background: '#f6ead0', color: '#1b1b1b', border: '1px solid #f6ead0' }
/** Kara liste / sarı kart yazılı etiketi */
export function CardTag({ kind, children }: { kind: 'black' | 'yellow'; children: ReactNode }) {
  return <span className="inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold" style={kind === 'black' ? BLACK_TAG : YELLOW_TAG}>{children}</span>
}

/** White exclamation on black for blacklisted people. */
export function BlacklistMark({ on, lang, size = 14 }: { on?: boolean | null; lang: string; size?: number }) {
  if (!on) return null
  return (
    <Tip label={tx(lang, 'Kara listede!', 'Blacklisted!')}>
      <span role="img" aria-label={tx(lang, 'Kara listede', 'Blacklisted')} className="inline-flex shrink-0 items-center justify-center rounded-full" style={{ ...BLACK_TAG, width: size + 5, height: size + 5 }}><AlertCircle size={size - 1} /></span>
    </Tip>
  )
}

/** Coloured circle for legal status (green / amber / red). */
export function LegalDot({ color, label, size = 10 }: { color?: string | null; label?: string | null; size?: number }) {
  if (!label) return null
  return (
    <Tip label={label}>
      <span className="inline-block rounded-full flex-shrink-0" style={{ width: size, height: size, background: color ?? C.faint }} />
    </Tip>
  )
}

/** Small pill with a colour. */
export function Pill({ color, children, solid }: { color: string; children: ReactNode; solid?: boolean }) {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap"
      style={solid ? { background: color, color: '#fff' } : { background: `color-mix(in srgb, ${color} 14%, transparent)`, color: `color-mix(in srgb, ${color} 55%, var(--tx))` }}>
      {children}
    </span>
  )
}

export function YellowCardMark({ lang, size = 14 }: { lang: string; size?: number }) {
  const label = tx(lang, 'Sarı Kart', 'Yellow Card')
  return (
    <Tip label={label}>
      <span role="img" aria-label={label} className="inline-flex shrink-0 items-center justify-center rounded-md" style={{ ...YELLOW_TAG, width: size + 5, height: size + 5 }}><TriangleAlert size={size - 2} /></span>
    </Tip>
  )
}

/**
 * Stage progress bar: one segment per stage, filled up to the current one.
 * `lost` stages (e.g. "Vazgeçti") are shown as a grey bar with a red label.
 */
export function StageProgress({ stages, current, lost = [], lang, compact }: {
  stages: { name: string; name_en?: string; color?: string }[]
  current: string | null | undefined
  lost?: string[]
  lang: string
  compact?: boolean
}) {
  const flow = stages.filter(s => !lost.includes(s.name))
  const idx = flow.findIndex(s => s.name === current)
  const isLost = !!current && lost.includes(current)
  const cur = stages.find(s => s.name === current)
  const label = cur ? (lang === 'en' ? cur.name_en || cur.name : cur.name) : (current || '—')
  const color = isLost ? C.red : cur?.color || C.brand
  return (
    <div className={compact ? 'min-w-[64px]' : 'min-w-[160px]'}>
      <div className="flex gap-0.5">
        {flow.map((s, i) => (
          <Tip key={s.name} label={lang === 'en' ? s.name_en || s.name : s.name}>
            <span className="block h-1.5 rounded-full" style={{
              width: compact ? 10 : 14,
              background: isLost ? 'rgba(255,255,255,0.22)' : i <= idx ? color : 'rgba(255,255,255,0.1)',
            }} />
          </Tip>
        ))}
      </div>
      <p className={`text-[11px] font-semibold mt-1 ${compact ? 'leading-tight' : ''}`} style={{ color }}>
        {label}{!isLost && idx >= 0 && <span className="font-normal" style={{ color: C.muted }}> · {idx + 1}/{flow.length}</span>}
      </p>
    </div>
  )
}

/** White rounded card with optional title row. */
export function Card({ title, icon, action, children, tint, className = '' }: {
  title?: ReactNode; icon?: ReactNode; action?: ReactNode; children: ReactNode; tint?: string; className?: string
}) {
  return (
    <div className={`bg-white rounded-2xl ${className}`} style={{ border: `1px solid ${C.border}` }}>
      {title && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-t-2xl" style={{ borderBottom: `1px solid ${C.border}`, background: tint }}>
          {icon}
          <p className="text-sm font-semibold flex-1" style={{ color: C.text }}>{title}</p>
          {action}
        </div>
      )}
      {children}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-xs p-4" style={{ color: C.muted }}>{children}</p>
}

const dateFormatter = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul',
})
export function fmtDate(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : dateFormatter.format(date)
}

export const fmtMoney = (v: number | null | undefined, cur?: string | null) =>
  v == null ? '—' : `${Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${cur ?? ''}`.trim()

export function ageFrom(birth?: string | null): number | null {
  if (!birth) return null
  const b = new Date(birth); const n = new Date()
  let a = n.getFullYear() - b.getFullYear()
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--
  return a
}

/** Days from today to `d` (negative = past). */
export function daysUntil(d?: string | null): number | null {
  if (!d) return null
  const t = new Date(); t.setHours(0, 0, 0, 0)
  const x = new Date(d); x.setHours(0, 0, 0, 0)
  return Math.round((x.getTime() - t.getTime()) / 86400000)
}

/** Candidate availability stages that are out of the normal flow. */
export const CAND_LOST = ['Elendi', 'Müsait Değil']

/**
 * İşveren tarafı ve aday tarafı aracı rozetleri (işlerde her zaman görünür).
 * Boşsa soluk "—" gösterilir ki eksik olduğu fark edilsin.
 */
export function AgentChips({ employerAgent, candidateAgent, employerAgentId, candidateAgentId, lang, compact }: {
  employerAgent?: string | null; candidateAgent?: string | null
  /** set → the name links to the agent card */
  employerAgentId?: number | null; candidateAgentId?: number | null
  lang: string; compact?: boolean
}) {
  const chip = (label: string, name: string | null | undefined, bg: string, fg: string, id?: number | null) => (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] whitespace-nowrap"
      style={name ? { background: bg, color: fg } : { border: `1px dashed ${C.border}`, color: C.muted }}>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m11 17 2 2a1 1 0 1 0 3-3" /><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4" /><path d="m21 3 1 11h-2" /><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3" /><path d="M3 4h8" /></svg>
      {!compact && <span className="opacity-75">{label}:</span>}
      {name && id
        ? <Link href={`/dashboard/agents/${id}`} onClick={e => e.stopPropagation()} className="font-semibold hover:underline">{name}</Link>
        : <b className="font-semibold">{name || '—'}</b>}
    </span>
  )
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {chip(tx(lang, 'İşveren aracısı', 'Employer agent'), employerAgent, TINT.employers, '#cd9a89', employerAgentId)}
      {chip(tx(lang, 'Aday aracısı', 'Applicant agent'), candidateAgent, TINT.candidates, '#87bbb7', candidateAgentId)}
    </span>
  )
}
