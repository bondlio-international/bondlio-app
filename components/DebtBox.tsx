'use client'

// Kart başlıklarının ortak parçaları: sağdaki borç kutusu ve ismin altındaki bilgi kutuları.

import type { ReactNode } from 'react'
import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { fmtMoney, C } from '@/components/ui'
import type { Parts } from '@/components/MoneyTable'

export const partsText = (p: Parts) => p.map(([c, v]) => fmtMoney(v, c)).join(' + ')

/** ok: ödenebilir, wait: bekleniyor, late: gecikmiş */
type Tone = 'ok' | 'wait' | 'late'

export function DebtBox({ label, parts, clear, lines }: {
  label: string; parts: Parts
  /** borç yokken yazan */
  clear: string
  lines?: { label: string; value?: string; tone?: Tone }[]
}) {
  const due = parts.length > 0
  return (
    <div className="w-full sm:w-[270px] rounded-2xl px-4 py-3" style={{ background: due ? 'var(--debt-bg)' : 'color-mix(in srgb, var(--ink-ok) 14%, var(--soft-base))', border: `1px solid color-mix(in srgb, ${due ? 'var(--brand)' : 'var(--ink-ok)'} 45%, transparent)` }}>
      <p className="sm:text-right text-xs font-semibold" style={{ color: C.text }}>{label}</p>
      <p className="sm:text-right text-2xl leading-tight font-semibold tabular-nums" style={{ color: due ? 'var(--ink-owe)' : 'var(--ink-ok)' }}>{due ? partsText(parts) : clear}</p>
      {!!lines?.length && (
        <div className="mt-2 pt-2 space-y-1" style={{ borderTop: '1px solid var(--line)' }}>
          {lines.map(l => (
            <p key={l.label} className="flex items-baseline justify-between gap-3 text-xs" style={{ color: C.text }}>
              <span>{l.label}</span>
              {l.value && <b className="text-right font-semibold tabular-nums whitespace-nowrap" style={l.tone && { color: `var(--ink-${l.tone})` }}>{l.value}</b>}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}

export type Info = { icon: LucideIcon; label: string; value: ReactNode; sub?: ReactNode; color: string; href?: string }

export function InfoTiles({ items }: { items: Info[] }) {
  return (
    <div className="mt-3 grid grid-cols-2 lg:grid-cols-3 gap-2">
      {items.map(x => {
        const body = (
          <>
            <span className="hidden sm:flex w-9 h-9 rounded-xl items-center justify-center shrink-0" style={{ background: `color-mix(in srgb, ${x.color} 18%, transparent)`, color: `color-mix(in srgb, ${x.color} 75%, var(--tx))` }}><x.icon size={17} /></span>
            <span className="min-w-0 block">
              <span className="block text-[11px]" style={{ color: 'var(--muted2)' }}>{x.label}</span>
              <span className="block text-sm font-bold leading-snug break-words" style={{ color: C.text }}>{x.value}</span>
              {x.sub && <span className="block text-[11px] leading-snug" style={{ color: 'var(--muted2)' }}>{x.sub}</span>}
            </span>
          </>
        )
        const cls = 'flex items-start gap-2.5 rounded-xl px-3 py-2', style = { background: 'var(--bg2)', border: '1px solid var(--line2)' }
        return x.href ? <Link key={x.label} href={x.href} className={`${cls} hover:opacity-80`} style={style}>{body}</Link> : <div key={x.label} className={cls} style={style}>{body}</div>
      })}
    </div>
  )
}

/** Yerleşmelerin ilk başlangıcı, bitişi (süren varsa boş) ve sayıları. */
export function placementSpan(list: { start_date: string | null; end_date: string | null; is_active: boolean | null }[]) {
  const starts = list.map(p => p.start_date).filter((d): d is string => !!d).sort()
  const ends = list.map(p => p.end_date).filter((d): d is string => !!d).sort()
  return { active: list.filter(p => p.is_active).length, first: starts[0] ?? null, last: starts.at(-1) ?? null, end: ends.at(-1) ?? null }
}
