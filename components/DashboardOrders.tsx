'use client'

import Link from 'next/link'
import { ArrowUpRight, ChartPie, ClipboardList } from 'lucide-react'
import { Card, C, Empty, TINT, fmtDate, isOpenRequest, REQ_DONE, REQ_LOST, tx } from '@/components/ui'
import { useLookups } from '@/lib/useLookups'
import { showName } from '@/lib/i18n'

export type DashboardOrder = {
  id: number
  employer_id: number | null
  employers: { full_name: string | null } | null
  service: string | null
  stage: string | null
  desired_start: string | null
  created_at: string | null
  is_active: boolean | null
  request_candidates: { status: string }[]
}

const OUTCOMES = [
  { key: 'won', tr: 'Kazanılan', en: 'Won', color: '#8bd1a5' },
  { key: 'lost', tr: 'Kaybedilen', en: 'Lost', color: '#eea9ae' },
  { key: 'waiting', tr: 'Bekleyen', en: 'Pending', color: '#E39724' },
] as const
type Outcome = typeof OUTCOMES[number]['key']
export type Filter = Outcome | 'unsent'

function outcome(order: DashboardOrder): Outcome | null {
  if (order.stage === REQ_DONE) return 'won'
  if (REQ_LOST.includes(order.stage ?? '')) return 'lost'
  return isOpenRequest(order) ? 'waiting' : null
}

export function DashboardOrders({ orders, lang, today, part, filter, setFilter }: {
  orders: DashboardOrder[]; lang: string; today: string; part: 'performance' | 'tracking'; filter: Filter; setFilter: (f: Filter) => void
}) {
  const { lookups } = useLookups()
  const groups: Record<Filter, DashboardOrder[]> = { won: [], lost: [], waiting: [], unsent: [] }
  for (const order of orders) {
    const status = outcome(order)
    if (status) groups[status].push(order)
    if (status === 'waiting' && !order.request_candidates.some(candidate => candidate.status !== 'Önerildi')) {
      groups.unsent.push(order)
    }
  }

  const total = groups.won.length + groups.lost.length + groups.waiting.length
  const percentage = new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'tr-TR', { style: 'percent', maximumFractionDigits: 1 })
  const segments: string[] = []
  let end = 0
  for (const item of OUTCOMES) {
    if (!groups[item.key].length) continue
    const start = end
    end += groups[item.key].length / total * 100
    segments.push(`${item.color} ${start}% ${end}%`)
  }
  const gradient = segments.length ? `conic-gradient(${segments.join(', ')})` : C.faint
  const filters = [{ key: 'unsent', tr: 'Aday sunulmamış', en: 'No applicants sent' }, ...OUTCOMES] as const
  const rows = [...groups[filter]].sort((a, b) => filter === 'unsent' || filter === 'waiting'
    ? (a.desired_start ?? '9999').localeCompare(b.desired_start ?? '9999') || (a.created_at ?? '').localeCompare(b.created_at ?? '')
    : (b.created_at ?? '').localeCompare(a.created_at ?? ''))

  const [year, month] = today.split('-').map(Number)
  const monthLabel = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'tr-TR', { month: 'short', timeZone: 'UTC' })
  const trend = Array.from({ length: 6 }, (_, index) => {
    const monthDate = new Date(Date.UTC(year, month - 6 + index, 1))
    const key = monthDate.toISOString().slice(0, 7)
    const values = OUTCOMES.map(item => ({ ...item, count: groups[item.key].filter(order => order.created_at?.startsWith(key)).length }))
    return { key, label: monthLabel.format(monthDate), values, total: values.reduce((sum, item) => sum + item.count, 0) }
  })
  const peak = Math.max(1, ...trend.map(point => point.total))

  if (part === 'performance') return (
      <Card title={tx(lang, 'Talep Performansı', 'Order Performance')} tint={TINT.candidates} icon={<ChartPie size={17} color="#87bbb7" />}>
        <div className="p-4">
          <div className="flex items-center gap-4 sm:gap-6">
            <div className="grid size-28 shrink-0 place-items-center rounded-full sm:size-32" style={{ background: gradient }}>
              <div className="grid size-[76%] content-center rounded-full text-center" style={{ background: "var(--donut-hole)", boxShadow: "inset 0 0 0 1px var(--line)" }}>
                <strong className="text-xl tabular-nums text-gray-800">{orders.length ? percentage.format(groups.won.length / orders.length) : '—'}</strong>
                <span className="text-[10px] text-gray-600">{tx(lang, 'Yerleşme oranı', 'Placement rate')}</span>
              </div>
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              {OUTCOMES.map(item => (
                <button key={item.key} type="button" onClick={() => setFilter(item.key)} aria-pressed={filter === item.key}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-gray-700 hover:bg-gray-50 aria-pressed:bg-gray-100">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: item.color }} />
                  <span className="flex-1">{tx(lang, item.tr, item.en)}</span>
                  <strong className="tabular-nums text-gray-900">{groups[item.key].length}</strong>
                </button>
              ))}
              <p className="px-2 text-[11px] text-gray-500">{tx(lang, 'Kazanılan ÷ tüm talepler', 'Won ÷ all orders')}</p>
            </div>
          </div>
          <div className="mt-4 border-t border-gray-100 pt-3">
            <p className="text-xs font-semibold text-gray-600">{tx(lang, 'Açılış ayına göre talepler', 'Orders by month opened')}</p>
            <div className="mt-2 grid grid-cols-6 gap-2">
              {trend.map(point => (
                <div key={point.key} className="text-center" title={point.values.map(item => `${tx(lang, item.tr, item.en)}: ${item.count}`).join(' · ')}>
                  <div className="flex h-20 items-end justify-center">
                    <div className="flex w-7 max-w-full flex-col-reverse overflow-hidden rounded-t-md" style={{ height: `${point.total / peak * 100}%` }}>
                      {point.values.filter(item => item.count > 0).map(item => (
                        <span key={item.key} style={{ flex: item.count, background: item.color }} />
                      ))}
                    </div>
                  </div>
                  <p className="mt-1 truncate text-[10px] text-gray-600">{point.label} <span className="font-semibold tabular-nums">{point.total}</span></p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Card>
  )

  return (
      <Card title={tx(lang, 'Talep Takibi', 'Order Follow-up')} tint={TINT.employers} icon={<ClipboardList size={17} color="#cd9a89" />}>
        <div className="flex flex-wrap gap-1.5 border-b border-gray-100 px-3 py-2.5">
          {filters.map(item => (
            <button key={item.key} type="button" onClick={() => setFilter(item.key)} aria-pressed={filter === item.key}
              className="rounded-lg px-2 py-1.5 text-xs font-medium text-gray-700 hover:bg-orange-50 aria-pressed:bg-orange-100 aria-pressed:text-orange-900">
              {tx(lang, item.tr, item.en)} <span className="tabular-nums">({groups[item.key].length})</span>
            </button>
          ))}
        </div>
        {!rows.length ? <Empty>{tx(lang, 'Bu grupta talep yok.', 'No orders in this group.')}</Empty> : (
          <ul className="max-h-64 divide-y divide-gray-100 overflow-y-auto">
            {rows.map(order => (
              <li key={order.id}>
                <Link href={`/dashboard/employers/${order.employer_id}#order-${order.id}`}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-orange-50">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-gray-800">{order.employers?.full_name ?? '—'} <span className="text-xs font-normal text-gray-500">#{order.id}</span></p>
                    <p className="truncate text-xs text-gray-600">{showName(order.service ?? '', lookups.services, lang)} · {showName(order.stage ?? '', lookups.requestStages, lang)}</p>
                  </div>
                  {order.desired_start && <time dateTime={order.desired_start} className="shrink-0 text-xs tabular-nums text-gray-700">{fmtDate(order.desired_start)}</time>}
                  <ArrowUpRight size={14} className="shrink-0 text-gray-500" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
  )
}
