'use client'

import { useEffect, useState, useMemo } from 'react'
import { fmtDate } from '@/components/ui'
import { SearchSelect } from '@/components/SearchSelect'
import { DateInput } from '@/components/DateInput'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { useLang } from '@/lib/LangContext'
import { getLabels } from '@/lib/i18n'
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
  ChevronLeft, ChevronRight, Pencil, Trash2, Info, X
} from 'lucide-react'
import { askConfirm, notify } from '@/components/Dialogs'
import { MobileCards } from '@/components/MobileCards'

type Expense = {
  id: number
  description: string
  category: string
  account: string
  currency: string
  amount: number
  expense_date: string
  agent_id: number
  notes: string
  created_at: string
  agents?: { full_name: string }
}

export default function ExpensesPage() {
  const supabase = createClient()
  const { lookups } = useLookups()
  const { lang, isAdmin } = useLang()
  const labels = getLabels(lang)
  const L = { ...labels, ...labels.expenses }

  const [expenses, setExpenses] = useState<Expense[]>([])
  const [agents, setAgents] = useState<{ id: number; full_name: string; active?: boolean | null }[]>([])
  const [loading, setLoading] = useState(true)
  const [sorting, setSorting] = useState<SortingState>([])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [globalFilter, setGlobalFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null)

  useEffect(() => { fetchAll() }, [])

  const fetchAll = async () => {
    setLoading(true)
    const [{ data: exp }, { data: agt }] = await Promise.all([
      supabase.from('expenses').select('*, agents(full_name)').order('created_at', { ascending: false }),
      supabase.from('agents').select('id, full_name, active').order('active', { ascending: false }).order('full_name'),
    ])
    if (exp) setExpenses(exp)
    if (agt) setAgents(agt)
    setLoading(false)
  }

  const handleDelete = async (id: number) => {
    if (!await askConfirm(L.deleteConfirm)) return
    await supabase.from('expenses').delete().eq('id', id)
    fetchAll()
  }

  const locale = lang === 'en' ? 'en-GB' : 'tr-TR'

  const columns = useMemo<ColumnDef<Expense>[]>(() => [
    {
      accessorKey: 'id',
      header: L.id,
      cell: ({ getValue }) => (
        <span className="text-xs font-mono" style={{ color: 'var(--muted)' }}>#{getValue() as number}</span>
      ),
    },
    {
      accessorKey: 'expense_date',
      header: L.date,
      cell: ({ getValue }) => (
        <span className="text-xs" style={{ color: 'var(--muted)' }}>
          {getValue() ? fmtDate(String(getValue())) : '—'}
        </span>
      ),
    },
    {
      accessorKey: 'description',
      header: L.description,
      cell: ({ row }) => (
        <div>
          <p className="text-sm font-medium" style={{ color: 'var(--tx)' }}>{row.original.description || '—'}</p>
          {row.original.agents?.full_name && (
            <p className="text-xs" style={{ color: 'var(--brand)' }}>{row.original.agents.full_name}</p>
          )}
        </div>
      ),
    },
    {
      id: 'category',
      accessorFn: row => row.category ?? '',
      header: L.category,
      filterFn: 'equals',
      cell: ({ getValue }) => {
        const val = String(getValue() ?? '')
        const found = lookups.categories.find(c => c.name === val)
        const label = lang === 'en' ? (found?.name_en || val) : val
        return <span className="text-sm" style={{ color: 'var(--tx)' }}>{label || '—'}</span>
      },
    },
    {
      accessorKey: 'amount',
      header: L.amount,
      cell: ({ row }) => (
        <span className="text-sm font-medium" style={{ color: '#f7a2a2' }}>
          {row.original.amount ? `${row.original.amount.toLocaleString(locale)} ${row.original.currency}` : '—'}
        </span>
      ),
    },
    {
      accessorKey: 'account',
      header: L.account,
      cell: ({ getValue }) => (
        <span className="text-xs" style={{ color: 'var(--muted)' }}>{String(getValue() ?? '') || '—'}</span>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex gap-1 justify-end items-center">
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
            onClick={() => { setEditingExpense(row.original); setShowModal(true) }}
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
    data: expenses,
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

  const expenseSummary = useMemo(() => {
    const byCurrency: Record<string, number> = {}
    expenses.forEach(e => {
      const cur = e.currency || 'USD'
      if (!byCurrency[cur]) byCurrency[cur] = 0
      byCurrency[cur] += e.amount || 0
    })
    return byCurrency
  }, [expenses])

  return (
    <div>

      <div className="bg-white rounded-2xl p-4 mb-4" style={{ border: '1px solid var(--line)' }}>
        <div className="flex flex-wrap gap-6">
          {Object.entries(expenseSummary).map(([cur, total]) => (
            <div key={cur}>
              <p className="text-xs text-gray-400 mb-1">{L.totalExpense} ({cur})</p>
              <p className="text-lg font-bold" style={{ color: '#f7a2a2' }}>
                {total.toLocaleString(locale)}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl px-4 py-3 mb-3 flex flex-wrap items-center gap-3" style={{ border: '1px solid var(--line)' }}>
        <h2 className="text-lg font-bold whitespace-nowrap" style={{ color: 'var(--tx)' }}>
          {L.title} <span className="text-sm font-semibold" style={{ color: 'var(--muted)' }}>({expenses.length})</span>
        </h2>
        <button
          onClick={() => { setEditingExpense(null); setShowModal(true) }}
          className="order-last ml-auto flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-medium hover:opacity-90"
          style={{ background: 'var(--brand)' }}>
          <Plus size={16} /> {L.newExpense}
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
        <select
          value={categoryFilter}
          onChange={e => {
            setCategoryFilter(e.target.value)
            table.getColumn('category')?.setFilterValue(e.target.value || undefined)
          }}
          className="px-3 py-2 rounded-lg text-sm outline-none"
          style={{ background: 'var(--bg2)', border: '1px solid var(--line)', color: 'var(--tx)' }}>
          <option value="">{L.allCategories}</option>
          {lookups.categories.map(c => (
            <option key={c.id} value={c.name}>
              {lang === 'en' ? (c.name_en || c.name).split('/')[0].trim() : c.name.split('/')[0].trim()}
            </option>
          ))}
        </select>
        {(globalFilter || columnFilters.length > 0) && (
          <button onClick={() => { setGlobalFilter(''); setColumnFilters([]); setCategoryFilter('') }}
            className="px-3 py-2 rounded-lg text-sm" style={{ color: 'var(--brand)' }}>
            {L.clear}
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl overflow-hidden" style={{ border: '1px solid var(--line)' }}>
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-12 text-center text-gray-400">{L.loading}</div>
          ) : (
            <>
              <table className="row-lines w-full hidden md:table">
                <thead>
                  {table.getHeaderGroups().map(hg => (
                    <tr key={hg.id} style={{ background: 'rgba(255,204,211,0.13)', borderBottom: '1px solid var(--line)' }}>
                      {hg.headers.map(header => (
                        <th key={header.id} className="text-left px-4 py-3">
                          {header.isPlaceholder ? null : (
                            <div
                              className={`flex items-center gap-1 text-xs font-semibold tracking-wide select-none ${header.column.getCanSort() ? 'cursor-pointer' : ''}`}
                              style={{ color: '#252525' }}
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
              <MobileCards table={table} mainId="description" />

              <div className="flex items-center justify-between px-4 py-3" style={{ borderTop: '1px solid var(--line)' }}>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">{L.perPage}:</span>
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
        <ExpenseModal
          expense={editingExpense}
          agents={agents}
          lookups={lookups}
          lang={lang}
          onClose={() => setShowModal(false)}
          onSave={() => { setShowModal(false); fetchAll() }}
        />
      )}
    </div>
  )
}

function ExpenseModal({ expense, agents, lookups, lang, onClose, onSave }: {
  expense: Expense | null
  agents: { id: number; full_name: string; active?: boolean | null }[]
  lookups: ReturnType<typeof useLookups>['lookups']
  lang: string
  onClose: () => void
  onSave: () => void
}) {
  const supabase = createClient()
  const labels = getLabels(lang)
  const L = { ...labels, ...labels.expenses }

  const [form, setForm] = useState({
    description: expense?.description ?? '',
    category: expense?.category ?? '',
    account: expense?.account ?? '',
    currency: expense?.currency ?? 'TRY',
    amount: expense?.amount ?? '',
    expense_date: expense?.expense_date ?? '',
    agent_id: expense?.agent_id ?? '',
    notes: expense?.notes ?? '',
  })
  const [saving, setSaving] = useState(false)
  const set = (field: string, value: unknown) => setForm(f => ({ ...f, [field]: value }))

  const handleSave = async () => {
    setSaving(true)
    const payload = {
      ...form,
      amount: form.amount ? Number(form.amount) : null,
      agent_id: form.agent_id ? Number(form.agent_id) : null,
      expense_date: form.expense_date || null,
    }
    if (expense) {
      const { error } = await supabase.from('expenses').update(payload).eq('id', expense.id)
      if (error) { notify(L.errorPrefix + error.message); setSaving(false); return }
    } else {
      const { error } = await supabase.from('expenses').insert(payload)
      if (error) { notify(L.errorPrefix + error.message); setSaving(false); return }
    }
    setSaving(false)
    onSave()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.4)' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl flex flex-col"
        style={{ maxHeight: '90vh' }}>

        <div className="flex items-center justify-between p-6 flex-shrink-0"
          style={{ borderBottom: '1px solid var(--line)' }}>
          <h3 className="font-bold text-lg" style={{ color: 'var(--tx)' }}>
            {expense ? L.editExpense : L.newExpense}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
            <X size={18} color="var(--muted)" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-6 space-y-4">

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">{L.description}</label>
            <input value={form.description} onChange={e => set('description', e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-sm outline-none"
              style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.date}</label>
              <DateInput value={form.expense_date} onValueChange={value => set('expense_date', value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.itemType}</label>
              <SearchSelect value={form.category} onChange={e => set('category', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                <option value="">{L.select}</option>
                {lookups.categories.map(c => (
                  <option key={c.id} value={c.name}>
                    {lang === 'en' ? (c.name_en || c.name).split('/')[0].trim() : c.name.split('/')[0].trim()}
                  </option>
                ))}
              </SearchSelect>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.agent}</label>
              <SearchSelect value={form.agent_id} onChange={e => set('agent_id', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                <option value="">{L.none}</option>
                {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}{a.active === false ? (lang === 'en' ? ' (inactive)' : ' (pasif)') : ''}</option>)}
              </SearchSelect>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.currency}</label>
              <SearchSelect value={form.currency} onChange={e => set('currency', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                {lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}
              </SearchSelect>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.amount}</label>
              <input type="number" value={form.amount} onChange={e => set('amount', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.account}</label>
              <SearchSelect value={form.account} onChange={e => set('account', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                <option value="">{L.select}</option>
                {lookups.accounts.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
              </SearchSelect>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">{L.notes}</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-lg text-sm outline-none resize-none"
              style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
          </div>

        </div>

        <div className="flex gap-3 p-6 flex-shrink-0" style={{ borderTop: '1px solid var(--line)' }}>
          <button onClick={onClose}
            className="flex-1 py-2 rounded-xl text-sm font-medium"
            style={{ background: 'var(--bg2)', color: 'var(--tx)', border: '1px solid var(--line)' }}>
            {L.cancel}
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 py-2 rounded-xl text-sm font-medium text-white hover:opacity-90"
            style={{ background: 'var(--brand)' }}>
            {saving ? L.saving : L.save}
          </button>
        </div>
      </div>
    </div>
  )
}