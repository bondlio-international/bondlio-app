'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  useReactTable, getCoreRowModel, getFilteredRowModel, getSortedRowModel, getPaginationRowModel,
  flexRender, type ColumnDef, type SortingState, type ColumnFiltersState,
} from '@tanstack/react-table'
import {
  Search, ChevronUp, ChevronDown, ChevronsUpDown, ChevronLeft, ChevronRight,
  Trash2, Pencil, UserPlus, ExternalLink, Cigarette, Wine, Ban, Phone, Mail, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { C, TINT, tx, IdCell, DateTimeCell, Lamp, Pill, Tip } from '@/components/ui'
import { askConfirm, notify } from '@/components/Dialogs'
import { MobileCards } from '@/components/MobileCards'
import { WhatsAppIcon } from '@/components/WhatsAppIcon'
import { WebRecordEdit, type EditField } from '@/components/WebRecordEdit'
import { type Txt, STATUS, waLink } from '@/lib/web-leads'
import {
  type Application, type AppStatus, LEGAL, WORK, EXPERIENCE, AVAILABILITY, AGE_GROUPS, appLocation, appRows, ageOf,
  APP_CITIES, SALARY_CURRENCIES,
} from '@/lib/web-applications'

/** Aday notuna yazılacak Türkçe özet */
function appSummary(a: Application) {
  return [
    `Web sitesi iş başvurusu (#${a.id}, ${new Date(a.created_at).toLocaleDateString('tr-TR')})`,
    ...appRows(a).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
  ].join('\n')
}

export default function ApplicationsPage() {
  const router = useRouter()
  const { lang, isAdmin } = useLang()
  const t = (x: Txt) => (lang === 'en' ? x.en : x.tr)

  const [rows, setRows] = useState<Application[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<number | null>(null)
  const [sorting, setSorting] = useState<SortingState>([])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [globalFilter, setGlobalFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [natFilter, setNatFilter] = useState('')
  const [editing, setEditing] = useState<Application | null>(null)

  const opts = (o: Record<string, Txt>): [string, string][] => Object.entries(o).map(([k, v]) => [k, t(v)])
  const editFields: EditField[] = [
    { key: 'full_name', label: tx(lang, 'Ad Soyad', 'Full name'), required: true, max: 80 },
    { key: 'phone', label: tx(lang, 'Telefon', 'Phone'), required: true, max: 24 },
    { key: 'email', label: 'E-posta', max: 120 },
    { key: 'nationality', label: tx(lang, 'Uyruk', 'Nationality'), required: true, max: 40 },
    { key: 'current_city', label: tx(lang, 'Şehir (Türkiye)', 'City (Turkey)'), type: 'select', options: APP_CITIES.map(c => [c, c]) },
    { key: 'current_district', label: tx(lang, 'Semt', 'District'), max: 60 },
    { key: 'current_country', label: tx(lang, 'Ülke (yurt dışı)', 'Country (abroad)'), max: 40 },
    { key: 'birth_date', label: tx(lang, 'Doğum tarihi', 'Birth date'), type: 'date' },
    { key: 'religion', label: tx(lang, 'Din', 'Religion'), max: 40 },
    { key: 'legal_status', label: tx(lang, 'Yasal durum', 'Legal status'), type: 'select', options: opts(LEGAL) },
    { key: 'work_type', label: tx(lang, 'Çalışma şekli', 'Work type'), type: 'select', options: opts(WORK) },
    { key: 'experience', label: tx(lang, 'Deneyim', 'Experience'), type: 'select', options: opts(EXPERIENCE) },
    { key: 'availability', label: tx(lang, 'Ne zaman', 'Available'), type: 'select', options: opts(AVAILABILITY) },
    { key: 'expected_salary', label: tx(lang, 'Maaş beklentisi', 'Expected salary'), type: 'number' },
    { key: 'salary_currency', label: tx(lang, 'Para birimi', 'Currency'), type: 'select', options: SALARY_CURRENCIES.map(c => [c, c]) },
    { key: 'num_children', label: tx(lang, 'Çocuk sayısı', 'Children'), type: 'number' },
    { key: 'children_ages', label: tx(lang, 'Çocuk yaşları', 'Children ages'), max: 80 },
    { key: 'reference_name', label: tx(lang, 'Referans adı', 'Reference name'), max: 80 },
    { key: 'reference_contact', label: tx(lang, 'Referans iletişim', 'Reference contact'), max: 80 },
    { key: 'message', label: tx(lang, 'Mesaj', 'Message'), type: 'textarea', max: 600 },
    { key: 'notes', label: tx(lang, 'Ekip notu', 'Team note'), type: 'textarea' },
  ]

  useEffect(() => {
    let alive = true
    createClient()
      .from('web_applications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000)
      .then(({ data }) => {
        if (!alive) return
        if (data) setRows(data as Application[])
        setLoading(false)
      })
    return () => { alive = false }
  }, [])

  const setStatus = async (a: Application, status: AppStatus) => {
    const { error } = await createClient().from('web_applications').update({ status }).eq('id', a.id)
    if (error) return notify(error.message)
    setRows(rs => rs.map(r => (r.id === a.id ? { ...r, status } : r)))
  }

  const remove = async (a: Application) => {
    if (!await askConfirm(tx(lang, 'Bu başvuru silinsin mi?', 'Delete this application?'))) return
    const { data, error } = await createClient().from('web_applications').delete().eq('id', a.id).select('id')
    if (error) return notify(error.message)
    if (!data?.length) return notify(tx(lang, 'Silinemedi: bu işlem için yönetici yetkisi gerekiyor.', 'Not deleted: admin rights are needed.'))
    setRows(rs => rs.filter(r => r.id !== a.id))
  }

  /** Aday kaydı açar (Havuzda, kaynak Websitesi Formu), sonra aday kartına gider. */
  const convert = async (a: Application) => {
    if (!await askConfirm(tx(lang,
      'Bu başvurudan yeni bir aday kaydı açılsın mı?',
      'Create a new applicant from this application?'))) return
    setBusy(a.id)
    const supabase = createClient()
    const { data: cand, error } = await supabase.from('candidates').insert({
      full_name: a.full_name,
      phone: a.phone,
      whatsapp_phone: a.phone,
      email: a.email,
      nationality: a.nationality,
      current_country: a.in_turkey ? 'Türkiye' : a.current_country,
      current_city: a.in_turkey && a.current_city !== 'Diğer' ? a.current_city : null,
      legal_status: a.legal_status ? LEGAL[a.legal_status]?.program ?? null : null,
      work_type: a.work_type ? WORK[a.work_type]?.program ?? null : null,
      skills: a.skills,
      languages: a.languages,
      smokes: a.smokes,
      drinks: a.drinks,
      tattoo: a.tattoo,
      current_district: a.in_turkey ? a.current_district : null,
      turkey_arrival_date: a.in_turkey && a.turkey_arrival ? `${a.turkey_arrival}-01` : null,
      birth_date: a.birth_date,
      religion: a.religion,
      expected_salary: a.expected_salary,
      salary_currency: a.expected_salary ? a.salary_currency : null,
      num_children: a.num_children,
      children_ages: a.num_children ? a.children_ages : null,
      ok_to_relocate: a.ok_to_relocate,
      pet_ok: a.pet_ok,
      reference_name: a.has_reference ? a.reference_name : null,
      reference_contact: a.has_reference ? a.reference_contact : null,
      availability: 'Havuzda',
      source: 'Websitesi Formu',
      apply_date: a.created_at.slice(0, 10),
      notes: appSummary(a),
    }).select('id').single()
    if (error || !cand) {
      setBusy(null)
      return notify(error?.message ?? tx(lang, 'Aday açılamadı.', 'Could not create applicant.'))
    }
    await supabase.from('web_applications').update({ status: 'converted', candidate_id: cand.id }).eq('id', a.id)
    // Yeni aday → Drive klasörü oluştur (aday formundaki gibi); açılamazsa aday yine de kalır
    const drive = await supabase.functions.invoke('create-drive-folder', { body: { candidate_id: cand.id, full_name: a.full_name } })
    if (drive.error) notify(tx(lang, 'Aday açıldı ama Drive klasörü oluşturulamadı.', 'Applicant created, but the Drive folder could not be created.'))
    setBusy(null)
    router.push(`/dashboard/candidates/${cand.id}`)
  }

  const columns = useMemo<ColumnDef<Application>[]>(() => [
    {
      accessorKey: 'id',
      header: 'ID',
      cell: ({ row }) => <IdCell id={row.original.id} />,
    },
    {
      accessorKey: 'created_at',
      header: tx(lang, 'Tarih', 'Date'),
      cell: ({ row }) => <DateTimeCell at={row.original.created_at} />,
    },
    {
      accessorKey: 'full_name',
      header: tx(lang, 'Ad Soyad', 'Full name'),
      cell: ({ row }) => {
        const r = row.original
        return (
          <div className="min-w-[170px]">
            <p className="text-sm font-semibold" style={{ color: C.text }}>{r.full_name}</p>
            <div className="flex items-center gap-2 mt-0.5" onClick={e => e.stopPropagation()}>
              <a href={`tel:${r.phone.replace(/\s/g, '')}`} className="text-xs flex items-center gap-1 hover:underline" style={{ color: C.muted }}>
                <Phone size={11} color="#2563EB" /> {r.phone}
              </a>
              <a href={waLink(r.phone)} target="_blank" rel="noreferrer" title="WhatsApp" className="inline-flex">
                <WhatsAppIcon size={13} />
              </a>
              {r.email && (
                <a href={`mailto:${r.email}`} title={r.email} className="inline-flex"><Mail size={13} color={C.brand} /></a>
              )}
            </div>
          </div>
        )
      },
    },
    {
      id: 'nationality',
      accessorFn: r => r.nationality,
      header: tx(lang, 'Uyruk / Konum', 'Nationality / Location'),
      filterFn: 'equals',
      cell: ({ row }) => {
        const r = row.original
        return (
          <div className="min-w-[140px]">
            <p className="text-sm font-medium" style={{ color: C.text }}>
              {r.nationality}
              {r.birth_date && <span className="font-normal" style={{ color: C.muted }}> · {ageOf(r.birth_date)} {tx(lang, 'yaş', 'yo')}</span>}
            </p>
            <p className="text-xs" style={{ color: C.muted }}>{appLocation(r)}</p>
            {r.legal_status && (
              <p className="text-xs" style={{ color: r.legal_status === 'none' ? C.red : r.legal_status === 'in_progress' ? '#B45309' : '#16A34A' }}>
                {t(LEGAL[r.legal_status])}
              </p>
            )}
          </div>
        )
      },
    },
    {
      id: 'skills',
      header: tx(lang, 'İşler', 'Skills'),
      cell: ({ row }) => {
        const r = row.original
        return (
          <div className="min-w-[170px]">
            {r.work_type && <Pill color="#0F766E">{t(WORK[r.work_type])}</Pill>}
            {r.skills.length > 0 && <p className="text-xs mt-1" style={{ color: C.text }}>{r.skills.join(', ')}</p>}
            {r.languages.length > 0 && <p className="text-xs" style={{ color: '#2563EB' }}>{r.languages.join(', ')}</p>}
            {r.expected_salary ? (
              <p className="text-xs font-semibold mt-0.5" style={{ color: '#16A34A' }}>
                {Number(r.expected_salary).toLocaleString('tr-TR')} {r.salary_currency}
              </p>
            ) : null}
          </div>
        )
      },
    },
    {
      id: 'experience',
      header: tx(lang, 'Deneyim', 'Experience'),
      cell: ({ row }) => {
        const r = row.original
        return (
          <div className="min-w-[160px]">
            <p className="text-sm" style={{ color: C.text }}>
              {r.experience ? t(EXPERIENCE[r.experience]) : '—'}
              {r.employer_count && <span style={{ color: C.muted }}> · {r.employer_count} {tx(lang, 'işveren', 'employers')}</span>}
            </p>
            {r.work_countries?.length > 0 && <p className="text-xs" style={{ color: C.text }}>{r.work_countries.join(', ')}</p>}
            {r.age_groups?.length > 0 && <p className="text-xs" style={{ color: '#7C3AED' }}>{r.age_groups.map(g => AGE_GROUPS[g] ? t(AGE_GROUPS[g]) : g).join(', ')}</p>}
            {r.has_reference != null && (
              <p className="text-xs" style={{ color: r.has_reference ? '#16A34A' : C.muted }}
                title={[r.reference_name, r.reference_contact].filter(Boolean).join(' · ') || undefined}>
                {r.has_reference ? tx(lang, 'Referansı var', 'Has reference') : tx(lang, 'Referans yok', 'No reference')}
                {r.has_reference && r.reference_name ? `: ${r.reference_name}` : ''}
              </p>
            )}
            {r.availability && <p className="text-xs" style={{ color: r.availability === 'now' ? C.brand : C.muted }}>{t(AVAILABILITY[r.availability])}</p>}
            {(r.smokes || r.drinks || r.tattoo) && (
              <div className="flex items-center gap-2 mt-1">
                {r.smokes && <Lamp icon={Cigarette} on color={C.red} label={tx(lang, 'Sigara içiyor', 'Smokes')} />}
                {r.drinks && <Lamp icon={Wine} on color={C.red} label={tx(lang, 'Alkol kullanıyor', 'Drinks')} />}
                {r.tattoo && <Tip label={tx(lang, 'Dövmesi var', 'Has tattoos')}><Ban size={14} color={C.red} /></Tip>}
              </div>
            )}
          </div>
        )
      },
    },
    {
      id: 'message',
      header: tx(lang, 'Mesaj', 'Message'),
      cell: ({ row }) => {
        const r = row.original
        if (!r.message && !r.notes) return <span className="text-xs" style={{ color: C.muted }}>—</span>
        return (
          <div className="min-w-[200px] max-w-[300px] space-y-1">
            {r.message && (
              <p className="text-xs leading-snug whitespace-pre-wrap" style={{ color: C.text }}>
                {r.message}
              </p>
            )}
            {r.notes && (
              <p className="text-xs leading-snug whitespace-pre-wrap" style={{ color: C.text }}>
                <span className="font-semibold" style={{ color: '#2563EB' }}>{tx(lang, 'Ekip: ', 'Team: ')}</span>{r.notes}
              </p>
            )}
          </div>
        )
      },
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
          <select value={r.status} onClick={e => e.stopPropagation()} onChange={e => setStatus(r, e.target.value as AppStatus)}
            className="px-2 py-1 rounded-full text-[11px] font-semibold outline-none cursor-pointer"
            style={{ background: `${s.color}1f`, color: s.color, border: 'none' }}>
            {(Object.keys(STATUS) as AppStatus[]).map(k => <option key={k} value={k}>{k === 'converted' ? tx(lang, 'Adaylara eklendi', 'Added to applicants') : t(STATUS[k])}</option>)}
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
            {r.candidate_id ? (
              <button onClick={() => router.push(`/dashboard/candidates/${r.candidate_id}`)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-gray-100 whitespace-nowrap"
                style={{ color: C.text, border: `1px solid ${C.border}` }}>
                <ExternalLink size={13} /> {tx(lang, 'Aday', 'Applicant')}
              </button>
            ) : (
              <button onClick={() => convert(r)} disabled={busy === r.id}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                style={{ background: C.brand }}>
                <UserPlus size={13} /> {tx(lang, 'Adaylara ekle', 'Add to applicants')}
              </button>
            )}
            <button onClick={() => setEditing(r)} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors" title={tx(lang, 'Düzenle', 'Edit')}>
              <Pencil size={15} color="#6B7280" />
            </button>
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
      return [r.full_name, r.phone, r.email, r.nationality, r.current_city, r.current_country, r.message].some(v => v?.toLocaleLowerCase('tr').includes(q))
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  })

  const newCount = rows.filter(r => r.status === 'new').length
  const inputStyle = { background: C.bg, border: `1px solid ${C.border}`, color: C.text }
  const rowBg = (r: Application, hovered = false) =>
    r.status === 'new' ? (hovered ? '#fff1ea' : '#fffaf7') : r.status === 'spam' ? '#fafafa' : hovered ? '#fffaf8' : undefined

  return (
    <div>
      <div className="bg-white rounded-2xl px-4 py-3 mb-3 flex flex-wrap items-center gap-3" style={{ border: `1px solid ${C.border}` }}>
        <h2 className="text-lg font-bold whitespace-nowrap" style={{ color: C.text }}>
          {tx(lang, 'Web Aday', 'Web Applicant')} <span className="text-sm font-semibold" style={{ color: C.muted }}>({rows.length})</span>
        </h2>
        {newCount > 0 && <Pill color={C.brand} solid>{newCount} {tx(lang, 'yeni', 'new')}</Pill>}
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={globalFilter} onChange={e => setGlobalFilter(e.target.value)}
            placeholder={tx(lang, 'Ad, telefon, uyruk ara…', 'Search name, phone, nationality…')}
            className="w-full pl-9 pr-8 py-2 rounded-lg text-sm outline-none" style={inputStyle} />
          {globalFilter && (
            <button type="button" onClick={() => setGlobalFilter('')} aria-label="Temizle"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100">
              <X size={14} />
            </button>
          )}
        </div>
        <select value={natFilter} className="px-3 py-2 rounded-lg text-sm outline-none" style={inputStyle}
          onChange={e => { setNatFilter(e.target.value); table.getColumn('nationality')?.setFilterValue(e.target.value || undefined) }}>
          <option value="">{tx(lang, 'Tüm uyruklar', 'All nationalities')}</option>
          {[...new Set(rows.map(r => r.nationality))].sort((a, b) => a.localeCompare(b, 'tr')).map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <select value={statusFilter} className="px-3 py-2 rounded-lg text-sm outline-none" style={inputStyle}
          onChange={e => { setStatusFilter(e.target.value); table.getColumn('status')?.setFilterValue(e.target.value || undefined) }}>
          <option value="">{tx(lang, 'Tüm durumlar', 'All statuses')}</option>
          {(Object.keys(STATUS) as AppStatus[]).map(k => <option key={k} value={k}>{k === 'converted' ? tx(lang, 'Adaylara eklendi', 'Added to applicants') : t(STATUS[k])}</option>)}
        </select>
        {(globalFilter || columnFilters.length > 0) && (
          <button onClick={() => { setGlobalFilter(''); setColumnFilters([]); setStatusFilter(''); setNatFilter('') }}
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
                    <tr key={hg.id} style={{ background: TINT.applications, borderBottom: `1px solid ${C.border}` }}>
                      {hg.headers.map(header => (
                        <th key={header.id} className="text-left px-4 py-3">
                          {header.isPlaceholder ? null : (
                            <div
                              className={`flex items-center gap-1 text-xs font-semibold tracking-wide select-none ${header.column.getCanSort() ? 'cursor-pointer' : ''}`}
                              style={{ color: '#0F766E' }}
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
                    <tr><td colSpan={columns.length} className="p-12 text-center text-gray-400">{tx(lang, 'Henüz başvuru yok.', 'No applications yet.')}</td></tr>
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
              <MobileCards table={table} mainId="full_name" rowBackground={row => rowBg(row.original)} empty={tx(lang, 'Henüz başvuru yok.', 'No applications yet.')} />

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
      {editing && (
        <WebRecordEdit
          title={`${tx(lang, 'Başvuruyu düzenle', 'Edit application')} #${editing.id}`}
          fields={editFields}
          initial={editing as unknown as Record<string, string | number | null>}
          lang={lang}
          onClose={() => setEditing(null)}
          onSave={async patch => {
            const { data, error } = await createClient().from('web_applications').update(patch).eq('id', editing.id).select('*').single()
            if (error) return error.message
            setRows(rs => rs.map(r => (r.id === editing.id ? (data as Application) : r)))
            setEditing(null)
            return null
          }}
        />
      )}
    </div>
  )
}
