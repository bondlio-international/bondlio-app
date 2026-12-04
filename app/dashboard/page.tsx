'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AlertTriangle, Bell, Building2, ClipboardList, Clock, Handshake, Link2, Trophy, Users, XCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { FinanceCards } from '@/components/FinanceCards'
import { DashboardOrders, type DashboardOrder } from '@/components/DashboardOrders'
import { DashboardRates } from '@/components/DashboardRates'
import { Card, Empty, REQ_DONE, REQ_LOST, TINT, fmtDate, isOpenRequest, tx } from '@/components/ui'

type Named = { full_name: string | null }
type PlacementSummary = {
  id: number
  employer_id: number
  employers: Named | null
  candidates: Named | null
  start_date: string | null
}
type Alert = Pick<DashboardOrder, 'id' | 'employer_id' | 'employers' | 'stage' | 'is_active'> & {
  alert_date: string
  alert_time: string | null
}
type DashboardData = {
  today: string
  orders: DashboardOrder[] | null
  alerts: Alert[] | null
  replacements: PlacementSummary[] | null
  recent: PlacementSummary[] | null
  employerCount: number | null
  candidateCount: number | null
  agentCount: number | null
  activeAgentCount: number | null
  activePlacements: { count: number; employerIds: number[] } | null
  endedPlacementCount: number | null
  replacementCount: number | null
}

async function fetchActivePlacements(supabase: ReturnType<typeof createClient>) {
  const employerIds = new Set<number>()
  const pageSize = 500
  let count = 0
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from('matches').select('employer_id')
      .eq('is_active', true).order('id').range(offset, offset + pageSize - 1)
    if (error) return null
    count += data.length
    for (const row of data) if (row.employer_id != null) employerIds.add(row.employer_id)
    if (data.length < pageSize) return { count, employerIds: [...employerIds] }
  }
}

async function fetchOrders(supabase: ReturnType<typeof createClient>) {
  const orders: DashboardOrder[] = []
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from('requests')
      .select('id, employer_id, employers(full_name), service, stage, desired_start, created_at, is_active, request_candidates(status)')
      .order('id').range(offset, offset + pageSize - 1)
      .overrideTypes<DashboardOrder[], { merge: false }>()
    if (error) return null
    orders.push(...data)
    if (data.length < pageSize) return orders
  }
}

export default function DashboardPage() {
  const { canSeeMoney, lang } = useLang()
  const [data, setData] = useState<DashboardData | null>(null)
  useEffect(() => {
    let alive = true
    const supabase = createClient()
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(new Date())
    const until = new Date(today + 'T00:00:00Z')
    until.setUTCDate(until.getUTCDate() + 2)
    const placements = supabase.from('matches')
    const placementFields = 'id, employer_id, employers(full_name), candidates(full_name), start_date'
    Promise.all([
      fetchOrders(supabase),
      supabase.from('requests').select('id, employer_id, employers(full_name), stage, is_active, alert_date, alert_time')
        .gte('alert_date', today).lte('alert_date', until.toISOString().slice(0, 10))
        .order('alert_date').order('alert_time').overrideTypes<Alert[], { merge: false }>(),
      placements.select(placementFields, { count: 'exact' }).eq('replacement_requested', true)
        .order('id', { ascending: false }).overrideTypes<PlacementSummary[], { merge: false }>(),
      placements.select(placementFields).order('created_at', { ascending: false }).limit(5)
        .overrideTypes<PlacementSummary[], { merge: false }>(),
      supabase.from('employers').select('id', { count: 'exact', head: true }),
      supabase.from('candidates').select('id', { count: 'exact', head: true }),
      supabase.from('agents').select('id', { count: 'exact', head: true }),
      supabase.from('agents').select('id', { count: 'exact', head: true }).eq('active', true),
      fetchActivePlacements(supabase),
      placements.select('id', { count: 'exact', head: true }).eq('is_active', false),
    ]).then(([orders, alerts, replacements, recent, employers, candidates, agents, activeAgents, activePlacements, ended]) => {
      if (!alive) return
      setData({
        today, orders, alerts: alerts.data?.filter(isOpenRequest) ?? null, replacements: replacements.data, recent: recent.data,
        employerCount: employers.count, candidateCount: candidates.count, agentCount: agents.count, activeAgentCount: activeAgents.count,
        activePlacements, endedPlacementCount: ended.count, replacementCount: replacements.count,
      })
    }).catch(() => {
      if (alive) setData({
        today, orders: null, alerts: null, replacements: null, recent: null,
        employerCount: null, candidateCount: null, agentCount: null, activeAgentCount: null,
        activePlacements: null, endedPlacementCount: null, replacementCount: null,
      })
    })
    return () => { alive = false }
  }, [])

  const loadError = tx(lang, 'Veri yüklenemedi.', 'Could not load data.')
  const openOrders = data?.orders?.filter(isOpenRequest)
  const activeEmployers = openOrders && data?.activePlacements
    ? new Set([...data.activePlacements.employerIds, ...openOrders.flatMap(order => order.employer_id == null ? [] : [order.employer_id])]).size
    : null
  const metrics = [
    { label: tx(lang, 'İşveren', 'Employers'), value: data?.employerCount, active: activeEmployers, icon: Building2, color: '#7C3AED' },
    { label: tx(lang, 'Aracı', 'Agents'), value: data?.agentCount, active: data?.activeAgentCount, icon: Handshake, color: '#C2410C' },
    { label: tx(lang, 'Toplam Aday', 'Total Applicants'), value: data?.candidateCount, icon: Users, color: '#2563EB' },
    { label: tx(lang, 'Aktif Yerleşme', 'Active Placements'), value: data?.activePlacements?.count, icon: Link2, color: '#047857' },
    { label: tx(lang, 'Açık Talep', 'Open Orders'), value: openOrders?.length, icon: ClipboardList, color: '#0E7490' },
    { label: tx(lang, 'Biten Yerleşme', 'Ended Placements'), value: data?.endedPlacementCount, icon: Clock, color: '#475569' },
    { label: tx(lang, 'Değişim Talebi', 'Replacement Requests'), value: data?.replacementCount, icon: AlertTriangle, color: '#A16207' },
    { label: tx(lang, 'Kazanılan Talep', 'Won Orders'), value: data?.orders?.filter(order => order.stage === REQ_DONE).length, icon: Trophy, color: '#15803D' },
    { label: tx(lang, 'Kaybedilen Talep', 'Lost Orders'), value: data?.orders?.filter(order => REQ_LOST.includes(order.stage ?? '')).length, icon: XCircle, color: '#B91C1C' },
  ]
  const ratesPanel = <DashboardRates lang={lang} />
  const orderPanel = data?.orders ? <DashboardOrders orders={data.orders} today={data.today} lang={lang} />
    : <Card><Empty>{data ? loadError : tx(lang, 'Talepler yükleniyor…', 'Loading orders…')}</Empty></Card>
  const renderMetrics = (outstandingCard?: ReactNode) => (
      <dl className={`grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 ${outstandingCard ? '2xl:grid-cols-10' : '2xl:grid-cols-9'}`}>
        {metrics.map(({ label, value, active, icon: Icon, color }) => (
          <div key={label} className="min-w-0 rounded-xl border border-[#ede9e3] bg-white px-3 py-2">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-gray-600"><Icon size={14} color={color} className="shrink-0" />{label}</dt>
            <dd className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <strong className="text-xl tabular-nums" style={{ color }}>{value ?? '—'}</strong>
              {active != null && <span className="text-[11px] text-gray-600">{active} {tx(lang, 'aktif', 'active')}</span>}
            </dd>
          </div>
        ))}
        {outstandingCard}
      </dl>
  )
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-gray-800">{tx(lang, 'Genel Bakış', 'Dashboard')}</h1>
      {canSeeMoney
        ? <FinanceCards lang={lang} renderMetrics={renderMetrics} ratesPanel={ratesPanel}>{orderPanel}</FinanceCards>
        : <>{renderMetrics()}{ratesPanel}{orderPanel}</>}

      {data && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Card title={tx(lang, 'Yaklaşan Alarmlar', 'Upcoming Alerts')} icon={<Bell size={16} color="#B91C1C" />}
              action={<span className="text-xs tabular-nums text-gray-600">{data.alerts?.length}</span>}>
              {!data.alerts?.length ? <Empty>{data.alerts ? tx(lang, 'Yaklaşan alarm yok.', 'No upcoming alerts.') : loadError}</Empty> : (
                <ul className="max-h-56 divide-y divide-gray-100 overflow-y-auto">
                  {data.alerts.map(alert => (
                    <li key={alert.id}>
                      <Link href={`/dashboard/employers/${alert.employer_id}#order-${alert.id}`}
                        className="flex justify-between gap-2 px-4 py-2.5 text-sm hover:bg-orange-50">
                        <span className="font-medium text-gray-800">{alert.employers?.full_name ?? '—'}</span>
                        <span className="shrink-0 text-xs tabular-nums text-red-700">{fmtDate(alert.alert_date)} {alert.alert_time?.slice(0, 5)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title={tx(lang, 'Değişim Talepleri', 'Replacement Requests')} icon={<AlertTriangle size={16} color="#B45309" />}
              action={<span className="text-xs tabular-nums text-gray-600">{data.replacementCount}</span>}>
              <PlacementList rows={data.replacements} empty={tx(lang, 'Değişim talebi yok.', 'No replacement requests.')} error={loadError} />
            </Card>
          </div>
          <Card title={tx(lang, 'Son Yerleşmeler', 'Recent Placements')} tint={TINT.requests} icon={<Link2 size={16} color="#0E7490" />}>
            <PlacementList rows={data.recent} empty={tx(lang, 'Yerleşme yok.', 'No placements.')} error={loadError} />
          </Card>
        </>
      )}
    </div>
  )
}

function PlacementList({ rows, empty, error }: { rows: PlacementSummary[] | null; empty: string; error: string }) {
  if (!rows?.length) return <Empty>{rows ? empty : error}</Empty>
  return (
    <ul className="max-h-56 divide-y divide-gray-100 overflow-y-auto">
      {rows.map(row => (
        <li key={row.id}>
          <Link href={`/dashboard/employers/${row.employer_id}`} className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-orange-50">
            <span className="min-w-0 text-sm text-gray-800"><strong className="font-medium">{row.employers?.full_name ?? '—'}</strong> · {row.candidates?.full_name ?? '—'}</span>
            {row.start_date && <time dateTime={row.start_date} className="shrink-0 text-xs tabular-nums text-gray-600">{fmtDate(row.start_date)}</time>}
          </Link>
        </li>
      ))}
    </ul>
  )
}
