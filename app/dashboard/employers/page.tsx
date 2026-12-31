'use client'

import { useEffect, useState, useMemo, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import {
  useReactTable, getCoreRowModel, getFilteredRowModel, getSortedRowModel, getPaginationRowModel,
  flexRender, type ColumnDef, type SortingState, type ColumnFiltersState,
} from '@tanstack/react-table'
import {
  Plus, Search, ChevronUp, ChevronDown, ChevronsUpDown, ChevronLeft, ChevronRight,
  Pencil, Trash2, DoorClosed, Baby, ClipboardList, UserCheck, X, Flag } from 'lucide-react'
import { useLang } from '@/lib/LangContext'
import { showName, getLabels } from '@/lib/i18n'
import { EmployerModal, type Employer } from '@/components/EmployerForm'
import { formatChildAges } from '@/lib/child-ages'
import {
  C, BLACK_TAG, YELLOW_TAG, TINT, tx, IdCell, DateTimeCell, ReferringAgentBadge, NotesTip, BlacklistMark, Lamp, Stars, StageProgress, Tip, ageFrom, REQ_LOST, isOpenRequest, clientResult, ResultPill, YellowCardMark,
  Initials,
} from '@/components/ui'
import { askConfirm, notify } from '@/components/Dialogs'
import { ContactLine } from '@/components/ContactLine'
import { MobileCards } from '@/components/MobileCards'
import { FilterCombo, FilterChip, type ComboOption } from '@/components/FilterCombo'

/** Henüz aday sunulmamış talep aşamaları */
const PRE_PRESENT = ['Yeni Talep', 'Konuşuldu', 'İstek Alındı', 'Aday Aranıyor']
type Status = '' | 'open' | 'noCandidate' | 'inProgress' | 'placed' | 'replacement' | 'pastPlaced' | 'noRequest' | 'won' | 'lost' | 'yellow' | 'blacklist'
const STATUS_TEST: Record<Exclude<Status, ''>, (r: Row) => boolean> = {
  open: r => r.requests.some(isOpenRequest),
  noCandidate: r => r.requests.some(q => isOpenRequest(q) && PRE_PRESENT.includes(q.stage ?? 'Yeni Talep')),
  inProgress: r => r.requests.some(q => isOpenRequest(q) && !PRE_PRESENT.includes(q.stage ?? 'Yeni Talep')),
  placed: r => r.matches.some(m => m.is_active),
  replacement: r => r.matches.some(m => m.replacement_requested),
  pastPlaced: r => r.matches.length > 0 && !r.matches.some(m => m.is_active),
  noRequest: r => r.requests.length === 0,
  won: r => clientResult(r.requests, r.matches.length > 0) === 'won',
  lost: r => clientResult(r.requests, r.matches.length > 0) === 'lost',
  yellow: r => !!r.yellow_card && !r.blacklist,
  blacklist: r => !!r.blacklist,
}

type ReqLite = { id: number; employer_id: number; stage: string | null; is_active: boolean | null; service: string | null; created_at: string }
type MatchLite = { id: number; employer_id: number; is_active: boolean | null; status: string | null; replacement_requested: boolean | null }
type Row = Employer & { requests: ReqLite[]; matches: MatchLite[] }

function employerRowBackground(employer: Employer) {
  if (employer.blacklist) return 'rgba(248,113,113,0.12)'
  if (employer.yellow_card) return TINT.yellowCard
  return undefined
}

export default function EmployersPage() {
  const supabase = createClient()
  const router = useRouter()
  const { lookups } = useLookups()
  const { lang, isAdmin } = useLang()
  const labels = getLabels(lang)
  const L = { ...labels, ...labels.employers }

  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [sorting, setSorting] = useState<SortingState>([])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [globalFilter, setGlobalFilter] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingEmployer, setEditingEmployer] = useState<Employer | null>(null)
  const [status, setStatus] = useState<Status>('')
  const [f, setF] = useState({ city: '', district: '', source: '', stage: '', service: '', agent: '', country: '' })
  const setFilter = (k: keyof typeof f, v: string) => setF(x => ({ ...x, [k]: v }))
  const anyFilter = !!status || Object.values(f).some(Boolean)
  const [agentNames, setAgentNames] = useState<Map<string, string>>(new Map())

  const fetchEmployers = useCallback(async () => {
    const [{ data: emps }, { data: reqs }, { data: ms }, { data: ags }] = await Promise.all([
      supabase.from('employers').select('*').order('created_at', { ascending: false }),
      supabase.from('requests').select('id, employer_id, stage, is_active, service, created_at').order('created_at', { ascending: false }),
      supabase.from('matches').select('id, employer_id, is_active, status, replacement_requested'),
      supabase.from('agents').select('id, full_name'),
    ])
    setAgentNames(new Map((ags ?? []).map(a => [String(a.id), a.full_name as string])))
    const byEmp = <T extends { employer_id: number }>(list: T[] | null, id: number) => (list ?? []).filter(x => x.employer_id === id)
    setRows((emps ?? []).map(e => ({ ...e, requests: byEmp(reqs as ReqLite[], e.id), matches: byEmp(ms as MatchLite[], e.id) })))
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { fetchEmployers() }, [fetchEmployers])

  const handleDelete = async (id: number) => {
    // Sayılar o anki veritabanından: başka sekmede talep silindiyse eski liste yanıltmasın
    const [{ count: matchCount }, { count: reqCount }] = await Promise.all([
      supabase.from('matches').select('id', { count: 'exact', head: true }).eq('employer_id', id),
      supabase.from('requests').select('id', { count: 'exact', head: true }).eq('employer_id', id),
    ])
    // Yerleşmeye taksit/ödeme kayıtları bağlı: para kayıtları yanlışlıkla gitmesin
    if (matchCount) {
      await notify(tx(lang,
        `Bu işverenin ${matchCount} yerleşme kaydı var (ödeme ve taksitler dahil). Silmeden önce işveren kartından yerleşmeleri kaldırın.`,
        `This employer has ${matchCount} placement(s) with payments. Remove the placements on the employer card first.`))
      router.push(`/dashboard/employers/${id}`)
      return
    }
    // Talebi olan işveren silinmez: talepleri tek tek görüp silmek için işveren kartına gider
    if (reqCount) {
      await notify(tx(lang,
        `Bu işverenin ${reqCount} talebi var. Önce işveren kartında talepleri silin, sonra işvereni silebilirsiniz.`,
        `This employer has ${reqCount} order(s). Delete them on the employer card first, then delete the employer.`))
      router.push(`/dashboard/employers/${id}`)
      return
    }
    if (!await askConfirm(tx(lang, 'Bu işvereni silmek istediğinizden emin misiniz?', 'Delete this employer?'))) return

    // Web sitesinden gelen talepler (silinince bağlantıları kendiliğinden boşalır)
    const { data: leads } = await supabase.from('web_leads').select('id').eq('employer_id', id)
    const { data: deleted, error } = await supabase.from('employers').delete().eq('id', id).select('id')
    if (error) {
      await notify(tx(lang, `İşveren silinemedi: ${error.message}`, `Could not delete the employer: ${error.message}`))
    } else if (!deleted?.length) {
      await notify(tx(lang, 'İşveren silinemedi. Silme yetkiniz olmayabilir.', 'The employer was not deleted. You may not have permission.'))
    } else if (leads?.length) {
      // Web Talepleri'nde tekrar "Yeni" olsun, gerekirse yeniden dönüştürülebilsin
      await supabase.from('web_leads').update({ status: 'new' }).in('id', leads.map(l => l.id))
    }
    fetchEmployers()
  }

  const columns = useMemo<ColumnDef<Row>[]>(() => [
    {
      accessorKey: 'id',
      header: 'ID',
      cell: ({ row }) => <IdCell id={row.original.id} />,
    },
    {
      accessorKey: 'created_at',
      header: tx(lang, 'Tarih', 'Date'),
      cell: ({ row }) => {
        const agentName = row.original.agent_id != null ? agentNames.get(String(row.original.agent_id)) : undefined
        return (
          <div>
            <DateTimeCell at={row.original.created_at} />
            {agentName && <div className="mt-1.5 max-w-20"><ReferringAgentBadge agentId={row.original.agent_id!} name={agentName} /></div>}
          </div>
        )
      },
    },
    {
      accessorKey: 'full_name',
      header: L.fullName,
      cell: ({ row }) => {
        const r = row.original
        return (
          <div className="flex items-start gap-2 min-w-[170px]">
            <div className="w-3.5 shrink-0 pt-0.5 max-md:empty:hidden">
              {r.blacklist ? <BlacklistMark on lang={lang} /> : r.yellow_card && <YellowCardMark lang={lang} />}
            </div>
            <Initials name={r.full_name} tone={r.blacklist ? 'red' : 'orange'} />
            <div>
              <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold" style={{ color: r.blacklist ? C.red : C.text }}>{r.full_name} <ResultPill result={clientResult(r.requests, r.matches.length > 0)} lang={lang} /></p>
              {r.origin_country && r.origin_country !== 'Türkiye' && (
                <p className="my-0.5 flex items-center gap-1 text-xs font-medium" style={{ color: '#87bac8' }} title={tx(lang, 'Uyruk / Memleket', 'Country of origin')}>
                  <Flag size={11} /> {showName(r.origin_country, lookups.countries, lang)}
                </p>
              )}
              <ContactLine phone={r.phone} whatsapp={r.whatsapp_phone} email={r.email} lang={lang} />
            </div>
          </div>
        )
      },
    },
    {
      id: 'city',
      accessorFn: r => r.city ?? '',
      header: tx(lang, 'Konum', 'Location'),
      filterFn: 'equals',
      cell: ({ row }) => {
        const r = row.original
        const age = ageFrom(r.birth_date)
        return (
          <div>
            <p className="text-sm" style={{ color: C.text }}>
              {showName(r.city, lookups.cities, lang)}{r.district ? <span style={{ color: C.muted }}> / {r.district}</span> : null}
            </p>
            <p className="text-xs" style={{ color: C.muted }}>
              {[showName(r.country, lookups.countries, lang), age != null && age >= 18 ? `${age} ${tx(lang, 'yaş', 'yo')}` : null].filter(x => x && x !== '—').join(' · ')}
            </p>
          </div>
        )
      },
    },
    {
      accessorKey: 'num_kids',
      header: tx(lang, 'Aile', 'Family'),
      cell: ({ row }) => {
        const r = row.original
        return (
          <div className="flex items-center gap-3">
            <div>
              <p className="text-sm flex items-center gap-1 whitespace-nowrap" style={{ color: C.text }}>
                <Baby size={13} color={r.num_kids ? '#e1a086' : C.faint} /> {r.num_kids ?? 0} {tx(lang, 'çocuk', 'kids')}
              </p>
              {r.num_kids > 0 && r.kids_ages && <p className="text-xs" style={{ color: C.muted }}>{tx(lang, 'Yaş', 'Age')}: {formatChildAges(r.kids_ages, lang)}</p>}
            </div>
            <Lamp icon={DoorClosed} on={!!r.private_room} color="#0EA5E9" label={r.private_room ? L.privateRoom : L.noPrivateRoom} />
          </div>
        )
      },
    },
    {
      accessorKey: 'source',
      header: L.source,
      filterFn: 'equals',
      cell: ({ row }) => <span className="text-xs" style={{ color: C.text }}>{showName(row.original.source, lookups.sources, lang)}</span>,
    },
    {
      id: 'requests',
      header: tx(lang, 'Talep', 'Order'),
      accessorFn: r => r.requests.filter(isOpenRequest).length,
      cell: ({ row }) => {
        const open = row.original.requests.filter(isOpenRequest)
        const latest = open[0] ?? row.original.requests[0]
        if (!latest) return <span className="text-xs" style={{ color: C.faint }}>—</span>
        return (
          <div className="flex items-start gap-2">
            <StageProgress stages={lookups.requestStages} current={latest.stage} lost={REQ_LOST} lang={lang} compact />
            {open.length > 1 && (
              <Tip label={tx(lang, `${open.length} açık talep`, `${open.length} open requests`)}>
                <span className="text-[11px] font-bold px-1.5 rounded-full" style={{ background: TINT.requests, color: '#87bac8' }}>
                  <ClipboardList size={10} className="inline -mt-0.5" /> {open.length}
                </span>
              </Tip>
            )}
          </div>
        )
      },
    },
    {
      id: 'placements',
      header: tx(lang, 'Yerleşme', 'Placed'),
      accessorFn: r => r.matches.filter(m => m.is_active).length,
      cell: ({ row }) => {
        const active = row.original.matches.filter(m => m.is_active).length
        const past = row.original.matches.length - active
        if (!row.original.matches.length) return <span className="text-xs" style={{ color: C.faint }}>—</span>
        return (
          <Tip label={tx(lang, `${active} aktif · ${past} geçmiş`, `${active} active · ${past} past`)}>
            <span className="flex items-center gap-1 text-sm font-semibold" style={{ color: active ? C.green : C.muted }}>
              <UserCheck size={14} /> {active}
              {past > 0 && <span className="text-xs font-normal" style={{ color: C.muted }}>+{past}</span>}
            </span>
          </Tip>
        )
      },
    },
    {
      accessorKey: 'rank',
      header: L.rank,
      cell: ({ row }) => <Stars value={row.original.rank} />,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex gap-1 justify-end items-center" onClick={e => e.stopPropagation()}>
          <NotesTip notes={row.original.notes} />
          <button onClick={() => { setEditingEmployer(row.original); setShowModal(true) }}
            className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors" title={tx(lang, 'Düzenle', 'Edit')}>
            <Pencil size={15} color="var(--muted2)" />
          </button>
          {isAdmin && (
            <button onClick={() => handleDelete(row.original.id)}
              className="p-1.5 rounded-lg hover:bg-red-50 transition-colors" title={tx(lang, 'Sil', 'Delete')}>
              <Trash2 size={15} color={C.red} />
            </button>
          )}
        </div>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [lookups, lang, isAdmin, agentNames])

  // Bir işverenin açık taleplerinin aşamaları ve hizmetleri (yoksa son talebinki)
  const stagesOf = (r: Row) => { const o = r.requests.filter(isOpenRequest); return (o.length ? o : r.requests.slice(0, 1)).map(q => q.stage ?? 'Yeni Talep') }
  const servicesOf = (r: Row) => r.requests.map(q => q.service).filter(Boolean) as string[]
  const passes = (r: Row, skip?: keyof typeof f | 'status') =>
    (skip === 'status' || !status || STATUS_TEST[status](r)) &&
    (skip === 'city' || !f.city || r.city === f.city) &&
    (skip === 'district' || !f.district || r.district === f.district) &&
    (skip === 'country' || !f.country || r.country === f.country) &&
    (skip === 'source' || !f.source || r.source === f.source) &&
    (skip === 'stage' || !f.stage || stagesOf(r).includes(f.stage)) &&
    (skip === 'service' || !f.service || servicesOf(r).includes(f.service)) &&
    (skip === 'agent' || !f.agent || String(r.agent_id ?? '') === f.agent)
  const filtered = useMemo(() => rows.filter(r => passes(r)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, status, f])

  // Seçenekler: diğer süzgeçlere uyan işverenlerde geçen değerler, yanında kaç tane
  const optionsFor = (k: keyof typeof f, values: (r: Row) => (string | null | undefined)[], label: (v: string) => string, order?: string[]) => {
    const counts = new Map<string, number>()
    for (const r of rows) if (passes(r, k)) for (const v of new Set(values(r))) if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
    const list: ComboOption[] = [...counts].map(([value, count]) => ({ value, label: label(value), count }))
    return order ? list.sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value)) : list.sort((a, b) => a.label.localeCompare(b.label, 'tr'))
  }
  const statusCount = (k: Exclude<Status, ''>) => rows.filter(r => passes(r, 'status') && STATUS_TEST[k](r)).length

  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting, columnFilters, globalFilter },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  })

  const inputStyle = { background: C.bg, border: `1px solid ${C.border}`, color: C.text }

  return (
    <div>

      <div className="bg-white rounded-2xl px-4 py-3 mb-3 flex flex-wrap items-center gap-2" style={{ border: '1px solid var(--line)' }}>
        <h2 className="text-lg font-bold whitespace-nowrap" style={{ color: 'var(--tx)' }}>
          {L.title} <span className="text-sm font-semibold" style={{ color: 'var(--muted)' }}>({anyFilter || globalFilter ? `${table.getFilteredRowModel().rows.length} / ${rows.length}` : rows.length})</span>
        </h2>
        <span className="order-1 ml-auto hidden sm:flex items-center pl-4 pr-2" aria-hidden="true"><span className="w-px h-7" style={{ background: C.border }} /></span>
        <button
          onClick={() => { setEditingEmployer(null); setShowModal(true) }}
          className="order-1 ml-auto sm:ml-0 flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-medium hover:opacity-90"
          style={{ background: C.brand }}>
          <Plus size={16} /> {L.addNew}
        </button>
        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-52">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={globalFilter} onChange={e => setGlobalFilter(e.target.value)} placeholder={L.search}
            className="w-full pl-9 pr-8 py-2 rounded-lg text-sm outline-none" style={inputStyle} />
          {globalFilter && (
            <button type="button" onClick={() => setGlobalFilter('')} aria-label="Temizle"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100">
              <X size={14} />
            </button>
          )}
        </div>
        {/* Yazarak aranan süzgeçler */}
        <div className="flex flex-wrap items-center gap-1.5">
        <FilterCombo label={tx(lang, 'Aşama', 'Stage')} value={f.stage} onChange={v => setFilter('stage', v)} width="w-20"
          options={optionsFor('stage', stagesOf, v => showName(v, lookups.requestStages, lang), lookups.requestStages.map(x => x.name))} />
        <FilterCombo label={tx(lang, 'Hizmet', 'Service')} value={f.service} onChange={v => setFilter('service', v)} width="w-20"
          options={optionsFor('service', servicesOf, v => showName(v, lookups.services, lang))} />
        <FilterCombo label={tx(lang, 'Ülke', 'Country')} value={f.country} onChange={v => setFilter('country', v)} width="w-[4.5rem]"
          options={optionsFor('country', r => [r.country], v => showName(v, lookups.countries, lang))} />
        <FilterCombo label={tx(lang, 'Şehir', 'City')} value={f.city} onChange={v => setFilter('city', v)} width="w-[4.5rem]"
          options={optionsFor('city', r => [r.city], v => showName(v, lookups.cities, lang))} />
        <FilterCombo label={tx(lang, 'İlçe', 'District')} value={f.district} onChange={v => setFilter('district', v)} width="w-[4.5rem]"
          options={optionsFor('district', r => [r.district], v => v)} />
        <FilterCombo label={tx(lang, 'Kaynak', 'Source')} value={f.source} onChange={v => setFilter('source', v)} width="w-[4.5rem]"
          options={optionsFor('source', r => [r.source], v => showName(v, lookups.sources, lang))} />
        <FilterCombo label={tx(lang, 'Aracı', 'Agent')} value={f.agent} onChange={v => setFilter('agent', v)} width="w-[4.5rem]"
          options={optionsFor('agent', r => [r.agent_id != null ? String(r.agent_id) : null], v => agentNames.get(v) ?? '#' + v)} />
        </div>
        {/* Durum düğmeleri */}
        <div className="order-3 basis-full flex flex-wrap items-center gap-1.5">
          {([
            ['open', tx(lang, 'Açık talep', 'Open order'), '#87bac8'],
            ['noCandidate', tx(lang, 'Aday sunulmadı', 'No candidates yet'), '#ee9393'],
            ['inProgress', tx(lang, 'Süreç Devam', 'In progress'), '#be9df6'],
            ['placed', tx(lang, 'Yerleşti (aktif)', 'Placed (active)'), '#8bd1a5'],
            ['replacement', tx(lang, 'Değişim talebi', 'Replacement'), '#ed93bb'],
            ['pastPlaced', tx(lang, 'Eski yerleşme', 'Past placement'), 'var(--muted2)'],
            ['noRequest', tx(lang, 'Talebi yok', 'No order'), 'var(--muted)'],
            ['won', tx(lang, 'Kazanıldı', 'Closed Won'), '#8bd1a5'],
            ['lost', tx(lang, 'Kaybedildi', 'Closed Lost'), '#e0a3a5'],
            ['yellow', tx(lang, 'Sarı kart', 'Yellow card'), '#d0b183'],
            ['blacklist', tx(lang, 'Kara liste', 'Blacklist'), '#f7a2a2'],
          ] as [Exclude<Status, ''>, string, string][]).map(([k, label, color]) => (
            <FilterChip key={k} tag={k === 'blacklist' ? BLACK_TAG : k === 'yellow' ? YELLOW_TAG : undefined} on={status === k} label={label} color={color} count={statusCount(k)}
              onClick={() => setStatus(status === k ? '' : k)} />
          ))}
        </div>
      </div>

      <div>
        <div className="overflow-x-auto overflow-y-hidden">
          {loading ? (
            <div className="p-12 text-center text-gray-400">{L.loading}</div>
          ) : (
            <>
              <table className="row-cards w-full hidden md:table">
                <thead>
                  {table.getHeaderGroups().map(hg => (
                    <tr key={hg.id} style={{ background: TINT.employers, borderBottom: `1px solid ${C.border}` }}>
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
                    <tr><td colSpan={columns.length} className="p-12 text-center text-gray-400">{L.notFound}</td></tr>
                  ) : (
                    table.getRowModel().rows.map(row => (
                      <tr key={row.id}
                        className="cursor-pointer"
                        onClick={() => router.push(`/dashboard/employers/${row.original.id}`)}
                        style={{ '--row-card': employerRowBackground(row.original) } as React.CSSProperties}>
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
              <MobileCards boxed summary={['city', 'num_kids', 'requests']} hide={['source']} table={table} mainId="full_name" onRowClick={row => router.push(`/dashboard/employers/${row.original.id}`)} rowBackground={row => employerRowBackground(row.original)} empty={L.notFound} />

              <div className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">{L.pageSize}:</span>
                  <select value={table.getState().pagination.pageSize} onChange={e => table.setPageSize(Number(e.target.value))}
                    className="px-2 py-1 rounded text-xs outline-none" style={inputStyle}>
                    {[10, 25, 50].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <span className="text-xs text-gray-500">{table.getFilteredRowModel().rows.length} {L.results}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">{table.getState().pagination.pageIndex + 1} / {table.getPageCount()}</span>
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

      {showModal && (
        <EmployerModal
          employer={editingEmployer}
          lookups={lookups}
          onClose={() => setShowModal(false)}
          onSave={() => { setShowModal(false); fetchEmployers() }}
        />
      )}
    </div>
  )
}
