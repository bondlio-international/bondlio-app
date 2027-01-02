'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  useReactTable, getCoreRowModel, getFilteredRowModel, getSortedRowModel, getPaginationRowModel,
  flexRender, type ColumnDef, type SortingState, type ColumnFiltersState,
} from '@tanstack/react-table'
import {
  Search, ChevronUp, ChevronDown, ChevronsUpDown, ChevronLeft, ChevronRight,
  Trash2, Pencil, UserPlus, ExternalLink, DoorClosed, Cigarette, Wine, Ban, X, Globe } from 'lucide-react'
import { findSamePhone, samePhoneText } from '@/lib/same-phone'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { useSearchHandoff } from '@/lib/search-handoff'
import { C, TINT, tx, IdCell, DateTimeCell, Lamp, Pill, Tip } from '@/components/ui'
import { askConfirm, notify } from '@/components/Dialogs'
import { FilterCombo, FilterChip, type ComboOption } from '@/components/FilterCombo'
import { ContactLine } from '@/components/ContactLine'
import { MobileCards } from '@/components/MobileCards'
import { WebRecordEdit, type EditField } from '@/components/WebRecordEdit'
import { type Status, type Lead, type Txt, WHO, OPTION, TASK, STATUS, PROGRAM_HOME_TYPES, ANY, redLines, budgetText, BUDGET_CURRENCIES, leadPage, startFromTiming, CAREGIVER_HISTORY, CAREGIVER_HISTORY_KEYS, otherCaregiverText, hasPet, petText, hoursText, WORK_HOURS } from '@/lib/web-leads'

/** Talebin işveren notuna yazılacak Türkçe özeti: ilk satır geldiği adres, ikinci satır virgülle ayrılmış bilgiler */
function leadSummary(l: Lead) {
  const page = leadPage(l.page)
  const o = (k: string | null) => (k ? OPTION[k]?.tr : null)
  const ref = `web talebi #${l.id}, ${new Date(l.created_at).toLocaleDateString('tr-TR')}`
  const details = [
    `Kim için: ${WHO[l.who].tr}`,
    o(l.condition), o(l.arrangement), hoursText(l), o(l.frequency), o(l.timing),
    l.main_tasks?.length ? `Asıl görev: ${l.main_tasks.map(t => TASK[t]?.tr ?? t).join(', ')}` : null,
    l.extra_services?.length ? `Ek işler: ${l.extra_services.join(', ')}` : null,
    l.home_type ? `Konut: ${[l.home_type, l.home_rooms].filter(Boolean).join(' ')}` : null,
    petText(l)?.tr,
    redLines(l).length ? `Kırmızı çizgiler: ${redLines(l).join(', ')}` : null,
    l.message ? `Müşteri notu: ${l.message.replace(/\s+/g, ' ').trim()}` : null,
  ].filter(Boolean).join(', ')
  return `${page ? `Geldiği sayfa: ${page.url.replace('https://', '')} (${ref})` : `Geldiği yer: ${ref}`}\n${details}`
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
  const [status, setStatus2] = useState<Status | ''>('')
  const EMPTY = { who: '', task: '', arrangement: '', timing: '', city: '', district: '', nationality: '', language: '' }
  const [f, setF] = useState(EMPTY)
  const setFilter = (k: keyof typeof EMPTY, v: string) => setF(x => ({ ...x, [k]: v }))
  const anyFilter = !!status || Object.values(f).some(Boolean)
  // Üst bardaki genel aramadan gelen kayıt: diğer süzgeçler temizlenir, ad arama kutusuna yazılır
  useSearchHandoff('leads', text => { setStatus2(''); setF(EMPTY); setGlobalFilter(text) })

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

  const [editing, setEditing] = useState<Lead | null>(null)
  const pick = (keys: string[]): [string, string][] => keys.map(k => [k, t(OPTION[k])])
  const editFields: EditField[] = [
    { key: 'name', label: tx(lang, 'Ad', 'Name'), required: true, max: 80 },
    { key: 'phone', label: tx(lang, 'Telefon', 'Phone'), required: true, max: 24 },
    { key: 'email', label: 'E-posta', max: 120 },
    { key: 'city', label: tx(lang, 'Şehir', 'City'), required: true, max: 40 },
    { key: 'district', label: tx(lang, 'İlçe', 'District'), max: 60 },
    { key: 'arrangement', label: tx(lang, 'Çalışma düzeni', 'Arrangement'), type: 'select', options: pick(['live_in', 'daytime', 'undecided']) },
    { key: 'work_start', label: tx(lang, 'Gündüzlü: başlangıç saati', 'Live-out: start time'), type: 'select', options: WORK_HOURS.map(h => [h, h] as [string, string]) },
    { key: 'work_end', label: tx(lang, 'Gündüzlü: bitiş saati', 'Live-out: end time'), type: 'select', options: WORK_HOURS.map(h => [h, h] as [string, string]) },
    { key: 'condition', label: tx(lang, 'Yaşlının durumu', 'Condition'), type: 'select', options: pick(['independent', 'partial', 'full']) },
    { key: 'frequency', label: tx(lang, 'Temizlik sıklığı', 'Cleaning frequency'), type: 'select', options: pick(['weekly', 'few_days', 'daily']) },
    { key: 'timing', label: tx(lang, 'Ne zaman', 'Timing'), type: 'select', options: pick(['asap', 'within_month', 'one_three_months', 'researching']) },
    { key: 'max_budget', label: tx(lang, 'Maks. bütçe (aylık)', 'Max budget (monthly)'), type: 'number' },
    { key: 'budget_currency', label: tx(lang, 'Para birimi', 'Currency'), type: 'select', options: BUDGET_CURRENCIES.map(c => [c, c] as [string, string]) },
    { key: 'caregiver_history', label: tx(lang, 'Bakıcı geçmişi', 'Caregiver history'), type: 'select', wide: true, options: CAREGIVER_HISTORY_KEYS.map(k => [k, t(CAREGIVER_HISTORY[k])] as [string, string]) },
    { key: 'other_caregiver', label: tx(lang, 'Evde başka bakıcı', 'Another caregiver at home'), type: 'select', wide: true, options: [['true', tx(lang, 'Var', 'Yes')], ['false', tx(lang, 'Yok', 'No')]] },
    { key: 'red_lines_other', label: tx(lang, 'Diğer kırmızı çizgi', 'Other deal-breaker'), max: 200, wide: true },
    { key: 'message', label: tx(lang, 'Notlar', 'Notes'), type: 'textarea', max: 600 },
  ]

  const remove = async (lead: Lead) => {
    if (!await askConfirm(tx(lang, 'Bu talep silinsin mi?', 'Delete this lead?'))) return
    const { data, error } = await createClient().from('web_leads').delete().eq('id', lead.id).select('id')
    if (error) return notify(error.message)
    if (!data?.length) return notify(tx(lang, 'Silinemedi: bu işlem için yönetici yetkisi gerekiyor.', 'Not deleted: admin rights are needed.'))
    setRows(rs => rs.filter(r => r.id !== lead.id))
  }

  /** İşveren kaydı + iş kartı (talep) açar, sonra işveren kartına gider. */
  const convert = async (lead: Lead) => {
    const owner = await findSamePhone('employers', [lead.phone])
    if (!await askConfirm((owner ? samePhoneText('employers', owner, lang) + ' ' : '') + tx(lang,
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
      email: lead.email,
      country: 'Türkiye',
      city,
      district: lead.district,
      source: 'Websitesi Formu',
      private_room: lead.private_room ?? false,
      caregiver_history: lead.caregiver_history,
      other_caregiver: lead.other_caregiver,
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
      work_start: workType === 'Gündüzlü' ? lead.work_start : null,
      work_end: workType === 'Gündüzlü' ? lead.work_end : null,
      city,
      home_type: homeType,
      other_help: lead.other_caregiver,
      has_pet: hasPet(lead) ?? false,
      desired_start: startFromTiming(lead),
      private_room: lead.private_room ?? false,
      max_salary: lead.max_budget,
      salary_currency: lead.max_budget != null ? lead.budget_currency ?? 'USD' : null,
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
      cell: ({ row }) => <IdCell id={row.original.id} />,
    },
    {
      accessorKey: 'created_at',
      header: tx(lang, 'Tarih', 'Date'),
      cell: ({ row }) => {
        const page = leadPage(row.original.page)
        return (
          <div>
            <DateTimeCell at={row.original.created_at} />
            {page && (
              <a href={page.url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} title={tx(lang, 'Formu doldurduğu sayfa', 'Page the form was sent from')}
                className="mt-1 inline-flex max-w-[110px] items-start gap-1 text-xs hover:underline" style={{ color: '#87bac8' }}>
                <Globe size={12} className="mt-0.5 shrink-0" /> <span className="min-w-0 break-words">{t(page.label)}</span>
              </a>
            )}
          </div>
        )
      },
    },
    {
      accessorKey: 'name',
      header: tx(lang, 'Ad Soyad', 'Full name'),
      cell: ({ row }) => {
        const r = row.original
        return (
          <div className="min-w-[130px]">
            <p className="text-sm font-semibold" style={{ color: C.text }}>{r.name}</p>
            <div className="mt-0.5"><ContactLine phone={r.phone} email={r.email} lang={lang} /></div>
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
          <div className="flex flex-col items-start gap-1 min-w-[110px]">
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
          <div className="min-w-[100px]">
            <p className="text-sm" style={{ color: C.text }}>{main.join(' · ') || '—'}</p>
            {hoursText(r) && <p className="text-xs font-semibold" style={{ color: C.text }}>{hoursText(r)}</p>}
            {r.max_budget != null && (
              <p className="text-xs font-semibold" style={{ color: '#8bd1a5' }}>{tx(lang, 'Bütçe', 'Budget')}: {budgetText(r)}</p>
            )}
            {r.timing && <p className="text-xs" style={{ color: r.timing === 'asap' ? C.brand : C.muted }}>{t(OPTION[r.timing])}</p>}
            {r.caregiver_history && CAREGIVER_HISTORY[r.caregiver_history] && (
              <p className="text-xs" style={{ color: C.text }}>{t(CAREGIVER_HISTORY[r.caregiver_history])}</p>
            )}
            {r.other_caregiver && <p className="text-xs" style={{ color: C.text }}>{t(otherCaregiverText(true)!)}</p>}
            {petText(r) && <p className="text-xs" style={{ color: hasPet(r) ? C.text : C.muted }}>{t(petText(r)!)}</p>}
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
          <div className="min-w-[100px]">
            {nat.length > 0 && <p className="text-xs" style={{ color: C.text }}>{nat.join(', ')}</p>}
            {r.language_pref?.length ? <p className="text-xs" style={{ color: '#92b1f5' }}>{r.language_pref.join(', ')}</p> : null}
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
        <div>
          <p className="text-sm" style={{ color: C.text }}>{row.original.city}</p>
          {row.original.district && <p className="text-xs" style={{ color: C.muted }}>{row.original.district}</p>}
        </div>
      ),
    },
    {
      id: 'message',
      header: tx(lang, 'Mesaj', 'Message'),
      cell: ({ row }) => {
        const r = row.original
        if (!r.message) return <span className="text-xs" style={{ color: C.muted }}>—</span>
        return (
          <div className="min-w-[100px] max-w-[200px] space-y-1">
            {r.message && (
              <p className="text-xs leading-snug whitespace-pre-wrap md:line-clamp-4" style={{ color: C.text }} title={r.message}>
                {r.message}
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
          <select value={r.status} onClick={e => e.stopPropagation()} onChange={e => setStatus(r, e.target.value as Status)}
            className="px-2 py-1 rounded-full text-[11px] font-semibold outline-none cursor-pointer"
            style={{ background: `color-mix(in srgb, ${s.color} 12%, transparent)`, color: s.color, border: 'none' }}>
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
          <div className="flex flex-row-reverse items-center gap-1 md:flex-col md:items-end" onClick={e => e.stopPropagation()}>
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
                <UserPlus size={13} /> {tx(lang, 'İşverenlere ekle', 'Add to employers')}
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

  const VALUES: Record<keyof typeof EMPTY, (l: Lead) => (string | null | undefined)[]> = {
    who: l => [l.who], task: l => l.main_tasks ?? [], arrangement: l => [l.arrangement], timing: l => [l.timing],
    city: l => [l.city], district: l => [l.district], nationality: l => l.nationality_pref ?? [], language: l => l.language_pref ?? [],
  }
  const passes = (l: Lead, skip?: keyof typeof EMPTY | 'status') =>
    (skip === 'status' || !status || l.status === status) &&
    (Object.keys(EMPTY) as (keyof typeof EMPTY)[]).every(k => k === skip || !f[k] || VALUES[k](l).includes(f[k]))
  const filtered = useMemo(() => rows.filter(l => passes(l)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, status, f])
  const optionsFor = (k: keyof typeof EMPTY, label: (v: string) => string = v => v) => {
    const counts = new Map<string, number>()
    for (const l of rows) if (passes(l, k)) for (const v of new Set(VALUES[k](l))) if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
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
      return [r.name, r.phone, r.email, r.city, r.district, r.message].some(v => v?.toLocaleLowerCase('tr').includes(q))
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
  const rowBg = (r: Lead) =>
    r.status === 'new' ? 'var(--row-new)' : r.status === 'spam' ? 'rgba(250,250,250,0.13)' : undefined

  return (
    <div>
      <div className="bg-white rounded-2xl px-4 py-3 mb-3 flex flex-wrap items-center gap-3" style={{ border: `1px solid ${C.border}` }}>
        <h2 className="text-lg font-bold whitespace-nowrap" style={{ color: C.text }}>
          {tx(lang, 'Web İşveren', 'Web Employer')} <span className="text-sm font-semibold" style={{ color: C.muted }}>({anyFilter || globalFilter ? `${table.getFilteredRowModel().rows.length} / ${rows.length}` : rows.length})</span>
        </h2>
        {newCount > 0 && <Pill color={C.brand} solid>{newCount} {tx(lang, 'yeni', 'new')}</Pill>}
        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-52">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={globalFilter} onChange={e => setGlobalFilter(e.target.value)}
            placeholder={tx(lang, 'Ad, telefon, şehir ara…', 'Search name, phone, city…')}
            className="w-full pl-9 pr-8 py-2 rounded-lg text-sm outline-none" style={inputStyle} />
          {globalFilter && (
            <button type="button" onClick={() => setGlobalFilter('')} aria-label="Temizle"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100">
              <X size={14} />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(STATUS) as Status[]).map(k => (
            <FilterChip key={k} on={status === k} color={STATUS[k].color} count={rows.filter(l => passes(l, 'status') && l.status === k).length}
              label={t(STATUS[k])} onClick={() => setStatus2(status === k ? '' : k)} />
          ))}
        </div>
        <div className="basis-full flex flex-wrap items-center gap-1.5">
          <FilterCombo label={tx(lang, 'Kim için', 'For')} value={f.who} onChange={v => setFilter('who', v)} width="w-28"
            options={optionsFor('who', tl(WHO))} />
          <FilterCombo label={tx(lang, 'Hizmet', 'Service')} value={f.task} onChange={v => setFilter('task', v)} width="w-28"
            options={optionsFor('task', tl(TASK))} />
          <FilterCombo label={tx(lang, 'Düzen', 'Arrangement')} value={f.arrangement} onChange={v => setFilter('arrangement', v)} width="w-24"
            options={optionsFor('arrangement', tl(OPTION))} />
          <FilterCombo label={tx(lang, 'Ne zaman', 'When')} value={f.timing} onChange={v => setFilter('timing', v)} width="w-24"
            options={optionsFor('timing', tl(OPTION))} />
          <FilterCombo label={tx(lang, 'Şehir', 'City')} value={f.city} onChange={v => setFilter('city', v)} width="w-24"
            options={optionsFor('city')} />
          <FilterCombo label={tx(lang, 'İlçe', 'District')} value={f.district} onChange={v => setFilter('district', v)} width="w-24"
            options={optionsFor('district')} />
          <FilterCombo label={tx(lang, 'Uyruk tercihi', 'Nationality')} value={f.nationality} onChange={v => setFilter('nationality', v)} width="w-28"
            options={optionsFor('nationality')} />
          <FilterCombo label={tx(lang, 'Dil', 'Language')} value={f.language} onChange={v => setFilter('language', v)} width="w-24"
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
                    <tr key={hg.id} style={{ background: TINT.leads, borderBottom: `1px solid ${C.border}` }}>
                      {hg.headers.map(header => (
                        <th key={header.id} className="text-left px-2.5 py-3">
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
              <MobileCards boxed summary={['who', 'details', 'location']} table={table} mainId="name" rowBackground={row => rowBg(row.original)} empty={tx(lang, 'Henüz talep yok.', 'No leads yet.')} />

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
          title={`${tx(lang, 'Talebi düzenle', 'Edit lead')} #${editing.id}`}
          fields={editFields}
          initial={editing as unknown as Record<string, string | number | null>}
          lang={lang}
          onClose={() => setEditing(null)}
          onSave={async patch => {
            const { data, error } = await createClient().from('web_leads').update(patch).eq('id', editing.id).select('*').single()
            if (error) return error.message
            setRows(rs => rs.map(r => (r.id === editing.id ? (data as Lead) : r)))
            setEditing(null)
            return null
          }}
        />
      )}
    </div>
  )
}
