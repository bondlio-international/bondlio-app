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
  ChevronLeft, ChevronRight, Pencil, Trash2, AlertCircle,
  Star, Cigarette, Wine, Waves, Sparkles, FolderOpen, Info, PawPrint, ArrowRightFromLine, UserRound, Phone, X } from 'lucide-react'
import { WhatsAppIcon } from '@/components/WhatsAppIcon'

import { useLang } from '@/lib/LangContext'
import { showName, getLabels } from '@/lib/i18n'
import { C, tx, LegalDot, StageProgress, CAND_LOST, ReferringAgentBadge, DateTimeCell } from '@/components/ui'
import { askConfirm } from '@/components/Dialogs'
import { countryFromNationality } from '@/lib/candidate-origin'
import { CandidateModal, type Candidate } from '@/components/CandidateForm'
import { MobileCards } from '@/components/MobileCards'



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
  const [nationalityFilter, setNationalityFilter] = useState('')
  const [availabilityFilter, setAvailabilityFilter] = useState('')
  const [legalFilter, setLegalFilter] = useState('')

  const agentNames = useMemo(() => new Map(agents.map(agent => [String(agent.id), agent.full_name])), [agents])
  const assignedAgentIds = new Set(candidates.map(candidate => String(candidate.agent_id)))


  useEffect(() => { fetchCandidates() }, [])

  const fetchCandidates = async () => {
    setLoading(true)
    const [candidateResult, agentResult] = await Promise.all([
      supabase.from('candidates').select('*')
        .order('created_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false }),
      supabase.from('agents').select('id, full_name').order('full_name'),
    ])
    if (candidateResult.data) setCandidates(candidateResult.data)
    if (agentResult.data) setAgents(agentResult.data)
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
        <span className="text-xs font-mono cursor-default" style={{ color: '#9CA3AF' }}>#{getValue() as number}</span>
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
        <div className="flex items-center gap-2">
          {row.original.blacklist && <AlertCircle size={13} color="#EF4444" />}
          <div className="min-w-0 max-w-40">
            <p className="text-sm font-medium leading-tight whitespace-nowrap" style={{ color: '#4A4A4A' }}>{row.original.full_name}</p>
            <ContactLine phone={row.original.phone} whatsapp={row.original.whatsapp_phone} lang={lang} />
            {row.original.email && <p className="text-xs truncate" title={row.original.email} style={{ color: '#9CA3AF' }}>{row.original.email}</p>}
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
          <p className="text-xs font-medium" style={{ color: '#4A4A4A' }}>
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
          <p className="text-sm" style={{ color: '#4A4A4A' }}>
            {showName(row.original.current_country, lookups.countries, lang)}
          </p>
          {(row.original.current_city || row.original.current_district) && (
            <p className="text-xs" style={{ color: '#bd6f5b' }}>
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
          <div className="max-w-20">
            {workType && (
              <p className="text-xs font-medium" style={{ color: '#4A4A4A' }}>{workType}</p>
            )}
            <p className="text-xs" style={{ color: '#9CA3AF' }}>
              {[
                r.birth_date ? `${new Date().getFullYear() - new Date(r.birth_date).getFullYear()} ${lang === 'en' ? 'yo' : 'yaş'}` : null,
                r.num_children != null ? `${r.num_children} ${lang === 'en' ? 'kids' : 'çocuk'}${r.num_children > 0 && r.children_ages ? ` (${r.children_ages})` : ''}` : null,
              ].filter(Boolean).join(', ') || '—'}
            </p>
            {religion && <p className="text-xs" style={{ color: '#9CA3AF' }}>{religion}</p>}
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
        return <p className="min-w-[64px] max-w-64 text-xs leading-snug" style={{ color: C.text }}>{names.join(', ')}</p>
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
        <span className="text-xs" style={{ color: '#4A4A4A' }}>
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
            { icon: Waves, val: row.original.can_swim, label: row.original.can_swim ? L.canSwim : L.cannotSwim, color: '#3B82F6' },
            { icon: Cigarette, val: row.original.smokes, label: row.original.smokes ? L.smokes : L.notSmokes, color: '#F59E0B' },
            { icon: Wine, val: row.original.drinks, label: row.original.drinks ? L.drinks : L.notDrinks, color: '#8B5CF6' },
            { icon: Sparkles, val: row.original.tattoo, label: row.original.tattoo ? L.hasTattoo : L.noTattoo, color: '#EF4444' },
            { icon: PawPrint, val: row.original.pet_ok, label: row.original.pet_ok ? L.petOk : L.petNotOk, color: '#10B981' },
            { icon: ArrowRightFromLine, val: row.original.ok_to_relocate, label: row.original.ok_to_relocate ? L.okToRelocate : L.notOkToRelocate, color: '#10B981' },
          ].map(({ icon: Icon, val, label, color }) => (
            <div key={label} className="relative group">
              <Icon size={15} color={val ? color : '#E5E7EB'} />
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
                  fill={i <= Number(getValue() ?? 0) ? '#E8673A' : 'none'}
                  color={i <= Number(getValue() ?? 0) ? '#E8673A' : '#D1D5DB'} />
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
          {row.original.notes ? (
            <div className="relative group">
              <button className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                <Info size={15} color="#4A4A4A" />
              </button>
              <div className="absolute right-0 bottom-8 z-10 w-64 p-3 rounded-xl shadow-lg text-xs invisible group-hover:visible"
                style={{ background: '#1F2937', color: '#fff', lineHeight: '1.5' }}>
                {row.original.notes}
                <div className="absolute bottom-[-6px] right-3 w-3 h-3 rotate-45"
                  style={{ background: '#1F2937' }} />
              </div>
            </div>
          ) : (
            <span className="p-1.5">
              <Info size={15} color="#E5E7EB" />
            </span>
          )}

          {/* Belgeler */}
          {row.original.documents_url ? (
            <a href={row.original.documents_url} target="_blank" rel="noreferrer"
              className="p-1.5 rounded-lg hover:bg-orange-50 transition-colors" title="Belgeler">
              <FolderOpen size={15} color="#6ee27e" />
            </a>
          ) : (
            <span className="p-1.5"><FolderOpen size={15} color="#E5E7EB" /></span>
          )}
          {/* Edit */}
          <button
            onClick={() => { setEditingCandidate(row.original); setShowModal(true) }}
            className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
            title="Düzenle">
            <Pencil size={15} color="#6B7280" />
          </button>

          {/* Sil */}
          {isAdmin && (
            <button
              onClick={() => handleDelete(row.original.id)}
              className="p-1.5 rounded-lg hover:bg-red-50 transition-colors"
              title="Sil">
              <Trash2 size={15} color="#EF4444" />
            </button>
          )}

        </div>
      ),
    },

  ], [lookups, lang, isAdmin, legalColor, agentNames])

  const table = useReactTable({
    data: candidates,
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

      <div className="bg-white rounded-2xl px-4 py-3 mb-3 flex flex-wrap items-center gap-3" style={{ border: '1px solid #ede9e3' }}>
        <h2 className="text-lg font-bold whitespace-nowrap" style={{ color: '#4A4A4A' }}>
          {L.title} <span className="text-sm font-semibold" style={{ color: '#9CA3AF' }}>({candidates.length})</span>
        </h2>
        <button
          onClick={() => { setEditingCandidate(null); setShowModal(true) }}
          className="order-last ml-auto flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-medium hover:opacity-90"
          style={{ background: '#E8673A' }}>
          <Plus size={16} /> {L.addNew}
        </button>
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={globalFilter}
            onChange={e => setGlobalFilter(e.target.value)}
            placeholder={L.search}
            className="w-full pl-9 pr-8 py-2 rounded-lg text-sm outline-none"
            style={{ background: '#F7F6FB', border: '1px solid #ede9e3', color: '#4A4A4A' }}
          />
          {globalFilter && (
            <button type="button" onClick={() => setGlobalFilter('')} aria-label="Temizle"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100">
              <X size={14} />
            </button>
          )}
        </div>
        <select
          value={nationalityFilter}
          onChange={e => {
            setNationalityFilter(e.target.value)
            table.getColumn('nationality')?.setFilterValue(e.target.value || undefined)
          }}
          className="px-3 py-2 rounded-lg text-sm outline-none"
          style={{ background: '#F7F6FB', border: '1px solid #ede9e3', color: '#4A4A4A' }}>
          <option value="">{L.allNationalities}</option>
          {lookups.countries.map(n => (
            <option key={n.id} value={n.name}>{showName(n.name, lookups.countries, lang)}</option>
          ))}
        </select>
        <select
          value={availabilityFilter}
          onChange={e => {
            setAvailabilityFilter(e.target.value)
            table.getColumn('availability')?.setFilterValue(e.target.value || undefined)
          }}
          className="px-3 py-2 rounded-lg text-sm outline-none"
          style={{ background: '#F7F6FB', border: '1px solid #ede9e3', color: '#4A4A4A' }}>
          <option value="">{L.allStatuses}</option>
          {lookups.availability.map(a => (
            <option key={a.id} value={a.name}>{showName(a.name, lookups.availability, lang)}</option>
          ))}
        </select>
        <select
          value={legalFilter}
          onChange={e => {
            setLegalFilter(e.target.value)
            table.getColumn('legal_status')?.setFilterValue(e.target.value || undefined)
          }}
          className="px-3 py-2 rounded-lg text-sm outline-none"
          style={{ background: '#F7F6FB', border: '1px solid #ede9e3', color: '#4A4A4A' }}>
          <option value="">{L.allLegal}</option>
          {lookups.legalStatus.map(l => (
            <option key={l.id} value={l.name}>{showName(l.name, lookups.legalStatus, lang)}</option>
          ))}
        </select>
        <div className="relative min-w-0 max-w-full">
          <UserRound size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden="true" />
          <select
            aria-label={tx(lang, 'Getiren Aracı', 'Referring agent')}
            value={(table.getColumn('referringAgent')?.getFilterValue() as string | undefined) ?? ''}
            onChange={e => table.getColumn('referringAgent')?.setFilterValue(e.target.value || undefined)}
            className="max-w-full rounded-lg py-2 pl-8 pr-3 text-sm outline-none"
            style={{ background: '#F7F6FB', border: '1px solid #ede9e3', color: '#4A4A4A' }}>
            <option value="">{tx(lang, 'Tüm Aracılar', 'All referring agents')}</option>
            {agents.filter(agent => assignedAgentIds.has(String(agent.id))).map(agent => (
              <option key={agent.id} value={agent.id}>{agent.full_name}</option>
            ))}
          </select>
        </div>
        {(globalFilter || columnFilters.length > 0) && (
          <button onClick={() => {
            setGlobalFilter('')
            setColumnFilters([])
            setNationalityFilter('')
            setAvailabilityFilter('')
            setLegalFilter('')
          }}
            className="px-3 py-2 rounded-lg text-sm" style={{ color: '#E8673A' }}>
            {L.clear}
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl overflow-hidden" style={{ border: '1px solid #ede9e3' }}>
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-12 text-center text-gray-400">{labels.loading}</div>
          ) : (
            <>
              <table className="w-full hidden md:table">
                <thead>
                  {table.getHeaderGroups().map(hg => (
                    <tr key={hg.id} style={{ background: '#d7f5ee', borderBottom: '1px solid #ede9e3' }}>
                      {hg.headers.map(header => (
                        <th key={header.id} className="text-left px-2 py-3">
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
                        className="cursor-pointer"
                        onClick={() => router.push(`/dashboard/candidates/${row.original.id}`)}
                        style={{ borderBottom: '1px solid #f3f0eb', background: row.original.blacklist ? '#fff5f5' : undefined }}
                        onMouseEnter={e => e.currentTarget.style.background = '#fffaf8'}
                        onMouseLeave={e => e.currentTarget.style.background = row.original.blacklist ? '#fff5f5' : 'transparent'}>
                        {row.getVisibleCells().map(cell => (
                          <td key={cell.id} className="px-2 py-3">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              {/* Telefonda kart görünümü */}
              <MobileCards table={table} mainId="full_name" onRowClick={row => router.push(`/dashboard/candidates/${row.original.id}`)} rowBackground={row => row.original.blacklist ? '#fff5f5' : undefined} empty={L.notFound} />

              <div className="flex items-center justify-between px-4 py-3" style={{ borderTop: '1px solid #ede9e3' }}>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">{labels.pageSize}:</span>
                  <select
                    value={table.getState().pagination.pageSize}
                    onChange={e => table.setPageSize(Number(e.target.value))}
                    className="px-2 py-1 rounded text-xs outline-none"
                    style={{ background: '#F7F6FB', border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                    {[10, 25, 50].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <span className="text-xs text-gray-500">{table.getFilteredRowModel().rows.length} {labels.results}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">
                    {table.getState().pagination.pageIndex + 1} / {table.getPageCount()}
                  </span>
                  <button onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}
                    className="p-1 rounded disabled:opacity-30" style={{ color: '#4A4A4A' }}>
                    <ChevronLeft size={16} />
                  </button>
                  <button onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}
                    className="p-1 rounded disabled:opacity-30" style={{ color: '#4A4A4A' }}>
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
function ContactLine({ phone, whatsapp, lang }: { phone: string | null; whatsapp: string | null; lang: string }) {
  if (!phone && !whatsapp) return null
  const digits = (v: string | null) => (v ?? '').replace(/\D/g, '').replace(/^00/, '')
  const wa = digits(whatsapp) || digits(phone)
  const sameNumber = !whatsapp || digits(whatsapp) === digits(phone)
  const stop = (e: React.MouseEvent) => e.stopPropagation()
  const link = 'inline-flex items-center gap-1 hover:underline'
  return (
    <div className="text-xs flex flex-col items-start gap-0.5 whitespace-nowrap" style={{ color: '#9CA3AF' }}>
      {phone && (
        <a href={`tel:${phone}`} onClick={stop} className={link} title={lang === 'en' ? 'Call' : 'Ara'}>
          <Phone size={12} color="#3B82F6" /> {phone}
        </a>
      )}
      {wa && (
        <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" onClick={stop} className={link} title="WhatsApp">
          <WhatsAppIcon size={12} /> {sameNumber ? (phone ?? whatsapp) : whatsapp}
        </a>
      )}
    </div>
  )
}
