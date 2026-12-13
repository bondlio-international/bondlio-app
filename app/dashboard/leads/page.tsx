'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  useReactTable, getCoreRowModel, getFilteredRowModel, getSortedRowModel, getPaginationRowModel,
  flexRender, type ColumnDef, type SortingState, type ColumnFiltersState,
} from '@tanstack/react-table'
import {
  Search, ChevronUp, ChevronDown, ChevronsUpDown, ChevronLeft, ChevronRight,
  Trash2, UserPlus, ExternalLink, DoorClosed, Cigarette, Wine, Ban, Phone,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { C, TINT, tx, IdCell, NotesTip, Lamp, Pill, Tip } from '@/components/ui'
import { askConfirm, notify } from '@/components/Dialogs'
import { MobileCards } from '@/components/MobileCards'
import { WhatsAppIcon } from '@/components/WhatsAppIcon'

type Status = 'new' | 'contacted' | 'converted' | 'spam'

type Lead = {
  id: number
  created_at: string
  who: 'baby' | 'child' | 'elderly' | 'cleaning'
  arrangement: string | null
  condition: string | null
  frequency: string | null
  timing: string | null
  city: string
  district: string | null
  name: string
  phone: string
  message: string | null
  main_tasks: string[] | null
  extra_services: string[] | null
  private_room: boolean | null
  no_smoking: boolean | null
  no_alcohol: boolean | null
  no_tattoo: boolean | null
  red_lines_other: string | null
  nationality_pref: string[] | null
  language_pref: string[] | null
  home_type: string | null
  home_rooms: string | null
  page: string | null
  status: Status
  employer_id: number | null
}

type Txt = { tr: string; en: string }

// bondlio.com hızlı talep formundaki seçeneklerin karşılıkları
const WHO: Record<Lead['who'], Txt & { color: string }> = {
  baby: { tr: 'Bebek (0–2 yaş)', en: 'Baby (0–2)', color: '#DB2777' },
  child: { tr: 'Çocuk (3 yaş +)', en: 'Child (3+)', color: '#E8673A' },
  elderly: { tr: 'Yaşlı yakını', en: 'Elderly relative', color: '#7C3AED' },
  cleaning: { tr: 'Ev/Ofis temizliği', en: 'Home/office cleaning', color: '#0891B2' },
}

const OPTION: Record<string, Txt> = {
  live_in: { tr: 'Yatılı', en: 'Live-in' },
  daytime: { tr: 'Gündüzlü', en: 'Live-out' },
  undecided: { tr: 'Düzen belirsiz', en: 'Undecided' },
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

// Asıl görevler → programdaki hizmet (lookups.services) + ek sorumluluk
const TASK: Record<string, Txt & { service: string; also?: string }> = {
  newborn: { tr: 'Yeni Doğan Bakımı', en: 'Newborn Care', service: 'Yeni Doğan Bakımı' },
  care: { tr: 'Çocuk Bakımı', en: 'Childcare', service: 'Çocuk Bakımı' },
  care_house: { tr: 'Çocuk Bakımı + Ev Yardımcısı', en: 'Nanny & Housekeeper', service: 'Çocuk Bakımı + Ev Yardımcısı' },
  care_english: { tr: 'Çocuk Bakımı + İngilizce Öğretimi', en: 'Childcare + Teaching English', service: 'Çocuk Bakımı', also: 'İngilizce Öğretimi' },
  house_only: { tr: 'Ev Yardımcısı', en: 'Housekeeper', service: 'Ev Yardımcısı' },
  elderly_care: { tr: 'Yaşlı Bakımı', en: 'Elderly Care', service: 'Yaşlı Bakımı' },
  patient_care: { tr: 'Hasta Bakımı', en: 'Patient Care', service: 'Hasta Bakımı' },
  elderly_care_house: { tr: 'Yaşlı Bakımı + Ev Yardımcısı', en: 'Elderly Care + Housekeeper', service: 'Yaşlı Bakımı', also: 'Ev Yardımcısı' },
}

const STATUS: Record<Status, Txt & { color: string }> = {
  new: { tr: 'Yeni', en: 'New', color: '#E8673A' },
  contacted: { tr: 'Arandı', en: 'Contacted', color: '#2563EB' },
  converted: { tr: 'İşveren oldu', en: 'Converted', color: '#16A34A' },
  spam: { tr: 'Spam', en: 'Spam', color: '#9CA3AF' },
}

const PROGRAM_HOME_TYPES = ['3+1', '4+1', '5+1']
const ANY = 'Fark etmez'

const waLink = (phone: string) => {
  let d = phone.replace(/\D/g, '')
  if (d.startsWith('0')) d = '90' + d.slice(1)
  else if (d.length === 10) d = '90' + d
  return `https://wa.me/${d}`
}

const redLines = (l: Lead) =>
  [l.no_smoking && 'Sigara içmesin', l.no_alcohol && 'Alkol kullanmasın', l.no_tattoo && 'Dövmesi olmasın', l.red_lines_other]
    .filter(Boolean) as string[]

/** Talebin işveren notuna yazılacak Türkçe özeti */
function leadSummary(l: Lead) {
  const o = (k: string | null) => (k ? OPTION[k]?.tr : null)
  return [
    `Web sitesi hızlı talep (#${l.id}, ${new Date(l.created_at).toLocaleDateString('tr-TR')})`,
    `Kim için: ${WHO[l.who].tr}`,
    [o(l.condition), o(l.arrangement), o(l.frequency), o(l.timing)].filter(Boolean).join(' · '),
    l.main_tasks?.length ? `Asıl görev: ${l.main_tasks.map(t => TASK[t]?.tr ?? t).join(', ')}` : null,
    l.extra_services?.length ? `Ek işler: ${l.extra_services.join(', ')}` : null,
    l.home_type ? `Konut: ${[l.home_type, l.home_rooms].filter(Boolean).join(' ')}` : null,
    redLines(l).length ? `Kırmızı çizgiler: ${redLines(l).join(', ')}` : null,
    l.message ? `Müşteri notu: ${l.message}` : null,
  ].filter(Boolean).join('\n')
}

export default function LeadsPage() {
  const router = useRouter()
  const { lang, isAdmin } = useLang()
  const t = (x: Txt) => (lang === 'en' ? x.en : x.tr)

  const [rows, setRows] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<number | null>(null)
  const [sorting, setSorting] = useState<SortingState>([])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [globalFilter, setGlobalFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [whoFilter, setWhoFilter] = useState('')

  useEffect(() => {
    let alive = true
    createClient()
      .from('web_leads')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000)
      .then(({ data }) => {
        if (!alive) return
        if (data) setRows(data as Lead[])
        setLoading(false)
      })
    return () => { alive = false }
  }, [])

  const setStatus = async (lead: Lead, status: Status) => {
    const { error } = await createClient().from('web_leads').update({ status }).eq('id', lead.id)
    if (error) return notify(error.message)
    setRows(rs => rs.map(r => (r.id === lead.id ? { ...r, status } : r)))
  }

  const remove = async (lead: Lead) => {
    if (!await askConfirm(tx(lang, 'Bu talep silinsin mi?', 'Delete this lead?'))) return
    const { error } = await createClient().from('web_leads').delete().eq('id', lead.id)
    if (error) return notify(error.message)
    setRows(rs => rs.filter(r => r.id !== lead.id))
  }

  /** İşveren kaydı + iş kartı (talep) açar, sonra işveren kartına gider. */
  const convert = async (lead: Lead) => {
    if (!await askConfirm(tx(lang,
      'Bu talepten yeni bir işveren ve iş kartı açılsın mı?',
      'Create a new employer and job card from this lead?'))) return
    setBusy(lead.id)
    const supabase = createClient()
    const summary = leadSummary(lead)
    const city = lead.city === 'Diğer' ? null : lead.city

    const { data: emp, error } = await supabase.from('employers').insert({
      full_name: lead.name,
      phone: lead.phone,
      whatsapp_phone: lead.phone,
      country: 'Türkiye',
      city,
      district: lead.district,
      source: 'Websitesi Formu',
      private_room: lead.private_room ?? false,
      notes: summary,
    }).select('id').single()
    if (error || !emp) {
      setBusy(null)
      return notify(error?.message ?? tx(lang, 'İşveren açılamadı.', 'Could not create employer.'))
    }

    const tasks = (lead.main_tasks ?? []).map(k => TASK[k]).filter(Boolean)
    const service = lead.who === 'cleaning' ? 'Temizlik' : tasks[0]?.service ?? null
    const responsibilities = [...new Set([
      ...tasks.flatMap(x => [x.service, x.also]),
      ...(lead.extra_services ?? []),
    ].filter((s): s is string => !!s && s !== service))]
    const workType = lead.arrangement === 'live_in' ? 'Yatılı' : lead.arrangement === 'daytime' ? 'Gündüzlü' : null
    const homeType = lead.home_type === 'Apartman' && lead.home_rooms && PROGRAM_HOME_TYPES.includes(lead.home_rooms) ? lead.home_rooms : null

    const { error: reqError } = await supabase.from('requests').insert({
      employer_id: emp.id,
      stage: 'Yeni Talep',
      service,
      work_type: workType,
      city,
      home_type: homeType,
      private_room: lead.private_room ?? false,
      language_pref: lead.language_pref ?? [],
      desired_nationality: (lead.nationality_pref ?? []).filter(n => n !== ANY),
      responsibilities,
      smoking_ok: false,
      drinking_ok: false,
      notes: summary,
      is_active: true,
    })
    await supabase.from('web_leads').update({ status: 'converted', employer_id: emp.id }).eq('id', lead.id)
    setBusy(null)
    if (reqError) notify(tx(lang, 'İşveren açıldı ama iş kartı açılamadı: ', 'Employer created, job card failed: ') + reqError.message)
    router.push(`/dashboard/employers/${emp.id}`)
  }

  const columns = useMemo<ColumnDef<Lead>[]>(() => [
    {
      accessorKey: 'id',
      header: 'ID',
      cell: ({ row }) => <IdCell id={row.original.id} createdAt={row.original.created_at} />,
    },
    {
      accessorKey: 'name',
      header: tx(lang, 'Ad Soyad', 'Full name'),
      cell: ({ row }) => {
        const r = row.original
        return (
          <div className="min-w-[160px]">
            <p className="text-sm font-semibold" style={{ color: C.text }}>{r.name}</p>
            <div className="flex items-center gap-2 mt-0.5" onClick={e => e.stopPropagation()}>
              <a href={`tel:${r.phone.replace(/\s/g, '')}`} className="text-xs flex items-center gap-1 hover:underline" style={{ color: C.muted }}>
                <Phone size={11} color="#2563EB" /> {r.phone}
              </a>
              <a href={waLink(r.phone)} target="_blank" rel="noreferrer" title="WhatsApp" className="inline-flex">
                <WhatsAppIcon size={13} />
              </a>
            </div>
          </div>
        )
      },
    },
    {
      id: 'who',
      accessorFn: r => r.who,
      header: tx(lang, 'Kim için', 'For'),
      filterFn: 'equals',
      cell: ({ row }) => {
        const r = row.original
        return (
          <div className="flex flex-col items-start gap-1 min-w-[150px]">
            <Pill color={WHO[r.who].color}>{t(WHO[r.who])}</Pill>
            {(r.main_tasks ?? []).map(k => (
              <span key={k} className="text-xs" style={{ color: C.text }}>{TASK[k] ? t(TASK[k]) : k}</span>
            ))}
            {r.home_type && (
              <span className="text-xs" style={{ color: C.text }}>{[r.home_type, r.home_rooms].filter(Boolean).join(' · ')}</span>
            )}
          </div>
        )
      },
    },
    {
      id: 'details',
      header: tx(lang, 'Düzen', 'Arrangement'),
      cell: ({ row }) => {
        const r = row.original
        const main = [r.condition, r.arrangement, r.frequency].filter(Boolean).map(k => t(OPTION[k!] ?? { tr: k!, en: k! }))
        return (
          <div className="min-w-[120px]">
            <p className="text-sm" style={{ color: C.text }}>{main.join(' · ') || '—'}</p>
            {r.timing && <p className="text-xs" style={{ color: r.timing === 'asap' ? C.brand : C.muted }}>{t(OPTION[r.timing])}</p>}
            {r.extra_services?.length ? <p className="text-xs" style={{ color: C.muted }}>+ {r.extra_services.join(', ')}</p> : null}
          </div>
        )
      },
    },
    {
      id: 'prefs',
      header: tx(lang, 'Tercihler', 'Preferences'),
      cell: ({ row }) => {
        const r = row.original
        const nat = r.nationality_pref ?? []
        const lines = redLines(r)
        return (
          <div className="min-w-[150px]">
            {nat.length > 0 && <p className="text-xs" style={{ color: C.text }}>{nat.join(', ')}</p>}
            {r.language_pref?.length ? <p className="text-xs" style={{ color: '#2563EB' }}>{r.language_pref.join(', ')}</p> : null}
            {(r.who !== 'cleaning' || lines.length > 0) && (
              <div className="flex items-center gap-2 mt-1">
                {r.who !== 'cleaning' && (
                  <Lamp icon={DoorClosed} on={!!r.private_room} color="#0EA5E9"
                    label={r.private_room ? tx(lang, 'Özel oda var', 'Private room') : tx(lang, 'Özel oda yok', 'No private room')} />
                )}
                {r.no_smoking && <Lamp icon={Cigarette} on color={C.red} label={tx(lang, 'Sigara içmesin', 'No smoking')} />}
                {r.no_alcohol && <Lamp icon={Wine} on color={C.red} label={tx(lang, 'Alkol kullanmasın', 'No alcohol')} />}
                {(r.no_tattoo || r.red_lines_other) && (
                  <Tip label={[r.no_tattoo && tx(lang, 'Dövmesi olmasın', 'No tattoos'), r.red_lines_other].filter(Boolean).join(' · ')}>
                    <Ban size={14} color={C.red} />
                  </Tip>
                )}
              </div>
            )}
          </div>
        )
      },
    },
    {
      id: 'location',
      accessorFn: r => r.city,
      header: tx(lang, 'Konum', 'Location'),
      cell: ({ row }) => (
        <p className="text-sm whitespace-nowrap" style={{ color: C.text }}>
          {row.original.city}{row.original.district ? <span style={{ color: C.muted }}> / {row.original.district}</span> : null}
        </p>
      ),
    },
    {
      id: 'status',
      accessorFn: r => r.status,
      header: tx(lang, 'Durum', 'Status'),
      filterFn: 'equals',
      cell: ({ row }) => {
        const r = row.original
        const s = STATUS[r.status]
        return (
          <select value={r.status} onClick={e => e.stopPropagation()} onChange={e => setStatus(r, e.target.value as Status)}
            className="px-2 py-1 rounded-full text-[11px] font-semibold outline-none cursor-pointer"
            style={{ background: `${s.color}1f`, color: s.color, border: 'none' }}>
            {(Object.keys(STATUS) as Status[]).map(k => <option key={k} value={k}>{t(STATUS[k])}</option>)}
          </select>
        )
      },
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => {
        const r = row.original
        return (
          <div className="flex gap-1 justify-end items-center" onClick={e => e.stopPropagation()}>
            <NotesTip notes={r.message} />
            {r.employer_id ? (
              <button onClick={() => router.push(`/dashboard/employers/${r.employer_id}`)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-gray-100 whitespace-nowrap"
                style={{ color: C.text, border: `1px solid ${C.border}` }}>
                <ExternalLink size={13} /> {tx(lang, 'İşveren', 'Employer')}
              </button>
            ) : (
              <button onClick={() => convert(r)} disabled={busy === r.id}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                style={{ background: C.brand }}>
                <UserPlus size={13} /> {tx(lang, 'İşverene dönüştür', 'Convert')}
              </button>
            )}
            {isAdmin && (
              <button onClick={() => remove(r)} className="p-1.5 rounded-lg hover:bg-red-50 transition-colors" title={tx(lang, 'Sil', 'Delete')}>
                <Trash2 size={15} color={C.red} />
              </button>
            )}
          </div>
        )
      },
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [lang, isAdmin, busy])

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting, columnFilters, globalFilter },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: (row, _id, value: string) => {
      const r = row.original
      const q = value.toLocaleLowerCase('tr')
      return [r.name, r.phone, r.city, r.district, r.message].some(v => v?.toLocaleLowerCase('tr').includes(q))
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  })

  const newCount = rows.filter(r => r.status === 'new').length
  const inputStyle = { background: C.bg, border: `1px solid ${C.border}`, color: C.text }
  const rowBg = (r: Lead, hovered = false) =>
    r.status === 'new' ? (hovered ? '#fff1ea' : '#fffaf7') : r.status === 'spam' ? '#fafafa' : hovered ? '#fffaf8' : undefined

  return (
    <div>
      <div className="bg-white rounded-2xl px-4 py-3 mb-3 flex flex-wrap items-center gap-3" style={{ border: `1px solid ${C.border}` }}>
        <h2 className="text-lg font-bold whitespace-nowrap" style={{ color: C.text }}>
          {tx(lang, 'Web Talepleri', 'Web Leads')} <span className="text-sm font-semibold" style={{ color: C.muted }}>({rows.length})</span>
        </h2>
        {newCount > 0 && <Pill color={C.brand} solid>{newCount} {tx(lang, 'yeni', 'new')}</Pill>}
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={globalFilter} onChange={e => setGlobalFilter(e.target.value)}
            placeholder={tx(lang, 'Ad, telefon, şehir ara…', 'Search name, phone, city…')}
            className="w-full pl-9 pr-3 py-2 rounded-lg text-sm outline-none" style={inputStyle} />
        </div>
        <select value={whoFilter} className="px-3 py-2 rounded-lg text-sm outline-none" style={inputStyle}
          onChange={e => { setWhoFilter(e.target.value); table.getColumn('who')?.setFilterValue(e.target.value || undefined) }}>
          <option value="">{tx(lang, 'Tüm hizmetler', 'All services')}</option>
          {(Object.keys(WHO) as Lead['who'][]).map(k => <option key={k} value={k}>{t(WHO[k])}</option>)}
        </select>
        <select value={statusFilter} className="px-3 py-2 rounded-lg text-sm outline-none" style={inputStyle}
          onChange={e => { setStatusFilter(e.target.value); table.getColumn('status')?.setFilterValue(e.target.value || undefined) }}>
          <option value="">{tx(lang, 'Tüm durumlar', 'All statuses')}</option>
          {(Object.keys(STATUS) as Status[]).map(k => <option key={k} value={k}>{t(STATUS[k])}</option>)}
        </select>
        {(globalFilter || columnFilters.length > 0) && (
          <button onClick={() => { setGlobalFilter(''); setColumnFilters([]); setStatusFilter(''); setWhoFilter('') }}
            className="px-3 py-2 rounded-lg text-sm" style={{ color: C.brand }}>
            {tx(lang, 'Temizle', 'Clear')}
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-12 text-center text-gray-400">{tx(lang, 'Yükleniyor…', 'Loading…')}</div>
          ) : (
            <>
              <table className="w-full hidden md:table">
                <thead>
                  {table.getHeaderGroups().map(hg => (
                    <tr key={hg.id} style={{ background: TINT.leads, borderBottom: `1px solid ${C.border}` }}>
                      {hg.headers.map(header => (
                        <th key={header.id} className="text-left px-4 py-3">
                          {header.isPlaceholder ? null : (
                            <div
                              className={`flex items-center gap-1 text-xs font-semibold tracking-wide select-none ${header.column.getCanSort() ? 'cursor-pointer' : ''}`}
                              style={{ color: 'hsl(12, 54%, 44%)' }}
                              onClick={header.column.getToggleSortingHandler()}>
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {header.column.getCanSort() && (
                                header.column.getIsSorted() === 'asc' ? <ChevronUp size={12} /> :
                                  header.column.getIsSorted() === 'desc' ? <ChevronDown size={12} /> :
                                    <ChevronsUpDown size={12} />
                              )}
                            </div>
                          )}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getRowModel().rows.length === 0 ? (
                    <tr><td colSpan={columns.length} className="p-12 text-center text-gray-400">{tx(lang, 'Henüz talep yok.', 'No leads yet.')}</td></tr>
                  ) : (
                    table.getRowModel().rows.map(row => (
                      <tr key={row.id}
                        style={{ borderBottom: '1px solid #f3f0eb', background: rowBg(row.original) }}
                        onMouseEnter={e => e.currentTarget.style.background = rowBg(row.original, true) ?? ''}
                        onMouseLeave={e => e.currentTarget.style.background = rowBg(row.original) ?? ''}>
                        {row.getVisibleCells().map(cell => (
                          <td key={cell.id} className="px-4 py-3 align-top">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              {/* Telefonda kart görünümü */}
              <MobileCards table={table} mainId="name" rowBackground={row => rowBg(row.original)} empty={tx(lang, 'Henüz talep yok.', 'No leads yet.')} />

              <div className="flex items-center justify-between px-4 py-3" style={{ borderTop: `1px solid ${C.border}` }}>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">{tx(lang, 'Sayfa başına', 'Per page')}:</span>
                  <select value={table.getState().pagination.pageSize} onChange={e => table.setPageSize(Number(e.target.value))}
                    className="px-2 py-1 rounded text-xs outline-none" style={inputStyle}>
                    {[10, 25, 50].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <span className="text-xs text-gray-500">{table.getFilteredRowModel().rows.length} {tx(lang, 'sonuç', 'results')}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">{table.getState().pagination.pageIndex + 1} / {Math.max(1, table.getPageCount())}</span>
                  <button onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}
                    className="p-1 rounded disabled:opacity-30" style={{ color: C.text }}><ChevronLeft size={16} /></button>
                  <button onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}
                    className="p-1 rounded disabled:opacity-30" style={{ color: C.text }}><ChevronRight size={16} /></button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
