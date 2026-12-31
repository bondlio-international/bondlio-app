'use client'

// Kart başlıklarının ortak parçaları: sağdaki borç kutusu ve ismin altındaki bilgi kutuları.

import { useState, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useLang } from '@/lib/LangContext'
import { useRates } from '@/lib/useRates'
import { fmtMoney, fmtDate, C, tx } from '@/components/ui'
import type { Parts } from '@/components/MoneyTable'

export const partsText = (p: Parts) => p.map(([c, v]) => fmtMoney(v, c)).join(' + ')

/** ok: ödenebilir, wait: bekleniyor, late: gecikmiş */
type Tone = 'ok' | 'wait' | 'late'

/** Kalan borcun günün kuruyla karşılığı (borç yoksa 0); borcun kendi para birimi seçeneklerde çıkmaz. */
function Worth({ parts, label }: { parts: Parts; label?: string }) {
  const { lang } = useLang()
  const { bulletin, sumIn } = useRates()
  const choices = ['TRY', 'EUR', 'USD'].filter(c => !(parts.length === 1 && parts[0][0] === c))
  const [pick, setPick] = useState('TRY')
  const cur = choices.includes(pick) ? pick : choices[0]
  const { total, missing } = sumIn(parts, cur)
  return (
    <div className="mt-2 pt-2 flex items-center justify-between gap-2 text-[11px]" style={{ borderTop: '1px solid var(--line)', color: C.text }}
      title={bulletin ? tx(lang, `TCMB kuru · ${fmtDate(bulletin.date)}`, `CBRT rate · ${fmtDate(bulletin.date)}`) : tx(lang, 'Yedek kur', 'Backup rate')}>
      <span className="flex gap-0.5">
        {choices.map(c => (
          <button key={c} type="button" aria-pressed={c === cur} onClick={() => setPick(c)} className="px-1.5 py-0.5 rounded-md font-semibold"
            style={c === cur ? { background: 'color-mix(in srgb, var(--tx) 14%, transparent)' } : { opacity: 0.65 }}>{c}</button>
        ))}
      </span>
      <span className="tabular-nums whitespace-nowrap">{missing.length ? tx(lang, 'kur yok', 'no rate') : `${label ?? tx(lang, 'kalan', 'remaining')} ${parts.length ? '≈ ' : ''}${fmtMoney(Math.round(total), cur)}`}</span>
    </div>
  )
}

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
        <div className="mt-1.5 space-y-1">
          {lines.map(l => (
            <p key={l.label} className="flex items-baseline justify-between gap-3 text-xs" style={{ color: C.text }}>
              <span>{l.label}</span>
              {l.value && <b className="text-right font-semibold tabular-nums whitespace-nowrap" style={l.tone && { color: `var(--ink-${l.tone})` }}>{l.value}</b>}
            </p>
          ))}
        </div>
      )}
      <Worth parts={parts} />
    </div>
  )
}

/** Aracının kazancı: toplam komisyon, altında neye bölündüğü. Satırların toplamı üstteki tutarı verir. */
export function EarningsBox({ total, paid, ready, waiting }: { total: Parts; paid: Parts; ready: Parts; waiting: Parts }) {
  const { lang } = useLang()
  const rows = [
    { key: 'paid', label: tx(lang, 'Ödendi', 'Paid out'), parts: paid, ink: 'var(--muted2)' },
    { key: 'ready', label: tx(lang, 'Hakediş oldu', 'Earned, ready to pay'), parts: ready, ink: 'var(--ink-ok)' },
    { key: 'wait', label: tx(lang, 'Müşteri ödeyince', 'Once client pays'), parts: waiting, ink: 'var(--ink-wait)' },
  ].filter(r => r.parts.length > 0 || (r.key === 'ready' && waiting.length > 0))
  const open = ready.length > 0 || waiting.length > 0
  const sum = total.length === 1 ? total[0][1] : 0   // çubuk yalnız tek para biriminde anlamlı
  return (
    <div className="w-full sm:w-[270px] rounded-2xl px-4 py-3" style={{ color: C.text, background: open ? 'var(--debt-bg)' : 'color-mix(in srgb, var(--ink-ok) 14%, var(--soft-base))', border: `1px solid color-mix(in srgb, ${open ? 'var(--brand)' : 'var(--ink-ok)'} 45%, transparent)` }}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-xs font-semibold">{tx(lang, 'Toplam komisyon', 'Total commission')}</span>
        <b className="text-xl leading-tight font-semibold tabular-nums">{total.length ? partsText(total) : '0'}</b>
      </p>
      {sum > 0 && (
        <div className="mt-2 flex gap-0.5 h-1.5 rounded-full overflow-hidden" aria-hidden>
          {rows.filter(r => r.parts.length > 0).map(r => <span key={r.key} style={{ width: `${r.parts[0][1] / sum * 100}%`, background: r.ink, opacity: r.key === 'wait' ? 0.45 : 1 }} />)}
        </div>
      )}
      <div className="mt-2 space-y-1">
        {rows.map(r => (
          <p key={r.key} className={`flex items-center justify-between gap-3 text-xs ${r.key === 'ready' && ready.length ? '-mx-2 px-2 py-1 rounded-lg' : ''}`}
            style={r.key === 'ready' && ready.length ? { background: 'linear-gradient(90deg, color-mix(in srgb, var(--ink-ok) 5%, transparent), color-mix(in srgb, var(--ink-ok) 16%, transparent))' } : undefined}>
            <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-full shrink-0" style={{ background: r.ink, opacity: r.key === 'wait' ? 0.6 : 1 }} />{r.label}</span>
            <b className={`text-right font-semibold tabular-nums ${r.key === 'ready' && ready.length ? 'text-lg leading-tight' : ''}`} style={{ color: r.ink }}>{r.parts.length ? partsText(r.parts) : '0'}</b>
          </p>
        ))}
      </div>
      {ready.length > 0 && <Worth parts={ready} label={tx(lang, 'hakediş', 'earned')} />}
    </div>
  )
}

export type Info = { icon: LucideIcon; label: string; value: ReactNode; color: string }

const tileStyle = { background: 'var(--bg2)', border: '1px solid var(--line2)' }
const iconStyle = (color: string) => ({ background: `color-mix(in srgb, ${color} 18%, transparent)`, color: `color-mix(in srgb, ${color} 75%, var(--tx))` })

/** Her kutuda aynı düzen: üstte küçük başlık, altında değer. */
export function InfoTiles({ items }: { items: Info[] }) {
  return (
    <div className="mt-3 grid grid-cols-2 lg:grid-cols-3 gap-2">
      {items.map(x => (
        <div key={x.label} className="flex items-center gap-2.5 rounded-xl px-3 py-2" style={tileStyle}>
          <span className="hidden sm:flex w-9 h-9 rounded-xl items-center justify-center shrink-0" style={iconStyle(x.color)}><x.icon size={17} /></span>
          <span className="min-w-0 block self-start sm:self-center">
            <span className="block text-[11px]" style={{ color: 'var(--muted2)' }}>{x.label}</span>
            <span className="block text-sm font-bold leading-snug break-words" style={{ color: C.text }}>{x.value}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

export type Stat = { icon: LucideIcon; title: string; color: string; stats: { n: number; text: string }[] }

/** Sayı kartları: başlık, altında yan yana sayılar. Mobilde başlık solda, sayılar sağda tek satır. */
export function StatCards({ items }: { items: Stat[] }) {
  return (
    <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
      {items.map(x => (
        <div key={x.title} className="rounded-xl px-3 py-2 flex items-center sm:block" style={tileStyle}>
          <p className="flex flex-1 items-center gap-2 text-xs font-semibold" style={{ color: C.text }}>
            <span className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0" style={iconStyle(x.color)}><x.icon size={13} /></span>{x.title}
          </p>
          <div className="flex sm:mt-1">
            {x.stats.map((s, i) => (
              <div key={s.text} className={`w-[92px] sm:w-auto sm:flex-1 flex items-baseline gap-1.5 ${i ? 'pl-3' : ''}`} style={i ? { borderLeft: '1px solid var(--line)' } : undefined}>
                <p className="text-lg font-bold leading-tight tabular-nums" style={{ color: i ? `color-mix(in srgb, ${x.color} 65%, var(--tx))` : C.text }}>{s.n}</p>
                <p className="text-[11px]" style={{ color: 'var(--muted2)' }}>{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Yerleşmelerin ilk başlangıcı, bitişi (süren varsa boş) ve sayıları. */
export function placementSpan(list: { start_date: string | null; end_date: string | null; is_active: boolean | null }[]) {
  const starts = list.map(p => p.start_date).filter((d): d is string => !!d).sort()
  const ends = list.map(p => p.end_date).filter((d): d is string => !!d).sort()
  return { active: list.filter(p => p.is_active).length, first: starts[0] ?? null, last: starts.at(-1) ?? null, end: ends.at(-1) ?? null }
}

/** "15.12.2026 - 20.01.2027"; süren yerleşmede "15.12.2026 - ...". Yerleşme yoksa "-". */
export function spanText(s: ReturnType<typeof placementSpan>) {
  if (!s.first) return '-'
  return `${fmtDate(s.first)} - ${s.active ? '...' : fmtDate(s.end) || '...'}`
}

type Placed = { employer_id: number | null; candidate_id: number | null; employer_agent_id: number | null; candidate_agent_id: number | null }

/** Aracının tarafı olduğu yerleşmelerdeki aday ve işveren sayısı (aynı kişi bir kez sayılır). */
export function placedCounts(list: Placed[], agentId: number) {
  return {
    applicants: new Set(list.filter(p => p.candidate_agent_id === agentId).map(p => p.candidate_id)).size,
    employers: new Set(list.filter(p => p.employer_agent_id === agentId).map(p => p.employer_id)).size,
  }
}
