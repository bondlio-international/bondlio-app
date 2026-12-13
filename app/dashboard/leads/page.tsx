'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Globe, Phone, UserPlus, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { askConfirm } from '@/components/Dialogs'
import { fmtDate } from '@/components/ui'

type Lead = {
  id: number
  created_at: string
  who: string
  arrangement: string | null
  condition: string | null
  frequency: string | null
  timing: string | null
  city: string
  name: string
  phone: string
  page: string | null
  status: 'new' | 'contacted' | 'converted' | 'spam'
  employer_id: number | null
  notes: string | null
}

// bondlio.com hızlı talep formundaki seçeneklerin karşılıkları
const LABELS: Record<string, { tr: string; en: string }> = {
  baby: { tr: 'Bebek (0–2 yaş)', en: 'Baby (0–2)' },
  child: { tr: 'Çocuk (3 yaş +)', en: 'Child (3+)' },
  elderly: { tr: 'Yaşlı / hasta yakını', en: 'Elderly / patient' },
  cleaning: { tr: 'Ev temizliği', en: 'House cleaning' },
  live_in: { tr: 'Yatılı', en: 'Live-in' },
  daytime: { tr: 'Gündüzlü', en: 'Daytime' },
  undecided: { tr: 'Karar vermedi', en: 'Undecided' },
  independent: { tr: 'Kendi işini görüyor', en: 'Independent' },
  partial: { tr: 'Kısmen destek', en: 'Partial support' },
  full: { tr: 'Tam bakım', en: 'Full care' },
  weekly: { tr: 'Haftada 1', en: 'Once a week' },
  few_days: { tr: 'Haftada birkaç gün', en: 'Few days a week' },
  daily: { tr: 'Her gün', en: 'Daily' },
  asap: { tr: 'Hemen', en: 'ASAP' },
  within_month: { tr: '1 ay içinde', en: 'Within a month' },
  one_three_months: { tr: '1–3 ay', en: '1–3 months' },
  researching: { tr: 'Araştırıyor', en: 'Researching' },
}

const STATUS: Record<Lead['status'], { tr: string; en: string; bg: string; fg: string }> = {
  new: { tr: 'Yeni', en: 'New', bg: '#fde7dc', fg: '#c2531f' },
  contacted: { tr: 'Arandı', en: 'Contacted', bg: '#E8F0FE', fg: '#1d4ed8' },
  converted: { tr: 'İşveren oldu', en: 'Converted', bg: '#caf3dd', fg: '#15803d' },
  spam: { tr: 'Spam', en: 'Spam', bg: '#eceaf0', fg: '#6b7280' },
}

const T = {
  tr: {
    title: 'Web Talepleri',
    subtitle: 'bondlio.com hızlı talep formundan gelenler',
    all: 'Tümü',
    empty: 'Henüz talep yok.',
    convert: 'İşverene dönüştür',
    openEmployer: 'İşvereni aç',
    convertConfirm: 'Bu talepten yeni bir işveren kaydı açılsın mı?',
    deleteConfirm: 'Bu talep silinsin mi?',
    source: 'Web sitesi',
    city: 'Şehir',
    status: 'Durum',
    error: 'İşlem yapılamadı.',
  },
  en: {
    title: 'Web Leads',
    subtitle: 'From the bondlio.com quick request form',
    all: 'All',
    empty: 'No leads yet.',
    convert: 'Convert to employer',
    openEmployer: 'Open employer',
    convertConfirm: 'Create a new employer record from this lead?',
    deleteConfirm: 'Delete this lead?',
    source: 'Website',
    city: 'City',
    status: 'Status',
    error: 'Action failed.',
  },
}

const waLink = (phone: string) => {
  let d = phone.replace(/\D/g, '')
  if (d.startsWith('0')) d = '90' + d.slice(1)
  else if (d.length === 10) d = '90' + d
  return `https://wa.me/${d}`
}

export default function LeadsPage() {
  const router = useRouter()
  const supabase = createClient()
  const { lang, isAdmin } = useLang()
  const t = T[lang === 'en' ? 'en' : 'tr']
  const label = (k: string | null) => (k ? LABELS[k]?.[lang === 'en' ? 'en' : 'tr'] ?? k : null)

  const [leads, setLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | Lead['status']>('all')
  const [busy, setBusy] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    createClient()
      .from('web_leads')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500)
      .then(({ data }) => {
        if (!alive) return
        if (data) setLeads(data as Lead[])
        setLoading(false)
      })
    return () => { alive = false }
  }, [])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: leads.length }
    for (const l of leads) c[l.status] = (c[l.status] ?? 0) + 1
    return c
  }, [leads])
  const shown = filter === 'all' ? leads : leads.filter(l => l.status === filter)

  const setStatus = async (lead: Lead, status: Lead['status']) => {
    const { error } = await supabase.from('web_leads').update({ status }).eq('id', lead.id)
    if (error) return alert(t.error)
    setLeads(ls => ls.map(l => (l.id === lead.id ? { ...l, status } : l)))
  }

  const summary = (l: Lead) =>
    [label(l.who), label(l.condition), label(l.arrangement), label(l.frequency), label(l.timing)].filter(Boolean).join(' · ')

  const convert = async (lead: Lead) => {
    if (!await askConfirm(t.convertConfirm)) return
    setBusy(lead.id)
    const note = `${T.tr.source} talebi (${fmtDate(lead.created_at)}): ${[
      LABELS[lead.who]?.tr, lead.condition && LABELS[lead.condition]?.tr, lead.arrangement && LABELS[lead.arrangement]?.tr,
      lead.frequency && LABELS[lead.frequency]?.tr, lead.timing && LABELS[lead.timing]?.tr,
    ].filter(Boolean).join(' · ')}`
    const { data, error } = await supabase
      .from('employers')
      .insert({
        full_name: lead.name,
        phone: lead.phone,
        whatsapp_phone: lead.phone,
        country: 'Türkiye',
        city: lead.city === 'Diğer' ? null : lead.city,
        source: T.tr.source,
        notes: note,
      })
      .select('id')
      .single()
    if (error || !data) {
      setBusy(null)
      return alert(t.error)
    }
    await supabase.from('web_leads').update({ status: 'converted', employer_id: data.id }).eq('id', lead.id)
    setBusy(null)
    router.push(`/dashboard/employers/${data.id}`)
  }

  const remove = async (lead: Lead) => {
    if (!await askConfirm(t.deleteConfirm)) return
    const { error } = await supabase.from('web_leads').delete().eq('id', lead.id)
    if (error) return alert(t.error)
    setLeads(ls => ls.filter(l => l.id !== lead.id))
  }

  return (
    <div className="p-4 md:p-6 max-w-5xl">
      <div className="flex items-center gap-3 mb-1">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ background: '#fde7dc' }}>
          <Globe className="h-5 w-5" style={{ color: '#E8673A' }} />
        </span>
        <h1 className="text-xl font-semibold text-gray-800">{t.title}</h1>
      </div>
      <p className="text-sm text-gray-500 mb-5">{t.subtitle}</p>

      <div className="flex flex-wrap gap-2 mb-4">
        {(['all', 'new', 'contacted', 'converted', 'spam'] as const).map(k => (
          <button
            key={k}
            onClick={() => setFilter(k)}
            className={`rounded-full px-3 py-1.5 text-sm border transition-colors ${filter === k ? 'border-[#E8673A] bg-[#fde7dc] text-[#c2531f] font-medium' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}
          >
            {k === 'all' ? t.all : STATUS[k][lang === 'en' ? 'en' : 'tr']} <span className="opacity-60">{counts[k] ?? 0}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-sm text-gray-400 py-10 text-center">…</div>
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 bg-white py-12 text-center text-sm text-gray-400">{t.empty}</div>
      ) : (
        <div className="grid gap-3">
          {shown.map(l => {
            const st = STATUS[l.status]
            return (
              <div key={l.id} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-gray-800">{l.name}</span>
                      <span className="rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: st.bg, color: st.fg }}>
                        {st[lang === 'en' ? 'en' : 'tr']}
                      </span>
                      <span className="text-xs text-gray-400">{fmtDate(l.created_at)} {new Date(l.created_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <div className="mt-1 text-sm text-gray-700">{summary(l)}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-500">
                      <span>{t.city}: {l.city}</span>
                      <a href={`tel:${l.phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-1 text-blue-600 hover:underline">
                        <Phone className="h-3.5 w-3.5" /> {l.phone}
                      </a>
                      <a href={waLink(l.phone)} target="_blank" rel="noreferrer" className="text-green-600 hover:underline">WhatsApp</a>
                      {l.page && <span className="text-xs text-gray-400">{l.page}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={l.status}
                      onChange={e => setStatus(l, e.target.value as Lead['status'])}
                      aria-label={t.status}
                      className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm text-gray-700"
                    >
                      {(Object.keys(STATUS) as Lead['status'][]).map(k => (
                        <option key={k} value={k}>{STATUS[k][lang === 'en' ? 'en' : 'tr']}</option>
                      ))}
                    </select>
                    {l.employer_id ? (
                      <button onClick={() => router.push(`/dashboard/employers/${l.employer_id}`)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
                        {t.openEmployer}
                      </button>
                    ) : (
                      <button
                        onClick={() => convert(l)}
                        disabled={busy === l.id}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
                        style={{ background: '#E8673A' }}
                      >
                        <UserPlus className="h-4 w-4" /> {t.convert}
                      </button>
                    )}
                    {isAdmin && (
                      <button onClick={() => remove(l)} aria-label="Sil" className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
