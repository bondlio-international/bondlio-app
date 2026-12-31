'use client'

// Talep takibi (aday sunulmamış / bekleyen / kazanılan / kaybedilen / pasif) ve talep performansı

import { useState } from 'react'
import Link from 'next/link'
import { ChartPie, ClipboardList } from 'lucide-react'
import { C, PASSIVE, fmtDate, tx } from '@/components/ui'
import { useLookups } from '@/lib/useLookups'
import { showName } from '@/lib/i18n'
import { lostAt, noneSent, outcomeOf, type LostAt, type Order } from '@/lib/dashboard'
import { Gauge, P, Panel, ink } from '@/components/dashboard/charts'

export const OUTCOME = { won: P.sage, lost: P.rose, passive: PASSIVE, waiting: P.sand }
export const LOST_LABEL: Record<LostAt, [string, string]> = {
  unsent: ['Hiç aday sunulmadan', 'Before any applicant was sent'],
  sent: ['Aday sunulduktan sonra', 'After applicants were sent'],
  interview: ['Görüşmeden sonra', 'After the interview'],
  selected: ['Aday seçildikten sonra', 'After an applicant was selected'],
}
type Tab = 'unsent' | 'waiting' | 'won' | 'lost' | 'passive'

export function OrderTracking({ orders, inPeriod, lang, className }: { orders: Order[]; inPeriod: (d: string | null) => boolean; lang: string; className?: string }) {
  const { lookups } = useLookups()
  const [tab, setTab] = useState<Tab>('unsent')
  const open = orders.filter(o => outcomeOf(o) === 'waiting'), closed = orders.filter(o => inPeriod(o.created_at))
  const groups: Record<Tab, Order[]> = {
    unsent: open.filter(noneSent), waiting: open,
    won: closed.filter(o => outcomeOf(o) === 'won'), lost: closed.filter(o => outcomeOf(o) === 'lost'), passive: closed.filter(o => outcomeOf(o) === 'passive'),
  }
  const now = tx(lang, 'şu an', 'right now'), period = tx(lang, 'bu dönemde', 'in this period')
  const tabs: { key: Tab; label: string; sub: string; color: string }[] = [
    { key: 'unsent', label: tx(lang, 'Aday sunulmamış', 'No applicant sent'), sub: now, color: P.peach },
    { key: 'waiting', label: tx(lang, 'Bekleyen', 'Pending'), sub: now, color: OUTCOME.waiting },
    { key: 'won', label: tx(lang, 'Kazanılan', 'Won'), sub: period, color: OUTCOME.won },
    { key: 'lost', label: tx(lang, 'Kaybedilen', 'Lost'), sub: period, color: OUTCOME.lost },
    { key: 'passive', label: tx(lang, 'Pasif', 'Passive'), sub: period, color: OUTCOME.passive },
  ]
  const early = tab === 'unsent' || tab === 'waiting'
  const rows = [...groups[tab]].sort((a, b) => early
    ? (a.desired_start ?? '9999').localeCompare(b.desired_start ?? '9999') || (a.created_at ?? '').localeCompare(b.created_at ?? '')
    : (b.created_at ?? '').localeCompare(a.created_at ?? ''))

  return (
    <Panel title={tx(lang, 'Talep takibi', 'Order follow-up')} icon={<ClipboardList size={16} color={ink(P.peach)} />} className={className}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tabs.map(t => {
          const on = tab === t.key
          return (
            <button key={t.key} type="button" aria-pressed={on} onClick={() => setTab(t.key)} className="min-w-0 rounded-xl px-3 py-2 text-left transition-colors"
              style={{ background: on ? `color-mix(in srgb, ${t.color} 20%, transparent)` : 'var(--bg2)', boxShadow: on ? `inset 0 0 0 1px color-mix(in srgb, ${t.color} 55%, transparent)` : undefined }}>
              <span className="block truncate text-[11px]" style={{ color: C.text }} title={t.label}>{t.label}</span>
              <span className="block text-[34px] leading-tight tabular-nums" style={{ color: ink(t.color), fontWeight: 300, letterSpacing: '-0.03em' }}>{groups[t.key].length}</span>
              <span className="block text-[10px]" style={{ color: C.muted }}>{t.sub}</span>
            </button>
          )
        })}
      </div>
      {!rows.length ? <p className="pt-3 text-xs" style={{ color: C.muted }}>{tx(lang, 'Bu grupta talep yok.', 'No orders in this group.')}</p> : (
        <ul className="mt-3 max-h-60 space-y-1 overflow-y-auto">
          {rows.map(o => {
            const sent = o.request_candidates.filter(c => c.status !== 'Önerildi').length
            return (
              <li key={o.id}>
                <Link href={`/dashboard/employers/${o.employer_id}#order-${o.id}`} className="flex items-center gap-3 rounded-xl px-3 py-1.5 hover:bg-orange-50" style={{ background: 'var(--bg2)' }}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px]" style={{ color: C.text }}>{o.employers?.full_name ?? '—'} <span className="text-[11px]" style={{ color: C.muted }}>#{o.id}</span></span>
                    <span className="block truncate text-[11px]" style={{ color: C.muted }}>
                      {showName(o.service ?? '', lookups.services, lang)} · {tab === 'lost' || tab === 'passive' ? tx(lang, ...LOST_LABEL[lostAt(o)]) : showName(o.stage ?? '', lookups.requestStages, lang)}
                      {tab === 'waiting' && ` · ${tx(lang, `${sent} aday sunuldu`, `${sent} applicants sent`)}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-xs tabular-nums" style={{ color: C.text }}>
                    <span className="block text-[10px]" style={{ color: C.muted }}>{early ? tx(lang, 'İstenen başlama', 'Wanted start') : tx(lang, 'Talep tarihi', 'Order date')}</span>
                    {fmtDate(early ? o.desired_start : o.created_at) || '—'}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

export function OrderPerformance({ orders, today, lang, className }: { orders: Order[]; today: string; lang: string; className?: string }) {
  const keys = ['won', 'lost', 'passive', 'waiting'] as const
  const label = { won: tx(lang, 'Kazanılan', 'Won'), lost: tx(lang, 'Kaybedilen', 'Lost'), passive: tx(lang, 'Pasif', 'Passive'), waiting: tx(lang, 'Bekleyen', 'Pending') }
  const items = (list: Order[]) => keys.map(k => ({ key: k, label: label[k], color: OUTCOME[k], value: list.filter(o => outcomeOf(o) === k).length }))
  const all = items(orders), done = all[0].value + all[1].value + all[2].value
  const [y, m] = today.split('-').map(Number)
  const month = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'tr-TR', { month: 'short', timeZone: 'UTC' })
  const trend = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 6 + i, 1)), key = d.toISOString().slice(0, 7), list = orders.filter(o => o.created_at?.startsWith(key))
    return { key, label: month.format(d), total: list.length, values: items(list) }
  }).filter(t => t.total)
  return (
    <Panel tone={P.sage} strength={14} title={tx(lang, 'Talep performansı', 'Order performance')} icon={<ChartPie size={16} color={ink(P.sage)} />} className={className}>
      <Gauge slices={all} share={done ? all[0].value / done : null} label={tx(lang, 'kazanma', 'win rate')} color={P.sage} />
      <div className="mt-4 space-y-2">
        <p className="text-[11px]" style={{ color: C.muted }}>{tx(lang, 'Açıldığı aya göre', 'By month opened')}</p>
        {trend.map(t => (
          <div key={t.key} className="flex items-center gap-2 text-[11px]" style={{ color: C.muted }} title={t.values.map(v => `${v.label}: ${v.value}`).join(' · ')}>
            <span className="w-8 shrink-0">{t.label}</span>
            <span className="flex h-1.5 min-w-0 flex-1 gap-0.5">{t.values.filter(v => v.value).map(v => <span key={v.key} className="rounded-full" style={{ flexGrow: v.value, background: v.color }} />)}</span>
            <span className="w-6 shrink-0 text-right text-[15px] tabular-nums" style={{ color: C.text, fontWeight: 300 }}>{t.total}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] leading-snug" style={{ color: C.muted }}>{tx(lang, 'Kazanma: kapanan taleplerden (kaybedilen ve pasif dahil) kaçı yerleşti', 'Win rate: closed orders (lost and passive included) that ended in a placement')}</p>
    </Panel>
  )
}
