'use client'

import { useEffect, useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import {
  useReactTable,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
  type ColumnFiltersState,
} from '@tanstack/react-table'
import {
  Plus, Search, ChevronUp, ChevronDown, ChevronsUpDown,
  ChevronLeft, ChevronRight, Pencil, Trash2,
  Star, Cigarette, Wine, Waves, Sparkles, FolderOpen, PawPrint, ArrowRightFromLine, X } from 'lucide-react'

import { useLang } from '@/lib/LangContext'
import { showName, getLabels } from '@/lib/i18n'
import { Initials, BLACK_TAG, YELLOW_TAG, BlacklistMark, YellowCardMark, C, TINT, tx, LegalDot, StageProgress, CAND_LOST, ReferringAgentBadge, DateTimeCell, NotesTip } from '@/components/ui'
import { askConfirm } from '@/components/Dialogs'
import { countryFromNationality } from '@/lib/candidate-origin'
import { CandidateModal, type Candidate } from '@/components/CandidateForm'
import { ContactLine } from '@/components/ContactLine'
import { MobileCards } from '@/components/MobileCards'
import { FilterCombo, FilterChip, type ComboOption } from '@/components/FilterCombo'

type MatchLite = { candidate_id: number | null; is_active: boolean | null; replacement_requested: boolean | null }
/** Kaynağı girilmemiş adaylar; anasayfa bu süzgeçle açar (#kaynak-yok) */
const NO_SOURCE = '-'
type CStatus = '' | 'placed' | 'replacement' | 'past' | 'never' | 'yellow' | 'blacklist'



export default function CandidatesPage() {
  const router = useRouter()
  const { lang, isAdmin } = useLang()
  const labels = getLabels(lang)
  const L = { ...labels, ...labels.candidates }

  const supabase = createClient()
  const { lookups, legalColor } = useLookups()
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [agents, setAgents] = useState<{ id: number; full_name: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [sorting, setSorting] = useState<SortingState>([{ id: 'id', desc: true }])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [globalFilter, setGlobalFilter] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingCandidate, setEditingCandidate] = useState<Candidate | null>(null)
  const [matches, setMatches] = useState<MatchLite[]>([])
  const [status, setStatus] = useState<CStatus>('')
  const EMPTY = { nationality: '', availability: '', legal: '', skill: '', work: '', country: '', city: '', district: '', religion: '', language: '', agent: '', source: '' }
  const [f, setF] = useState(EMPTY)
  const setFilter = (k: keyof typeof EMPTY, v: string) => setF(x => ({ ...x, [k]: v }))
  const anyFilter = !!status || Object.values(f).some(Boolean)

  const agentNames = useMemo(() => new Map(agents.map(agent => [String(agent.id), agent.full_name])), [agents])


  useEffect(() => {
    fetchCandidates()
    if (window.location.hash === '#kaynak-yok') setF(x => ({ ...x, source: NO_SOURCE }))
  }, [])

  const fetchCandidates = async () => {
    setLoading(true)
    const [candidateResult, agentResult, matchResult] = await Promise.all([
      supabase.from('candidates').select('*')
        .order('created_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false }),
      supabase.from('agents').select('id, full_name').order('full_name'),
      supabase.from('matches').select('candidate_id, is_active, replacement_requested'),
    ])
    if (candidateResult.data) setCandidates(candidateResult.data)
    if (agentResult.data) setAgents(agentResult.data)
    if (matchResult.data) setMatches(matchResult.data as MatchLite[])
    setLoading(false)
  }

  const handleDelete = async (id: number) => {
    if (!await askConfirm('Bu adayı silmek istediğinizden emin misiniz?')) return
    await supabase.from('candidates').delete().eq('id', id)
    fetchCandidates()
  }

  const columns = useMemo<ColumnDef<Candidate>[]>(() => [
    {
      accessorKey: 'id',
      header: 'ID',
      sortingFn: (a, b) => {
        const dateA = a.original.created_at ? Date.parse(a.original.created_at) : -Infinity
        const dateB = b.original.created_at ? Date.parse(b.original.created_at) : -Infinity
        return (dateA - dateB) || (a.original.id - b.original.id)
      },
      cell: ({ getValue }) => (
        <span className="text-xs font-mono cursor-default" style={{ color: 'var(--muted)' }}>#{getValue() as number}</span>
      ),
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
      sortingFn: (a, b) => a.original.full_name.localeCompare(b.original.full_name, lang === 'en' ? 'en' : 'tr'),
      header: L.fullName,
      cell: ({ row }) => (
        <div className="flex items-start gap-2">
          <Initials name={row.original.full_name} tone={row.original.blacklist ? 'red' : 'green'} />
          {row.original.blacklist ? <BlacklistMark on lang={lang} size={12} /> : row.original.yellow_card && <YellowCardMark lang={lang} size={12} />}
          <div className="min-w-0 md:max-w-[7.75rem]">
            <p className="text-sm font-medium leading-tight break-words" style={{ color: 'var(--tx)' }}>{row.original.full_name}</p>
            <ContactLine phone={row.original.phone} whatsapp={row.original.whatsapp_phone} email={row.original.email} lang={lang} />
          </div>
        </div>
      ),
    },
    {
      id: 'nationality',
      accessorFn: row => row.origin_country || countryFromNationality(row.nationality) || '',
      header: lang === 'en' ? 'Origin' : 'Orj. Ülke',
      filterFn: 'equals',
      cell: ({ row }) => (
        <div>
          <p className="text-xs font-medium" style={{ color: 'var(--tx)' }}>
            {showName(row.original.origin_country || countryFromNationality(row.original.nationality) || '', lookups.countries, lang)}
          </p>
          {row.original.origin_city && (
            <p className="text-xs" style={{ color: '#57b9b1' }}>
              {showName(row.original.origin_city, lookups.cities, lang)}
            </p>
          )}

        </div>
      ),
    },
    {
      id: 'location',
      accessorFn: row => row.current_city ?? '',
      header: tx(lang, 'Nerede', 'Where'),
      cell: ({ row }) => (
        <div>
          <p className="text-sm" style={{ color: 'var(--tx)' }}>
            {showName(row.original.current_country, lookups.countries, lang)}
          </p>
          {(row.original.current_city || row.original.current_district) && (
            <p className="text-xs" style={{ color: '#deb7ad' }}>
              {[row.original.current_city && showName(row.original.current_city, lookups.cities, lang), row.original.current_district].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      ),
    },

    {
      id: 'details',
      accessorFn: row => row.work_type ?? '',
      header: L.details,
      cell: ({ row }) => {
        const r = row.original
        const workType = showName(r.work_type, lookups.workTypes, lang)
        const religion = showName(r.religion, lookups.religions, lang)
        return (
          <div className="md:max-w-20">
            {workType && (
              <p className="text-xs font-medium" style={{ color: 'var(--tx)' }}>{workType}</p>
            )}
            <p className="text-xs" style={{ color: 'var(--muted)' }}>
              {[
                r.birth_date ? `${new Date().getFullYear() - new Date(r.birth_date).getFullYear()} ${lang === 'en' ? 'yo' : 'yaş'}` : null,
                r.num_children != null ? `${r.num_children} ${lang === 'en' ? 'kids' : 'çocuk'}${r.num_children > 0 && r.children_ages ? ` (${r.children_ages})` : ''}` : null,
              ].filter(Boolean).join(', ') || '—'}
            </p>
            {religion && <p className="text-xs" style={{ color: 'var(--muted)' }}>{religion}</p>}
          </div>
        )
      },
    },
    {
      accessorKey: 'skills',
      header: tx(lang, 'Hizmet', 'Service'),
      cell: ({ getValue }) => {
        const skills = (getValue() as string[]) ?? []
        if (!skills.length) return <span style={{ color: C.faint }}>—</span>
        const names = [...new Set(skills)].map(skill => showName(skill, lookups.services, lang))
        return <p className="min-w-[110px] max-w-64 text-xs leading-snug md:line-clamp-4" style={{ color: C.text }} title={names.join(', ')}>{names.join(', ')}</p>
      },
    },
    {
      accessorKey: 'legal_status',
      header: L.legal,
      cell: ({ getValue }) => {
        const v = String(getValue() ?? '')
        if (!v) return <span style={{ color: C.faint }}>—</span>
        return (
          <span className="inline-flex items-start gap-1.5 text-xs leading-tight max-w-20" style={{ color: C.text }}>
            <LegalDot color={legalColor(v)} label={showName(v, lookups.legalStatus, lang)} />
            {showName(v, lookups.legalStatus, lang)}
          </span>
        )
      },
      filterFn: 'equals',
    },
    {
      accessorKey: 'availability',
      header: L.status,
      cell: ({ row }) => <StageProgress stages={lookups.availability} current={row.original.availability} lost={CAND_LOST} lang={lang} compact />,
      filterFn: 'equals',
    },
    {
      accessorKey: 'expected_salary',
      header: L.expectedSalary,
      cell: ({ row }) => (
        <span className="text-xs" style={{ color: 'var(--tx)' }}>
          {row.original.expected_salary ? `${Number(row.original.expected_salary).toLocaleString('tr-TR')} ${row.original.salary_currency}` : '—'}
        </span>
      ),
    },
    {
      id: 'traits',
      header: L.features,
      cell: ({ row }) => (
        <div className="grid grid-cols-3 gap-3 w-max">
          {[
            { icon: Waves, val: row.original.can_swim, label: row.original.can_swim ? L.canSwim : L.cannotSwim, color: '#9dc1fb' },
            { icon: Cigarette, val: row.original.smokes, label: row.original.smokes ? L.smokes : L.notSmokes, color: '#F59E0B' },
            { icon: Wine, val: row.original.drinks, label: row.original.drinks ? L.drinks : L.notDrinks, color: '#c5aefb' },
            { icon: Sparkles, val: row.original.tattoo, label: row.original.tattoo ? L.hasTattoo : L.noTattoo, color: '#f7a2a2' },
            { icon: PawPrint, val: row.original.pet_ok, label: row.original.pet_ok ? L.petOk : L.petNotOk, color: '#10B981' },
            { icon: ArrowRightFromLine, val: row.original.ok_to_relocate, label: row.original.ok_to_relocate ? L.okToRelocate : L.notOkToRelocate, color: '#10B981' },
          ].map(({ icon: Icon, val, label, color }) => (
            <div key={label} className="relative group">
              <Icon size={15} color={val ? color : 'var(--line)'} />
              <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-10 px-2 py-1 rounded-lg shadow-lg text-xs whitespace-nowrap invisible group-hover:visible"
                style={{ background: '#1F2937', color: '#fff' }}>
                {label}
                <div className="absolute bottom-[-4px] left-1/2 -translate-x-1/2 w-2 h-2 rotate-45" style={{ background: '#1F2937' }} />
              </div>
            </div>
          ))}
        </div>
      ),
    },
    {
      id: 'referringAgent',
      accessorFn: row => row.agent_id == null ? '' : String(row.agent_id),
      filterFn: 'equals',
      enableGlobalFilter: false,
    },
    {
      accessorKey: 'rank',
      header: L.rank,
      cell: ({ getValue }) => {
        return (
          <div>
            <div className="flex gap-0.5">
              {[1, 2, 3, 4, 5].map(i => (
                <Star key={i} size={12}
                  fill={i <= Number(getValue() ?? 0) ? 'var(--brand)' : 'none'}
                  color={i <= Number(getValue() ?? 0) ? 'var(--brand)' : 'rgba(255,255,255,0.22)'} />
              ))}
            </div>
          </div>
        )
      },
    },

    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="grid grid-cols-2 justify-items-center w-max ml-auto" onClick={e => e.stopPropagation()}>

          {/* Notlar */}
          <NotesTip notes={row.original.notes} />

          {/* Belgeler */}
          {row.original.documents_url ? (
            <a href={row.original.documents_url} target="_blank" rel="noreferrer"
              className="p-1.5 rounded-lg hover:bg-orange-50 transition-colors" title="Belgeler">
              <FolderOpen size={15} color="#6ee27e" />
            </a>
          ) : (
            <span className="p-1.5"><FolderOpen size={15} color="var(--line)" /></span>
          )}
          {/* Edit */}
          <button
            onClick={() => { setEditingCandidate(row.original); setShowModal(true) }}
            className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
            title="Düzenle">
            <Pencil size={15} color="var(--muted2)" />
          </button>

          {/* Sil */}
          {isAdmin && (
            <button
              onClick={() => handleDelete(row.original.id)}
              className="p-1.5 rounded-lg hover:bg-red-50 transition-colors"
              title="Sil">
              <Trash2 size={15} color="#f7a2a2" />
            </button>
          )}

        </div>
      ),
    },

  ], [lookups, lang, isAdmin, legalColor, agentNames])

  // Adayın yerleşmeleri
  const byCand = useMemo(() => {
    const m = new Map<number, MatchLite[]>()
    for (const x of matches) if (x.candidate_id != null) m.set(x.candidate_id, [...(m.get(x.candidate_id) ?? []), x])
    return m
  }, [matches])
  const STATUS_TEST: Record<Exclude<CStatus, ''>, (c: Candidate) => boolean> = {
    placed: c => (byCand.get(c.id) ?? []).some(m => m.is_active),
    replacement: c => (byCand.get(c.id) ?? []).some(m => m.is_active && m.replacement_requested),
    past: c => { const ms = byCand.get(c.id) ?? []; return ms.length > 0 && !ms.some(m => m.is_active) },
    never: c => !(byCand.get(c.id) ?? []).length,
    yellow: c => !!c.yellow_card && !c.blacklist,
    blacklist: c => !!c.blacklist,
  }
  const VALUES: Record<keyof typeof EMPTY, (c: Candidate) => (string | null | undefined)[]> = {
    nationality: c => [c.nationality], availability: c => [c.availability], legal: c => [c.legal_status],
    skill: c => c.skills ?? [], work: c => [c.work_type], country: c => [c.current_country], city: c => [c.current_city], district: c => [c.current_district], religion: c => [c.religion],
    language: c => c.languages ?? [], agent: c => [c.agent_id != null ? String(c.agent_id) : null], source: c => [c.source?.trim() || NO_SOURCE],
  }
  const passes = (c: Candidate, skip?: keyof typeof EMPTY | 'status') =>
    (skip === 'status' || !status || STATUS_TEST[status](c)) &&
    (Object.keys(EMPTY) as (keyof typeof EMPTY)[]).every(k => k === skip || !f[k] || VALUES[k](c).includes(f[k]))
  const filtered = useMemo(() => candidates.filter(c => passes(c)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [candidates, status, f, byCand])
  const optionsFor = (k: keyof typeof EMPTY, label: (v: string) => string) => {
    const counts = new Map<string, number>()
    for (const c of candidates) if (passes(c, k)) for (const v of new Set(VALUES[k](c))) if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
    return [...counts].map(([value, count]) => ({ value, label: label(value), count }) as ComboOption).sort((a, b) => a.label.localeCompare(b.label, 'tr'))
  }
  const statusCount = (k: Exclude<CStatus, ''>) => candidates.filter(c => passes(c, 'status') && STATUS_TEST[k](c)).length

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
    initialState: {
      pagination: { pageSize: 25 },
      columnVisibility: { referringAgent: false },
    },

  })

  return (
    <div>

      <div className="bg-white rounded-2xl px-4 py-3 mb-3 flex flex-wrap items-center gap-2" style={{ border: '1px solid var(--line)' }}>
        <h2 className="text-lg font-bold whitespace-nowrap" style={{ color: 'var(--tx)' }}>
          {L.title} <span className="text-sm font-semibold" style={{ color: 'var(--muted)' }}>({anyFilter || globalFilter ? `${table.getFilteredRowModel().rows.length} / ${candidates.length}` : candidates.length})</span>
        </h2>
        <span className="order-1 ml-auto hidden sm:flex items-center pl-4 pr-2" aria-hidden="true"><span className="w-px h-7" style={{ background: C.border }} /></span>
        <button
          onClick={() => { setEditingCandidate(null); setShowModal(true) }}
          className="order-1 ml-auto sm:ml-0 flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-medium hover:opacity-90"
          style={{ background: 'var(--brand)' }}>
          <Plus size={16} /> {L.addNew}
        </button>
        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-32">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={globalFilter}
            onChange={e => setGlobalFilter(e.target.value)}
            placeholder={L.search}
            className="w-full pl-9 pr-8 py-2 rounded-lg text-sm outline-none"
            style={{ background: 'var(--bg2)', border: '1px solid var(--line)', color: 'var(--tx)' }}
          />
          {globalFilter && (
            <button type="button" onClick={() => setGlobalFilter('')} aria-label="Temizle"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100">
              <X size={14} />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['placed', tx(lang, 'Çalışıyor (aktif)', 'Working (active)'), '#8bd1a5'],
            ['replacement', tx(lang, 'Değişim talebi', 'Replacement'), '#ed93bb'],
            ['past', tx(lang, 'Eskiden çalıştı', 'Worked before'), 'var(--muted2)'],
            ['never', tx(lang, 'Hiç yerleşmedi', 'Never placed'), '#87bac8'],
            ['yellow', tx(lang, 'Sarı kart', 'Yellow card'), '#ead9a0'],
            ['blacklist', tx(lang, 'Kara liste', 'Blacklist'), '#f7a2a2'],
          ] as [Exclude<CStatus, ''>, string, string][]).map(([k, label, color]) => (
            <FilterChip key={k} tag={k === 'blacklist' ? BLACK_TAG : k === 'yellow' ? YELLOW_TAG : undefined} on={status === k} label={label} color={color} count={statusCount(k)}
              onClick={() => setStatus(status === k ? '' : k)} />
          ))}
        </div>
        <div className="order-last basis-full flex flex-wrap items-center gap-1.5">
          <FilterCombo label={tx(lang, 'Uyruk', 'Nationality')} value={f.nationality} onChange={v => setFilter('nationality', v)} width="w-[5.5rem]"
            options={optionsFor('nationality', v => showName(v, lookups.countries, lang))} />
          <FilterCombo label={tx(lang, 'Durum', 'Status')} value={f.availability} onChange={v => setFilter('availability', v)} width="w-[5.5rem]"
            options={optionsFor('availability', v => showName(v, lookups.availability, lang))} />
          <FilterCombo label={tx(lang, 'Yasal', 'Legal')} value={f.legal} onChange={v => setFilter('legal', v)} width="w-[5.5rem]"
            options={optionsFor('legal', v => showName(v, lookups.legalStatus, lang))} />
          <FilterCombo label={tx(lang, 'Hizmet', 'Service')} value={f.skill} onChange={v => setFilter('skill', v)} width="w-24"
            options={optionsFor('skill', v => showName(v, lookups.services, lang))} />
          <FilterCombo label={tx(lang, 'Çalışma şekli', 'Work type')} value={f.work} onChange={v => setFilter('work', v)} width="w-28"
            options={optionsFor('work', v => showName(v, lookups.workTypes, lang))} />
          <FilterCombo label={tx(lang, 'Ülke', 'Country')} value={f.country} onChange={v => setFilter('country', v)} width="w-[5.5rem]"
            options={optionsFor('country', v => showName(v, lookups.countries, lang))} />
          <FilterCombo label={tx(lang, 'Şehir', 'City')} value={f.city} onChange={v => setFilter('city', v)} width="w-[5.5rem]"
            options={optionsFor('city', v => showName(v, lookups.cities, lang))} />
          <FilterCombo label={tx(lang, 'İlçe', 'District')} value={f.district} onChange={v => setFilter('district', v)} width="w-[5.5rem]"
            options={optionsFor('district', v => v)} />
          <FilterCombo label={tx(lang, 'Din', 'Religion')} value={f.religion} onChange={v => setFilter('religion', v)} width="w-[5.5rem]"
            options={optionsFor('religion', v => v)} />
          <FilterCombo label={tx(lang, 'Dil', 'Language')} value={f.language} onChange={v => setFilter('language', v)} width="w-[5.5rem]"
            options={optionsFor('language', v => v)} />
          <FilterCombo label={tx(lang, 'Aracı', 'Agent')} value={f.agent} onChange={v => setFilter('agent', v)} width="w-[5.5rem]"
            options={optionsFor('agent', v => agents.find(a => String(a.id) === v)?.full_name ?? '#' + v)} />
          <FilterCombo label={tx(lang, 'Kaynak', 'Source')} value={f.source} onChange={v => setFilter('source', v)} width="w-[5.5rem]"
            options={optionsFor('source', v => (v === NO_SOURCE ? tx(lang, 'Girilmemiş', 'Not entered') : showName(v, lookups.sources, lang)))} />
        </div>
      </div>

      <div>
        <div className="overflow-x-auto overflow-y-hidden">
          {loading ? (
            <div className="p-12 text-center text-gray-400">{labels.loading}</div>
          ) : (
            <>
              <table className="row-cards w-full hidden md:table">
                <thead>
                  {table.getHeaderGroups().map(hg => (
                    <tr key={hg.id} style={{ background: 'rgba(215,245,238,0.13)', borderBottom: '1px solid var(--line)' }}>
                      {hg.headers.map(header => (
                        <th key={header.id} className="text-left px-1.5 py-3">
                          {header.isPlaceholder ? null : (
                            <div
                              className={`flex items-center gap-1 text-xs font-semibold tracking-wide select-none ${header.column.getCanSort() ? 'cursor-pointer' : ''}`}
                              style={{ color: '#61473d' }}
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
                    <tr>
                      <td colSpan={table.getVisibleLeafColumns().length} className="p-12 text-center text-gray-400">
                        {L.notFound}
                      </td>
                    </tr>
                  ) : (
                    table.getRowModel().rows.map(row => (
                      <tr key={row.id}
                        className={`cursor-pointer ${row.original.blacklist ? 'row-blacklist' : ''}`}
                        style={!row.original.blacklist && row.original.yellow_card ? { '--row-card': TINT.yellowCard } as React.CSSProperties : undefined}
                        onClick={() => router.push(`/dashboard/candidates/${row.original.id}`)}>
                        {row.getVisibleCells().map(cell => (
                          <td key={cell.id} className="px-1.5 py-3">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              {/* Telefonda kart görünümü */}
              <MobileCards boxed summary={['nationality', 'location', 'details', 'availability']} table={table} mainId="full_name" onRowClick={row => router.push(`/dashboard/candidates/${row.original.id}`)} rowBackground={row => row.original.blacklist ? 'rgba(255,245,245,0.13)' : row.original.yellow_card ? TINT.yellowCard : undefined} empty={L.notFound} />

              <div className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">{labels.pageSize}:</span>
                  <select
                    value={table.getState().pagination.pageSize}
                    onChange={e => table.setPageSize(Number(e.target.value))}
                    className="px-2 py-1 rounded text-xs outline-none"
                    style={{ background: 'var(--bg2)', border: '1px solid var(--line)', color: 'var(--tx)' }}>
                    {[10, 25, 50].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <span className="text-xs text-gray-500">{table.getFilteredRowModel().rows.length} {labels.results}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">
                    {table.getState().pagination.pageIndex + 1} / {table.getPageCount()}
                  </span>
                  <button onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}
                    className="p-1 rounded disabled:opacity-30" style={{ color: 'var(--tx)' }}>
                    <ChevronLeft size={16} />
                  </button>
                  <button onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}
                    className="p-1 rounded disabled:opacity-30" style={{ color: 'var(--tx)' }}>
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {showModal && (
        <CandidateModal
          candidate={editingCandidate}
          lookups={lookups}
          onClose={() => setShowModal(false)}
          onSave={() => { setShowModal(false); fetchCandidates() }}
        />
      )}
    </div>
  )
}

/** Telefon ve WhatsApp: yazı yerine simge, tıklayınca arar ya da WhatsApp'ı açar. */
