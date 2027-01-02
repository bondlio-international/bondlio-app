'use client'

// Anasayfanın ince grafikleri (Terapi app'teki gibi): açık yay, ince çubuk listesi, bölmeli çizgi, aylık çizgi

import { useState, type CSSProperties, type ReactNode } from 'react'
import { C } from '@/components/ui'
import { useLang } from '@/lib/LangContext'

export type Slice = { key?: string; label: string; value: number; color?: string; note?: ReactNode }

/** Yumuşak pastel tonlar; grafiklerde bunların dışında renk yok. */
export const P = { peach: '#efb79f', sage: '#a8cfb6', teal: '#9ccbcd', sand: '#e6d0a6', clay: '#ca9a7d', rose: '#e0b3b5', slate: '#b3bec8', blue: '#abc4de' }
/** Yazı ve ikon için rengin temaya göre okunan tonu */
export const ink = (color: string) => `color-mix(in srgb, ${color} 60%, var(--tx))`
export const percent = (share: number, lang: string) => (lang === 'en' ? `${Math.round(share * 100)}%` : `%${Math.round(share * 100)}`)
const TRACK = 'color-mix(in srgb, var(--tx) 13%, transparent)'
const THIN = { fontWeight: 300, letterSpacing: '-0.035em' } as const

/** Başlığı çizgisiz, sade kutu. `tone` verilirse zemini o pastel tona çalar. */
export function Panel({ title, icon, side, children, className = '', tone, strength = 10 }: { tone?: string; strength?: number; title?: ReactNode; icon?: ReactNode; side?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`overview-panel flex min-w-0 flex-col rounded-2xl p-4 ${className}`} style={tone ? {
      '--panel-tint': `color-mix(in srgb, ${tone} ${Math.min(strength, 20) / 2}%, transparent)`,
    } as CSSProperties : undefined}>
      {title && (
        <div className="mb-2 flex items-center gap-2">
          {icon && <span className="overview-icon">{icon}</span>}<h2 className="min-w-0 flex-1 text-[13px] font-medium" style={{ color: C.text }}>{title}</h2>
          {side && <span className="shrink-0 text-[11px]" style={{ color: C.muted }}>{side}</span>}
        </div>
      )}
      {children}
    </section>
  )
}

/** İnce büyük rakam: kutunun genişliğine göre büyür, taşmaz. */
export function Figure({ children, color, size = 'lg' }: { children: ReactNode; color?: string; size?: 'xl' | 'lg' }) {
  return (
    <div className="[container-type:inline-size] min-w-0">
      <p className="whitespace-nowrap leading-tight tabular-nums" style={{ ...THIN, color: color ?? C.text, fontSize: size === 'xl' ? 'clamp(2.1rem, 17cqi, 3.2rem)' : 'clamp(1.35rem, 15.5cqi, 2.15rem)' }}>{children}</p>
    </div>
  )
}

const Groove = ({ share, color }: { share: number; color: string }) => (
  <div className="mt-1.5 h-1 rounded-full" style={{ background: TRACK }}><div className="h-full rounded-full" style={{ width: `${share > 0 ? Math.max(1.5, share) : 0}%`, background: color }} /></div>
)

/** Altı açık dörtte üç daire */
const ARC = 'M 25.8 102.2 A 54 54 0 1 1 102.2 102.2'
/** İlk dilimin payını ince yayla gösterir; yanında her dilim ince çubukla. */
export function Gauge({ slices, share, label, show, message, color = P.peach }: {
  slices: Slice[]; share?: number | null; label?: string; show?: (v: number) => string; message?: ReactNode; color?: string
}) {
  const { lang } = useLang()
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0)
  const main = share !== undefined ? share : total ? Math.max(0, slices[0].value) / total : null
  return (
    <>
      <div className="flex flex-1 items-center gap-4">
        <div className="overview-gauge relative aspect-square w-[clamp(4.75rem,32%,7rem)] shrink-0 text-center">
          <svg viewBox="0 0 128 128" className="absolute inset-0 block size-full" aria-hidden="true" fill="none" strokeLinecap="round">
            <path d={ARC} stroke={TRACK} strokeWidth="1.5" />
            {main != null && main > 0 && <path d={ARC} pathLength={100} strokeDasharray={`${Math.min(1, main) * 100} 200`} stroke={color} strokeWidth="3.5" />}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center px-1">
            <p className="text-[26px] leading-tight tabular-nums" style={{ ...THIN, color: C.text }}>{main == null ? '—' : percent(main, lang)}</p>
            <p className="text-[11px] leading-tight" style={{ color: C.muted }}>{label ?? slices[0]?.label}</p>
          </div>
        </div>
        <ul className="min-w-0 flex-1 space-y-2.5">
          {slices.map((s, i) => (
            <li key={s.key ?? s.label}>
              <p className="flex items-baseline justify-between gap-2 text-xs" style={{ color: C.muted }}><span className="truncate" title={s.label}>{s.label}</span>{(!show || slices.length > 2) && <span className="shrink-0 text-lg leading-none tabular-nums" style={{ ...THIN, color: C.text }}>{show ? show(s.value) : s.value}</span>}</p>
              {show && slices.length < 3 && <p className="text-lg leading-tight tabular-nums" style={{ ...THIN, color: C.text }}>{show(s.value)}</p>}
              <Groove share={total ? Math.max(0, s.value) / total * 100 : 0} color={s.color ?? (i ? P.slate : color)} />
            </li>
          ))}
        </ul>
      </div>
      {message && <p className="mt-3 text-[11px]" style={{ color: C.muted }}>{message}</p>}
    </>
  )
}

/** Etiket, rakam, yüzde ve altında ince çubuk. Tek renk; `color` satırda verilirse o. */
export function Lines({ rows, empty, show, color = P.peach, percent: withShare = true, className = 'space-y-3' }: { rows: Slice[]; empty?: string; show?: (v: number) => string; color?: string; percent?: boolean; className?: string }) {
  const { lang } = useLang()
  const shown = rows.filter(r => r.value > 0), total = shown.reduce((s, r) => s + r.value, 0)
  if (!shown.length) return <p className="text-xs" style={{ color: C.muted }}>{empty ?? '—'}</p>
  return (
    <ul className={className}>
      {shown.map(r => (
        <li key={r.key ?? r.label}>
          <p className="flex items-baseline gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate" style={{ color: C.muted }} title={r.label}>{r.label}</span>
            {r.note && <span className="shrink-0 text-[11px]" style={{ color: C.muted }}>{r.note}</span>}
            <span className="shrink-0 text-[17px] leading-none tabular-nums" style={{ ...THIN, color: C.text }}>{show ? show(r.value) : r.value}</span>
            {withShare && <span className="w-8 shrink-0 text-right text-[11px] tabular-nums" style={{ color: C.muted }}>{percent(r.value / total, lang)}</span>}
          </p>
          <Groove share={r.value / total * 100} color={r.color ?? color} />
        </li>
      ))}
    </ul>
  )
}

/** Tek ince çizgide paylar */
export function Segments({ rows }: { rows: Slice[] }) {
  return (
    <div className="flex h-1.5 gap-0.5" aria-hidden="true">
      {rows.filter(r => r.value > 0).map(r => <span key={r.label} className="min-w-1 rounded-full" style={{ flexGrow: r.value, background: r.color }} />)}
    </div>
  )
}

/** Eksensiz aylık çizgi; üzerine gelince o ayın tutarı yazar. */
export function Trend({ points, color, fmt, title }: { points: { label: string; value: number }[]; color: string; fmt: (v: number) => string; title: string }) {
  const [active, setActive] = useState<number | null>(null)
  if (points.length < 2) return <div className="mt-auto h-4" />
  const high = Math.max(1, ...points.map(p => p.value)), low = Math.min(0, ...points.map(p => p.value))
  const x = (i: number) => 3 + i / (points.length - 1) * 294, y = (v: number) => 4 + (high - v) / (high - low) * 42
  const line = points.map((p, i) => `${x(i)},${y(p.value)}`).join(' '), at = active != null && active < points.length ? active : null
  return (
    <div className="mt-auto pt-2">
      <svg viewBox="0 0 300 50" preserveAspectRatio="none" role="img" aria-label={title} className="block h-12 w-full"
        onPointerMove={e => { const b = e.currentTarget.getBoundingClientRect(); setActive(Math.max(0, Math.min(points.length - 1, Math.round((e.clientX - b.left) / b.width * (points.length - 1))))) }}
        onPointerLeave={() => setActive(null)}>
        <polygon points={`${x(0)},${y(0)} ${line} ${x(points.length - 1)},${y(0)}`} fill={color} fillOpacity=".13" />
        <polyline points={line} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {at != null && <line x1={x(at)} x2={x(at)} y1={y(points[at].value)} y2={y(points[at].value) + 0.01} stroke={color} strokeWidth="7" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      </svg>
      <p className="mt-1 flex justify-between text-[11px] tabular-nums" style={{ color: C.muted }}>
        {at != null ? <><span>{points[at].label}</span><span style={{ color: C.text }}>{fmt(points[at].value)}</span></> : <><span>{points[0].label}</span><span>{points.at(-1)!.label}</span></>}
      </p>
    </div>
  )
}
