'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Users, Building2, Handshake, Link2, Bell, AlertTriangle, Clock, FileText } from 'lucide-react'
import { useLang } from '@/lib/LangContext'
import Link from 'next/link'
import { FinanceCards } from '@/components/FinanceCards'
import { tx } from '@/components/ui'
import { useLookups } from '@/lib/useLookups'
import { showName } from '@/lib/i18n'

export default function DashboardPage() {
  const supabase = createClient()
  const { canSeeMoney, lang } = useLang()
  const { lookups } = useLookups()
  const dateFmt = (d: string) => new Date(d).toLocaleDateString(lang === 'en' ? 'en-GB' : 'tr-TR')
  const [loading, setLoading] = useState(true)
  const [counts, setCounts] = useState({
    candidates: 0,
    employers: 0,
    agents: 0,
    matches_active: 0,
    matches_passive: 0,
    requests_open: 0,
    replacement: 0,
    pending_commission: 0,
  })
  const [alerts, setAlerts] = useState<any[]>([])
  const [replacements, setReplacements] = useState<any[]>([])
  const [recentMatches, setRecentMatches] = useState<any[]>([])
  const [openRequests, setOpenRequests] = useState<any[]>([])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchAll() }, [canSeeMoney])

  // Rol yüklenince tekrar çekilir; geç dönen eski isteğin sonucu yenisini ezmesin
  const fetchSeq = useRef(0)
  const fetchAll = async () => {
    const seq = ++fetchSeq.current
    setLoading(true)
    const twoDaysLater = new Date()
    twoDaysLater.setDate(twoDaysLater.getDate() + 2)
    const twoDaysStr = twoDaysLater.toISOString().split('T')[0]
    const todayStr = new Date().toISOString().split('T')[0]


    const [
      { count: candidates },
      { count: employers },
      { count: agents },
      { count: matches_active },
      { count: matches_passive },
      { count: requests_open },
      { count: replacement },
      { count: pending_commission },
      { data: alertData },
      { data: replacementData },
      { data: matchData },
      { data: requestData },
    ] = await Promise.all([
      supabase.from('candidates').select('*', { count: 'exact', head: true }),
      supabase.from('employers').select('*', { count: 'exact', head: true }),
      supabase.from('agents').select('*', { count: 'exact', head: true }).eq('active', true),
      supabase.from('matches').select('*', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('matches').select('*', { count: 'exact', head: true }).eq('is_active', false),
      supabase.from('requests').select('*', { count: 'exact', head: true }).not('stage', 'in', '("Yerleşti","Anlaşamadılar","Vazgeçti")'),
      supabase.from('matches').select('*', { count: 'exact', head: true }).eq('replacement_requested', true),
      supabase.from('matches').select('*', { count: 'exact', head: true }).or('employer_agent_paid.eq.false,candidate_agent_paid.eq.false').eq('is_active', true),
      supabase.from('requests').select('id, employer_id, employers(full_name), alert_date, stage').lte('alert_date', twoDaysStr).gte('alert_date', todayStr).order('alert_date'),
      supabase.from('matches').select('id, employer_id, employers(full_name), candidates(full_name)').eq('replacement_requested', true).limit(5),
      supabase.from('matches').select('id, employer_id, employers(full_name), candidates(full_name), status, start_date, bondlio_fee, fee_currency').order('created_at', { ascending: false }).limit(5),
      supabase.from('requests').select('id, employer_id, employers(full_name), service, stage, desired_start').not('stage', 'in', '("Yerleşti","Anlaşamadılar","Vazgeçti")').order('created_at', { ascending: false }).limit(5),
    ])

    if (seq !== fetchSeq.current) return

    setCounts({
      candidates: candidates ?? 0,
      employers: employers ?? 0,
      agents: agents ?? 0,
      matches_active: matches_active ?? 0,
      matches_passive: matches_passive ?? 0,
      requests_open: requests_open ?? 0,
      replacement: replacement ?? 0,
      pending_commission: pending_commission ?? 0,
    })
    setAlerts(alertData ?? [])
    setReplacements(replacementData ?? [])
    setRecentMatches(matchData ?? [])
    setOpenRequests(requestData ?? [])
    setLoading(false)
  }

  const statusColors: Record<string, string> = {
    'Devam Ediyor': '#10B981',
    'Sözleşme Bitti': '#3B82F6',
    'Dikkat': '#F59E0B',
    'Tehlike Çanları': '#EF4444',
    'Ayrıldı - Aile Kaynaklı': '#F59E0B',
    'Ayrıldı - Çalışan Kaynaklı': '#F97316',
    'Kaçtı': '#7F1D1D',
  }

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <p className="text-gray-400">{tx(lang, 'Yükleniyor...', 'Loading...')}</p>
    </div>
  )

  return (
    <div className="space-y-5">

      {/* Para özeti (SMT tasarımı) — agent görmez */}
      {canSeeMoney && <FinanceCards lang={lang} />}

      {/* Üst 4 kart */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        {[
          { label: tx(lang, 'Toplam İşveren', 'Employers'), value: counts.employers, icon: Building2, color: '#8B5CF6' },
          { label: tx(lang, 'Toplam Aday', 'Applicants'), value: counts.candidates, icon: Users, color: '#3B82F6' },
          { label: tx(lang, 'Aktif Aracı', 'Active Agents'), value: counts.agents, icon: Handshake, color: '#E8673A' },
          { label: tx(lang, 'Aktif Yerleşme', 'Active Placements'), value: counts.matches_active, icon: Link2, color: '#10B981' },
        ].map(card => {
          const Icon = card.icon
          return (
            <div key={card.label} className="bg-white rounded-2xl p-3 md:p-5" style={{ border: '1px solid #ede9e3' }}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-gray-400 mb-1">{card.label}</p>
                  <p className="text-2xl md:text-3xl font-bold" style={{ color: '#4A4A4A' }}>{card.value}</p>
                </div>
                <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: `${card.color}18` }}>
                  <Icon size={20} color={card.color} />
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* İkinci 4 kart */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        {[
          { label: tx(lang, 'Açık Talep', 'Open Orders'), value: counts.requests_open, icon: FileText, color: '#6B7280' },
          { label: tx(lang, 'Biten Yerleşme', 'Ended Placements'), value: counts.matches_passive, icon: Clock, color: '#9CA3AF' },
          { label: tx(lang, 'Değişim Talebi', 'Replacement Requests'), value: counts.replacement, icon: AlertTriangle, color: counts.replacement > 0 ? '#EF4444' : '#9CA3AF' },
          ...(canSeeMoney ? [{ label: tx(lang, 'Bekleyen Komisyon', 'Pending Commissions'), value: counts.pending_commission, icon: Bell, color: counts.pending_commission > 0 ? '#F59E0B' : '#9CA3AF' }] : []),
        ].map(card => {
          const Icon = card.icon
          return (
            <div key={card.label} className="bg-white rounded-2xl p-3 md:p-5" style={{ border: '1px solid #ede9e3' }}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-gray-400 mb-1">{card.label}</p>
                  <p className="text-2xl md:text-3xl font-bold" style={{ color: card.color }}>{card.value}</p>
                </div>
                <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: `${card.color}18` }}>
                  <Icon size={20} color={card.color} />
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Yapılacaklar */}
      <div className="grid grid-cols-1 gap-4">

        {/* Yapılacaklar: alarmlar ve değişim talepleri yan yana */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">

          {/* Alarmlar */}
          <div className="bg-white rounded-2xl" style={{ border: '1px solid #ede9e3' }}>
            <div className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: '1px solid #ede9e3' }}>
              <Bell size={15} color="#EF4444" />
              <p className="text-sm font-semibold" style={{ color: '#4A4A4A' }}>{tx(lang, 'Yaklaşan Alarmlar', 'Upcoming Alerts')}</p>
              <span className="ml-auto text-xs px-2 py-0.5 rounded-full"
                style={{ background: alerts.length > 0 ? '#FEF2F2' : '#F7F6FB', color: alerts.length > 0 ? '#EF4444' : '#9CA3AF' }}>
                {alerts.length}
              </span>
            </div>
            {alerts.length === 0 ? (
              <p className="text-xs text-gray-400 p-4">{tx(lang, 'Yaklaşan alarm yok.', 'No upcoming alerts.')}</p>
            ) : alerts.map(a => (
              <div key={a.id} className="flex items-center justify-between px-4 py-2.5"
                style={{ borderBottom: '1px solid #f3f0eb' }}>
                <div>
                  <p className="text-sm" style={{ color: '#4A4A4A' }}><Link href={`/dashboard/employers/${a.employer_id}`} className="hover:underline">{a.employers?.full_name ?? '-'}</Link></p>
                  <p className="text-xs" style={{ color: '#9CA3AF' }}>{showName(a.stage ?? '', lookups.requestStages, lang)}</p>
                </div>
                <span className="text-xs font-medium" style={{ color: '#EF4444' }}>
                  {a.alert_date ? dateFmt(a.alert_date) : '-'}
                </span>
              </div>
            ))}
          </div>

          {/* Değişim talepleri */}
          <div className="bg-white rounded-2xl" style={{ border: '1px solid #ede9e3' }}>
            <div className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: '1px solid #ede9e3' }}>
              <AlertTriangle size={15} color="#F59E0B" />
              <p className="text-sm font-semibold" style={{ color: '#4A4A4A' }}>{tx(lang, 'Değişim Talepleri', 'Replacement Requests')}</p>
              <span className="ml-auto text-xs px-2 py-0.5 rounded-full"
                style={{ background: replacements.length > 0 ? '#FEF3C7' : '#F7F6FB', color: replacements.length > 0 ? '#D97706' : '#9CA3AF' }}>
                {replacements.length}
              </span>
            </div>
            {replacements.length === 0 ? (
              <p className="text-xs text-gray-400 p-4">{tx(lang, 'Değişim talebi yok.', 'No replacement requests.')}</p>
            ) : replacements.map(r => (
              <div key={r.id} className="flex items-center justify-between px-4 py-2.5"
                style={{ borderBottom: '1px solid #f3f0eb' }}>
                <p className="text-sm" style={{ color: '#4A4A4A' }}>
                  <Link href={`/dashboard/employers/${r.employer_id}`} className="hover:underline">{r.employers?.full_name ?? '-'}</Link> → {r.candidates?.full_name ?? '-'}
                </p>
                <span className="text-xs px-2 py-0.5 rounded-full"
                  style={{ background: '#FEF2F2', color: '#EF4444' }}>⚠️ {tx(lang, 'Değişim', 'Replacement')}</span>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* Alt — Son eşleşmeler + Açık talepler */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

        {/* Son eşleşmeler */}
        <div className="bg-white rounded-2xl" style={{ border: '1px solid #ede9e3' }}>
          <div className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: '1px solid #ede9e3' }}>
            <Link2 size={15} color="#E8673A" />
            <p className="text-sm font-semibold" style={{ color: '#4A4A4A' }}>{tx(lang, 'Son Yerleşmeler', 'Recent Placements')}</p>
          </div>
          {recentMatches.length === 0 ? (
            <p className="text-xs text-gray-400 p-4">{tx(lang, 'Yerleşme yok.', 'No placements.')}</p>
          ) : recentMatches.map((m, i) => (
            <div key={m.id} className="flex items-center justify-between px-4 py-2.5"
              style={{ borderBottom: i < recentMatches.length - 1 ? '1px solid #f3f0eb' : 'none' }}>
              <div>
                <p className="text-sm" style={{ color: '#4A4A4A' }}>
                  <Link href={`/dashboard/employers/${m.employer_id}`} className="hover:underline">{m.employers?.full_name ?? '-'}</Link> → {m.candidates?.full_name ?? '-'}
                </p>
                <p className="text-xs" style={{ color: '#9CA3AF' }}>
                  {m.start_date ? dateFmt(m.start_date) : '-'}
                  {canSeeMoney && m.bondlio_fee ? ` · ${m.bondlio_fee} ${m.fee_currency}` : ''}
                </p>
              </div>
              {m.status && (
                <span className="text-xs px-2 py-0.5 rounded-full text-white"
                  style={{ background: statusColors[m.status] ?? '#6B7280' }}>
                  {showName(m.status, lookups.matchStatus, lang)}
                </span>
              )}
            </div>
          ))}
        </div>

        {/* Açık talepler */}
        <div className="bg-white rounded-2xl" style={{ border: '1px solid #ede9e3' }}>
          <div className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: '1px solid #ede9e3' }}>
            <FileText size={15} color="#E8673A" />
            <p className="text-sm font-semibold" style={{ color: '#4A4A4A' }}>{tx(lang, 'Açık Talepler', 'Open Orders')}</p>
          </div>
          {openRequests.length === 0 ? (
            <p className="text-xs text-gray-400 p-4">{tx(lang, 'Açık talep yok.', 'No open orders.')}</p>
          ) : openRequests.map((r, i) => (
            <div key={r.id} className="flex items-center justify-between px-4 py-2.5"
              style={{ borderBottom: i < openRequests.length - 1 ? '1px solid #f3f0eb' : 'none' }}>
              <div>
                <p className="text-sm" style={{ color: '#4A4A4A' }}><Link href={`/dashboard/employers/${r.employer_id}`} className="hover:underline">{r.employers?.full_name ?? '-'}</Link></p>
                <p className="text-xs" style={{ color: '#9CA3AF' }}>
                  {r.service ? showName(r.service, lookups.services, lang) : '-'}
                  {r.desired_start ? ` · ${dateFmt(r.desired_start)}` : ''}
                </p>
              </div>
              {r.stage && (
                <span className="text-xs px-2 py-0.5 rounded-full"
                  style={{ background: '#F7F6FB', color: '#6B7280' }}>
                  {showName(r.stage, lookups.requestStages, lang)}
                </span>
              )}
            </div>
          ))}
        </div>

      </div>
    </div>
  )
}