'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  useReactTable, getCoreRowModel, getFilteredRowModel, getSortedRowModel, getPaginationRowModel,
  flexRender, type ColumnDef, type SortingState, type ColumnFiltersState,
} from '@tanstack/react-table'
import {
  Search, ChevronUp, ChevronDown, ChevronsUpDown, ChevronLeft, ChevronRight,
  Trash2, Pencil, UserPlus, ExternalLink, Cigarette, Wine, Sparkles, Waves, X } from 'lucide-react'
import { createDriveFolder } from '@/lib/drive-folder'
import { findSamePhone, samePhoneText } from '@/lib/same-phone'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { useSearchHandoff } from '@/lib/search-handoff'
import { C, TINT, tx, fmtDate, IdCell, DateTimeCell, Lamp, Pill } from '@/components/ui'
import { askConfirm, notify } from '@/components/Dialogs'
import { FilterCombo, FilterChip, type ComboOption } from '@/components/FilterCombo'
import { ContactLine } from '@/components/ContactLine'
import { MobileCards } from '@/components/MobileCards'
import { WebRecordEdit, type EditField } from '@/components/WebRecordEdit'
import { type Txt, STATUS, leadPage } from '@/lib/web-leads'
import {
  type Application, type AppStatus, LEGAL, WORK, EXPERIENCE, AVAILABILITY, AGE_GROUPS, availableFrom, appLocation, appRows, ageOf,
  APP_CITIES, SALARY_CURRENCIES,
} from '@/lib/web-applications'

/** Aday notuna yazılacak Türkçe özet: ilk satır geldiği adres, ikinci satır virgülle ayrılmış bilgiler (işveren notuyla aynı düzen) */
function appSummary(a: Application) {
  const page = leadPage(a.page)
  const ref = `web başvurusu #${a.id}, ${new Date(a.created_at).toLocaleDateString('tr-TR')}`
  const details = appRows(a).filter(([, v]) => v).map(([k, v]) => `${k}: ${v!.replace(/\s+/g, ' ').trim()}`).join(', ')
  return `${page ? `Geldiği sayfa: ${page.url.replace('https://', '')} (${ref})` : `Geldiği yer: ${ref}`}\n${details}`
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
  const [status, setStatus2] = useState<AppStatus | ''>('')
  const EMPTY = { nationality: '', availability: '', legal: '', skill: '', work: '', country: '', city: '', district: '', religion: '', language: '' }
  const [f, setF] = useState(EMPTY)
  const setFilter = (k: keyof typeof EMPTY, v: string) => setF(x => ({ ...x, [k]: v }))
  const anyFilter = !!status || Object.values(f).some(Boolean)
  // Üst bardaki genel aramadan gelen kayıt: diğer süzgeçler temizlenir, ad arama kutusuna yazılır
  useSearchHandoff('applications', text => { setStatus2(''); setF(EMPTY); setGlobalFilter(text) })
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
    { key: 'married', label: tx(lang, 'Medeni hal', 'Marital status'), type: 'select', options: [['true', tx(lang, 'Evli', 'Married')], ['false', tx(lang, 'Bekar', 'Single')]] },
    { key: 'can_swim', label: tx(lang, 'Yüzme biliyor', 'Can swim'), type: 'select', options: [['true', tx(lang, 'Evet', 'Yes')], ['false', tx(lang, 'Hayır', 'No')]] },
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
      can_swim: a.can_swim,
      married: a.married,
      current_district: a.in_turkey ? a.current_district : null,
      turkey_arrival_date: a.in_turkey && a.turkey_arrival ? `${a.turkey_arrival}-01` : null,
      birth_date: a.birth_date,
      religion: a.religion,
      religion_consent_at: a.religion_consent_at,
      expected_salary: a.expected_salary,
      salary_currency: a.expected_salary ? a.salary_currency : null,
      num_children: a.num_children,
      children_ages: a.num_children ? a.children_ages : null,
      ok_to_relocate: a.ok_to_relocate,
      pet_ok: a.pet_ok,
      reference_name: a.has_reference ? a.reference_name : null,
      reference_contact: a.has_reference ? a.reference_contact : null,
      availability: 'Havuzda',
      available_from: availableFrom(a),
      source: 'Websitesi Formu',
      apply_date: a.created_at.slice(0, 10),
      notes: appSummary(a),
    }).select('id').single()
    if (error || !cand) {
      setBusy(null)
      const owner = error?.message === 'candidate_phone_already_exists' ? await findSamePhone('candidates', [a.phone]) : null
      if (owner) return notify(samePhoneText('candidates', owner, lang))
      return notify(error?.message ?? tx(lang, 'Aday açılamadı.', 'Could not create applicant.'))
    }
    await supabase.from('web_applications').update({ status: 'converted', candidate_id: cand.id }).eq('id', a.id)
    // Yeni aday → Drive klasörü oluştur (aday formundaki gibi); açılamazsa aday yine de kalır
    if (!await createDriveFolder(cand.id, a.full_name)) notify(tx(lang, 'Aday açıldı ama Drive klasörü oluşturulamadı.', 'Applicant created, but the Drive folder could not be created.'))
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
          <div className="min-w-[135px]">
            <p className="text-sm font-semibold" style={{ color: C.text }}>{r.full_name}</p>
            <div className="mt-0.5"><ContactLine phone={r.phone} email={r.email} lang={lang} /></div>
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
          <div className="min-w-[110px]">
            <p className="text-sm font-medium" style={{ color: C.text }}>
              {r.nationality}
              {r.birth_date && <span className="font-normal" style={{ color: C.muted }}> · {ageOf(r.birth_date)} {tx(lang, 'yaş', 'yo')}</span>}
              {r.married != null && <span className="font-normal" style={{ color: C.muted }}> · {r.married ? tx(lang, 'Evli', 'Married') : tx(lang, 'Bekar', 'Single')}</span>}
            </p>
            <p className="text-xs" style={{ color: C.muted }}>{appLocation(r)}</p>
            {r.religion && (
              <p className="text-xs" style={{ color: C.muted }}>
                {r.religion}{r.religion_consent_at && ` · ${tx(lang, 'onay', 'consent')} ${fmtDate(r.religion_consent_at)}`}
              </p>
            )}
            {r.legal_status && (
              <p className="text-xs" style={{ color: r.legal_status === 'none' ? C.red : ['in_progress', 'tourist_visa', 'amnesty'].includes(r.legal_status) ? '#daa984' : '#8bd1a5' }}>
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
          <div className="min-w-[115px]">
            {r.work_type && <Pill color="#87bbb7">{t(WORK[r.work_type])}</Pill>}
            {r.skills.length > 0 && <p className="text-xs mt-1" style={{ color: C.text }}>{r.skills.join(', ')}</p>}
            {r.languages.length > 0 && <p className="text-xs" style={{ color: '#92b1f5' }}>{r.languages.join(', ')}</p>}
            {r.expected_salary ? (
              <p className="text-xs font-semibold mt-0.5" style={{ color: '#8bd1a5' }}>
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
          <div className="min-w-[115px]">
            <p className="text-sm" style={{ color: C.text }}>
              {r.experience ? t(EXPERIENCE[r.experience]) : '—'}
              {r.employer_count && <span style={{ color: C.muted }}> · {r.employer_count} {tx(lang, 'işveren', 'employers')}</span>}
            </p>
            {r.work_countries?.length > 0 && <p className="text-xs" style={{ color: C.text }}>{r.work_countries.join(', ')}</p>}
            {r.age_groups?.length > 0 && <p className="text-xs" style={{ color: '#be9df6' }}>{r.age_groups.map(g => AGE_GROUPS[g] ? t(AGE_GROUPS[g]) : g).join(', ')}</p>}
            {r.has_reference != null && (
              <p className="text-xs" style={{ color: r.has_reference ? '#8bd1a5' : C.muted }}
                title={[r.reference_name, r.reference_contact].filter(Boolean).join(' · ') || undefined}>
                {r.has_reference ? tx(lang, 'Referansı var', 'Has reference') : tx(lang, 'Referans yok', 'No reference')}
                {r.has_reference && r.reference_name ? `: ${r.reference_name}` : ''}
              </p>
            )}
            {r.availability && <p className="text-xs" style={{ color: r.availability === 'now' ? C.brand : C.muted }}>{t(AVAILABILITY[r.availability])}</p>}
            {(r.smokes || r.drinks || r.tattoo || r.can_swim) && (
              <div className="flex items-center gap-2 mt-1">
                {r.smokes && <Lamp icon={Cigarette} on color={C.red} label={tx(lang, 'Sigara içiyor', 'Smokes')} />}
                {r.drinks && <Lamp icon={Wine} on color={C.red} label={tx(lang, 'Alkol kullanıyor', 'Drinks')} />}
                {r.tattoo && <Lamp icon={Sparkles} on color="#f7a2a2" label={tx(lang, 'Dövmesi var', 'Has tattoo')} />}
                {r.can_swim && <Lamp icon={Waves} on color="#9dc1fb" label={tx(lang, 'Yüzme biliyor', 'Can swim')} />}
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
          <div className="min-w-[130px] max-w-[200px] space-y-1">
            {r.message && (
              <p className="text-xs leading-snug whitespace-pre-wrap md:line-clamp-4" style={{ color: C.text }} title={r.message}>
                {r.message}
              </p>
            )}
            {r.notes && (
              <p className="text-xs leading-snug whitespace-pre-wrap" style={{ color: C.text }}>
                <span className="font-semibold" style={{ color: '#92b1f5' }}>{tx(lang, 'Ekip: ', 'Team: ')}</span>{r.notes}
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
            style={{ background: `color-mix(in srgb, ${s.color} 12%, transparent)`, color: s.color, border: 'none' }}>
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
          <div className="flex flex-row-reverse items-center gap-1 md:flex-col md:items-end" onClick={e => e.stopPropagation()}>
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
            <div className="flex gap-1">
            <button onClick={() => setEditing(r)} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors" title={tx(lang, 'Düzenle', 'Edit')}>
              <Pencil size={15} color="var(--muted2)" />
            </button>
            {isAdmin && (
              <button onClick={() => remove(r)} className="p-1.5 rounded-lg hover:bg-red-50 transition-colors" title={tx(lang, 'Sil', 'Delete')}>
                <Trash2 size={15} color={C.red} />
              </button>
            )}
            </div>
          </div>
        )
      },
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [lang, isAdmin, busy])

  const VALUES: Record<keyof typeof EMPTY, (a: Application) => (string | null | undefined)[]> = {
    nationality: a => [a.nationality], availability: a => [a.availability], legal: a => [a.legal_status],
    skill: a => a.skills ?? [], work: a => [a.work_type], country: a => [a.current_country], city: a => [a.current_city],
    district: a => [a.current_district], religion: a => [a.religion], language: a => a.languages ?? [],
  }
  const passes = (a: Application, skip?: keyof typeof EMPTY | 'status') =>
    (skip === 'status' || !status || a.status === status) &&
    (Object.keys(EMPTY) as (keyof typeof EMPTY)[]).every(k => k === skip || !f[k] || VALUES[k](a).includes(f[k]))
  const filtered = useMemo(() => rows.filter(a => passes(a)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, status, f])
  const optionsFor = (k: keyof typeof EMPTY, label: (v: string) => string = v => v) => {
    const counts = new Map<string, number>()
    for (const a of rows) if (passes(a, k)) for (const v of new Set(VALUES[k](a))) if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
    return [...counts].map(([value, count]) => ({ value, label: label(value), count }) as ComboOption).sort((x, y) => x.label.localeCompare(y.label, 'tr'))
  }
  const tl = (m: Record<string, Txt>) => (v: string) => (m[v] ? t(m[v]) : v)

  const table = useReactTable({
    data: filtered,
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
  // Yeni gelenler bir tık açık kutu; üzerine gelince rengi .row-cards verir
  const rowBg = (r: Application) =>
    r.status === 'new' ? 'var(--row-new)' : r.status === 'spam' ? 'rgba(250,250,250,0.13)' : undefined

  return (
    <div>
      <div className="bg-white rounded-2xl px-4 py-3 mb-3 flex flex-wrap items-center gap-3" style={{ border: `1px solid ${C.border}` }}>
        <h2 className="text-lg font-bold whitespace-nowrap" style={{ color: C.text }}>
          {tx(lang, 'Web Aday', 'Web Applicant')} <span className="text-sm font-semibold" style={{ color: C.muted }}>({anyFilter || globalFilter ? `${table.getFilteredRowModel().rows.length} / ${rows.length}` : rows.length})</span>
        </h2>
        {newCount > 0 && <Pill color={C.brand} solid>{newCount} {tx(lang, 'yeni', 'new')}</Pill>}
        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-52">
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
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(STATUS) as AppStatus[]).map(k => (
            <FilterChip key={k} on={status === k} color={STATUS[k].color} count={rows.filter(a => passes(a, 'status') && a.status === k).length}
              label={k === 'converted' ? tx(lang, 'Adaylara eklendi', 'Added to applicants') : t(STATUS[k])}
              onClick={() => setStatus2(status === k ? '' : k)} />
          ))}
        </div>
        <div className="basis-full flex flex-wrap items-center gap-1.5">
          <FilterCombo label={tx(lang, 'Uyruk', 'Nationality')} value={f.nationality} onChange={v => setFilter('nationality', v)} width="w-[5.5rem]"
            options={optionsFor('nationality')} />
          <FilterCombo label={tx(lang, 'Durum', 'Status')} value={f.availability} onChange={v => setFilter('availability', v)} width="w-[5.5rem]"
            options={optionsFor('availability', tl(AVAILABILITY))} />
          <FilterCombo label={tx(lang, 'Yasal', 'Legal')} value={f.legal} onChange={v => setFilter('legal', v)} width="w-[5.5rem]"
            options={optionsFor('legal', tl(LEGAL))} />
          <FilterCombo label={tx(lang, 'Hizmet', 'Service')} value={f.skill} onChange={v => setFilter('skill', v)} width="w-24"
            options={optionsFor('skill')} />
          <FilterCombo label={tx(lang, 'Çalışma şekli', 'Work type')} value={f.work} onChange={v => setFilter('work', v)} width="w-28"
            options={optionsFor('work', tl(WORK))} />
          <FilterCombo label={tx(lang, 'Ülke', 'Country')} value={f.country} onChange={v => setFilter('country', v)} width="w-[5.5rem]"
            options={optionsFor('country')} />
          <FilterCombo label={tx(lang, 'Şehir', 'City')} value={f.city} onChange={v => setFilter('city', v)} width="w-[5.5rem]"
            options={optionsFor('city')} />
          <FilterCombo label={tx(lang, 'İlçe', 'District')} value={f.district} onChange={v => setFilter('district', v)} width="w-[5.5rem]"
            options={optionsFor('district')} />
          <FilterCombo label={tx(lang, 'Din', 'Religion')} value={f.religion} onChange={v => setFilter('religion', v)} width="w-[5.5rem]"
            options={optionsFor('religion')} />
          <FilterCombo label={tx(lang, 'Dil', 'Language')} value={f.language} onChange={v => setFilter('language', v)} width="w-[5.5rem]"
            options={optionsFor('language')} />
        </div>
      </div>

      <div>
        <div className="overflow-x-auto overflow-y-hidden">
          {loading ? (
            <div className="p-12 text-center text-gray-400">{tx(lang, 'Yükleniyor…', 'Loading…')}</div>
          ) : (
            <>
              <table className="row-cards w-full hidden md:table">
                <thead>
                  {table.getHeaderGroups().map(hg => (
                    <tr key={hg.id} style={{ background: TINT.applications, borderBottom: `1px solid ${C.border}` }}>
                      {hg.headers.map(header => (
                        <th key={header.id} className="text-left px-2.5 py-3">
                          {header.isPlaceholder ? null : (
                            <div
                              className={`flex items-center gap-1 text-xs font-semibold tracking-wide select-none ${header.column.getCanSort() ? 'cursor-pointer' : ''}`}
                              style={{ color: '#87bbb7' }}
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
                        style={{ '--row-card': rowBg(row.original) } as React.CSSProperties}>
                        {row.getVisibleCells().map(cell => (
                          <td key={cell.id} className="px-2.5 py-3 align-top">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              {/* Telefonda kart görünümü */}
              <MobileCards boxed summary={['nationality', 'experience']} table={table} mainId="full_name" rowBackground={row => rowBg(row.original)} empty={tx(lang, 'Henüz başvuru yok.', 'No applications yet.')} />

              <div className="flex items-center justify-between px-4 py-3">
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
