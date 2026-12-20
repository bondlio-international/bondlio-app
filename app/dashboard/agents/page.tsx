'use client'

import { useEffect, useState, useMemo } from 'react'
import { fmtDate } from '@/components/ui'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { useLang } from '@/lib/LangContext'
import { showName, getLabels } from '@/lib/i18n'
import {
  useReactTable,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table'
import {
  Plus, Search, ChevronUp, ChevronDown, ChevronsUpDown,
  ChevronLeft, ChevronRight, Pencil, Trash2, Info, X } from 'lucide-react'
import { askConfirm } from '@/components/Dialogs'
import { useRouter } from 'next/navigation'
import { MobileCards } from '@/components/MobileCards'
import { AgentModal, type Agent } from '@/components/AgentForm'


export default function AgentsPage() {
  const router = useRouter()
  const supabase = createClient()
  const { lookups } = useLookups()
  const { lang, isAdmin } = useLang()
  const labels = getLabels(lang)
  const L = { ...labels, ...labels.agents }

  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)
  const [sorting, setSorting] = useState<SortingState>([])
  const [globalFilter, setGlobalFilter] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null)

  useEffect(() => { fetchAgents() }, [])

  const fetchAgents = async () => {
    setLoading(true)
    const { data } = await supabase.from('agents').select('*').order('active', { ascending: false }).order('full_name')
    if (data) setAgents(data)
    setLoading(false)
  }

  const handleDelete = async (id: number) => {
    if (!await askConfirm(L.deleteConfirm)) return
    await supabase.from('agents').delete().eq('id', id)
    fetchAgents()
  }

  const columns = useMemo<ColumnDef<Agent>[]>(() => [
    {
      accessorKey: 'id',
      header: 'ID',
      cell: ({ getValue }) => (
        <span className="text-xs font-mono" style={{ color: 'var(--muted)' }}>#{getValue() as number}</span>
      ),
    },
    {
      accessorKey: 'full_name',
      header: L.fullName,
      cell: ({ row }) => (
        <div>
          <p className="text-sm font-medium" style={{ color: 'var(--tx)' }}>{row.original.full_name}</p>
          {row.original.phone && <p className="text-xs" style={{ color: 'var(--muted)' }}>{row.original.phone}</p>}
          {row.original.email && <p className="text-xs" style={{ color: 'var(--muted)' }}>{row.original.email}</p>}
        </div>
      ),
    },
    {
      accessorKey: 'nationality',
      header: L.nationality,
      cell: ({ row }) => (
        <span className="text-sm" style={{ color: 'var(--tx)' }}>
          {showName(row.original.nationality, lookups.nationalities, lang) || '-'}
        </span>
      ),
    },
    {
      accessorKey: 'country',
      header: L.countryCity,
      cell: ({ row }) => (
        <div>
          <p className="text-sm" style={{ color: 'var(--tx)' }}>
            {showName(row.original.country, lookups.countries, lang) || '-'}
          </p>
          {row.original.city && <p className="text-xs" style={{ color: 'var(--muted)' }}>{row.original.city}</p>}
        </div>
      ),
    },
    {
      accessorKey: 'default_rate',
      header: L.rate,
      cell: ({ getValue }) => (
        <span className="px-2 py-1 rounded-full text-xs font-medium"
          style={{ background: 'rgba(253,241,236,0.13)', color: 'var(--brand)' }}>
          %{Number(getValue() ?? 0)}
        </span>
      ),
    },
    {
      accessorKey: 'active',
      header: L.status,
      cell: ({ getValue }) => (
        <span className={`px-2 py-1 rounded-full text-xs font-medium ${getValue() ? 'text-green-600 bg-green-50' : 'text-gray-400 bg-gray-50'}`}>
          {getValue() ? L.active : L.passive}
        </span>
      ),
    },
    {
      accessorKey: 'created_at',
      header: L.addedAt,
      cell: ({ getValue }) => (
        <div>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>
            {getValue() ? fmtDate(String(getValue())) : '-'}
          </p>
          <p className="text-xs" style={{ color: '#C4C4C4' }}>
            {getValue() ? new Date(String(getValue())).toLocaleTimeString(lang === 'en' ? 'en-GB' : 'tr-TR', { hour: '2-digit', minute: '2-digit' }) : ''}
          </p>
        </div>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex gap-1 justify-end items-center" onClick={e => e.stopPropagation()}>
          {row.original.notes ? (
            <div className="relative group">
              <button className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                <Info size={15} color="var(--tx)" />
              </button>
              <div className="absolute right-0 bottom-8 z-10 w-64 p-3 rounded-xl shadow-lg text-xs invisible group-hover:visible"
                style={{ background: '#1F2937', color: '#fff', lineHeight: '1.5' }}>
                {row.original.notes}
                <div className="absolute bottom-[-6px] right-3 w-3 h-3 rotate-45"
                  style={{ background: '#1F2937' }} />
              </div>
            </div>
          ) : (
            <span className="p-1.5"><Info size={15} color="var(--line)" /></span>
          )}
          <button
            onClick={() => { setEditingAgent(row.original); setShowModal(true) }}
            className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
            <Pencil size={15} color="var(--muted2)" />
          </button>
          {isAdmin && (
            <button
              onClick={() => handleDelete(row.original.id)}
              className="p-1.5 rounded-lg hover:bg-red-50 transition-colors">
              <Trash2 size={15} color="#f7a2a2" />
            </button>
          )}
        </div>
      ),
    },
  ], [lookups, lang, isAdmin])

  const table = useReactTable({
    data: agents,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  })

  return (
    <div>

      <div className="bg-white rounded-2xl px-4 py-3 mb-3 flex flex-wrap items-center gap-3" style={{ border: '1px solid var(--line)' }}>
        <h2 className="text-lg font-bold whitespace-nowrap" style={{ color: 'var(--tx)' }}>
          {L.title} <span className="text-sm font-semibold" style={{ color: 'var(--muted)' }}>({agents.length})</span>
        </h2>
        <button
          onClick={() => { setEditingAgent(null); setShowModal(true) }}
          className="order-last ml-auto flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-medium hover:opacity-90"
          style={{ background: 'var(--brand)' }}>
          <Plus size={16} /> {L.newAgent}
        </button>
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={globalFilter}
            onChange={e => setGlobalFilter(e.target.value)}
            placeholder={L.searchPlaceholder}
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
      </div>

      <div className="bg-white rounded-2xl overflow-hidden" style={{ border: '1px solid var(--line)' }}>
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-12 text-center text-gray-400">{L.loading}</div>
          ) : (
            <>
              <table className="w-full hidden md:table">
                <thead>
                  {table.getHeaderGroups().map(hg => (
                    <tr key={hg.id} style={{ background: 'rgba(217,211,241,0.13)', borderBottom: '1px solid var(--line)' }}>
                      {hg.headers.map(header => (
                        <th key={header.id} className="text-left px-4 py-3">
                          {header.isPlaceholder ? null : (
                            <div
                              className={`flex items-center gap-1 text-xs font-semibold tracking-wide select-none ${header.column.getCanSort() ? 'cursor-pointer' : ''}`}
                              style={{ color: '#373c44' }}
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
                      <td colSpan={columns.length} className="p-12 text-center text-gray-400">
                        {L.noResults}
                      </td>
                    </tr>
                  ) : (
                    table.getRowModel().rows.map(row => (
                      <tr key={row.id}
                        className="cursor-pointer"
                        onClick={() => router.push(`/dashboard/agents/${row.original.id}`)}
                        style={{ borderBottom: '1px solid var(--line2)' }}
                        onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,250,248,0.13)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                        {row.getVisibleCells().map(cell => (
                          <td key={cell.id} className="px-4 py-3">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              {/* Telefonda kart görünümü */}
              <MobileCards table={table} mainId="full_name" onRowClick={row => router.push(`/dashboard/agents/${row.original.id}`)} />

              <div className="flex items-center justify-between px-4 py-3" style={{ borderTop: '1px solid var(--line)' }}>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">{L.pageSize}:</span>
                  <select
                    value={table.getState().pagination.pageSize}
                    onChange={e => table.setPageSize(Number(e.target.value))}
                    className="px-2 py-1 rounded text-xs outline-none"
                    style={{ background: 'var(--bg2)', border: '1px solid var(--line)', color: 'var(--tx)' }}>
                    {[10, 25, 50].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <span className="text-xs text-gray-500">{table.getFilteredRowModel().rows.length} {L.results}</span>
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
        <AgentModal
          agent={editingAgent}
          lookups={lookups}
          lang={lang}
          onClose={() => setShowModal(false)}
          onSave={() => { setShowModal(false); fetchAgents() }}
        />
      )}
    </div>
  )
}
