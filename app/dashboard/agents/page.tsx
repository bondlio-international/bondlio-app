'use client'

import { useCallback, useEffect, useState, useMemo } from 'react'
import { Initials, Pill, fmtDate, fmtMoney, tx } from '@/components/ui'
import { cents, clientLeft, type Side } from '@/lib/money'
import { useRates } from '@/lib/useRates'
import { payCommission } from '@/components/MoneyDialog'
import { MoneyTable, sumParts, type Parts } from '@/components/MoneyTable'

type Debt = { matchId: number; side: Side; agentId: number; employerId: number | null; employer: string; candidate: string; start: string | null; cur: string; left: number; clientLeft: number }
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
  ChevronLeft, ChevronRight, Pencil, Trash2, Info, Wallet, X, Hourglass, CheckCircle2 } from 'lucide-react'
import { askConfirm } from '@/components/Dialogs'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { MobileCards } from '@/components/MobileCards'
import { AgentModal, type Agent } from '@/components/AgentForm'


export default function AgentsPage() {
  const router = useRouter()
  const supabase = createClient()
  const { lookups } = useLookups()
  const { lang, isAdmin, canSeeMoney } = useLang()
  const labels = getLabels(lang)
  const L = { ...labels, ...labels.agents }

  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)
  const [sorting, setSorting] = useState<SortingState>([])
  const [globalFilter, setGlobalFilter] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null)

  useEffect(() => { fetchAgents() }, [])

  // Ödenmemiş komisyonlar: aracı → [para birimi, kalan]
  const { sumIn } = useRates()
  const [debts, setDebts] = useState<Debt[]>([])
  const [showAll, setShowAll] = useState(false)
  const [ready, setReady] = useState<Map<number, Parts>>(new Map())   // müşterisi ödemiş, yani artık ödenebilir komisyon
  const [waiting, setWaiting] = useState(0)   // komisyonu bekleyen yerleşme sayısı
  const [paidOut, setPaidOut] = useState<Parts>([])
  const [owed, setOwed] = useState<Map<number, Parts>>(new Map())
  const loadDebts = useCallback(() => {
    if (!canSeeMoney) return
    const sb = createClient()
    Promise.all([
      sb.from('matches').select('id, bondlio_fee, fee_currency, fee_waived_amount, employer_agent_id, employer_agent_rate, employer_agent_paid, candidate_agent_id, candidate_agent_rate, candidate_agent_paid, employer_id, start_date, employers(full_name), candidates(full_name)'),
      sb.from('expenses').select('match_id, commission_side, debt_amount').not('commission_side', 'is', null),
      sb.from('installments').select('match_id, amount, currency, fee_equiv').eq('paid', true),
    ]).then(([{ data: ms }, { data: ex }, { data: inst }]) => {
      const by = new Map<number, Parts>(), done: Parts = [], open = new Set<number>(), ok = new Map<number, Parts>(), list: Debt[] = []
      for (const m of ms ?? []) for (const side of ['employer', 'candidate'] as Side[]) {
        const id = m[`${side}_agent_id`]
        const isPaid = m[`${side}_agent_paid`], cur = m.fee_currency ?? 'USD'
        if (!id || (m.fee_waived_amount != null && !isPaid)) continue
        const share = cents((Number(m.bondlio_fee ?? 0) + Number(m.fee_waived_amount ?? 0)) * Number(m[`${side}_agent_rate`] ?? 0) / 100)
        const part = (ex ?? []).filter(e => e.match_id === m.id && e.commission_side === side).reduce((s, e) => s + Number(e.debt_amount ?? 0), 0)
        const left = isPaid ? 0 : cents(share - part)
        done.push([cur, isPaid ? share : Math.min(part, share)])
        if (left > 0.004) { by.set(id, [...(by.get(id) ?? []), [cur, left]]); open.add(m.id)
          const nameOf = (x: unknown) => (x as { full_name: string } | null)?.full_name?.trim() ?? '—'
          list.push({ matchId: m.id, side, agentId: id, employerId: m.employer_id, employer: nameOf(m.employers), candidate: nameOf(m.candidates), start: m.start_date, cur, left, clientLeft: clientLeft(m, inst ?? []) })
          if (clientLeft(m, inst ?? []) <= 0.05) ok.set(id, [...(ok.get(id) ?? []), [cur, left]]) }
      }
      setDebts(list); setReady(new Map([...ok].map(([id, p]) => [id, sumParts(p)]))); setWaiting(open.size); setPaidOut(sumParts(done))
      setOwed(new Map([...by].map(([id, p]) => [id, sumParts(p)])))
    })
  }, [canSeeMoney])
  useEffect(() => { loadDebts() }, [loadDebts])
  const owedTotal = sumParts([...owed.values()].flat())
  // Borcun müşteriden gelen ve hâlâ beklenen kısmı
  const minus = (p: Parts, q: Parts) => sumParts([...p, ...q.map(([c, v]) => [c, -v] as [string, number])])
  const readyTotal = sumParts([...ready.values()].flat())
  const waitTotal = minus(owedTotal, readyTotal)
  const inTry = (p: Parts) => sumIn(p, 'TRY').total
  // Borçlu olduğumuz aracılar listenin başında
  const rows = useMemo(() => {
    const worth = (a: Agent) => sumIn(owed.get(a.id) ?? [], 'TRY').total
    return [...agents].sort((a, b) => worth(b) - worth(a))
  }, [agents, owed, sumIn])
  const amounts = (p: Parts) => p.map(([c, v]) => fmtMoney(v, c)).join(' + ')
  const agentName = (id: number) => agents.find(a => a.id === id)?.full_name ?? `#${id}`
  const debtRows = [...debts].sort((a, b) => Number(a.clientLeft > 0.05) - Number(b.clientLeft > 0.05) || agentName(a.agentId).localeCompare(agentName(b.agentId), 'tr'))
  const clientState = (d: Debt) => d.clientLeft <= 0.05
    ? <Pill color="#8bd1a5">{tx(lang, 'Müşteri ödedi', 'Client paid')}</Pill>
    : <Pill color="#e3c27a">{tx(lang, `${fmtMoney(d.clientLeft, d.cur)} bekliyoruz`, `${fmtMoney(d.clientLeft, d.cur)} still due`)}</Pill>
  const payButton = (d: Debt) => (
    <button type="button" onClick={async e => { e.stopPropagation(); if (await payCommission({ matchId: d.matchId, side: d.side, agentName: agentName(d.agentId), currency: d.cur, about: `${d.employer} → ${d.candidate}`, lang })) loadDebts() }}
      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold brand-btn whitespace-nowrap"><Wallet size={13} /> {tx(lang, 'Öde', 'Pay')}</button>
  )
  const openAgent = (a: Agent) => router.push(`/dashboard/agents/${a.id}${owed.has(a.id) ? '#odeme' : ''}`)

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
        <div className="flex items-start gap-2.5">
          <Initials name={row.original.full_name} tone="purple" />
          <div className="min-w-0">
          <p className="text-sm font-medium" style={{ color: 'var(--tx)' }}>{row.original.full_name}</p>
          {row.original.phone && <p className="text-xs" style={{ color: 'var(--muted)' }}>{row.original.phone}</p>}
          {row.original.email && <p className="text-xs" style={{ color: 'var(--muted)' }}>{row.original.email}</p>}
          </div>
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
    ...(canSeeMoney ? [{
      id: 'owed',
      header: tx(lang, 'Borcumuz', 'We owe'),
      accessorFn: a => (owed.get(a.id) ?? []).reduce((s, [, v]) => s + v, 0),
      sortDescFirst: true,
      cell: ({ row }) => {
        const parts = owed.get(row.original.id)
        return parts
          ? <span className="text-sm font-bold tabular-nums whitespace-nowrap" style={{ color: '#e1a086' }}><span className="md:hidden font-normal text-xs">{tx(lang, 'Borcumuz', 'We owe')} </span>{parts.map(([c, v]) => fmtMoney(v, c)).join(' + ')}</span>
          : <span className="hidden md:inline text-sm" style={{ color: 'var(--muted)' }}>—</span>
      },
    } as ColumnDef<Agent>] : []),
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
  ], [lookups, lang, isAdmin, canSeeMoney, owed])

  const table = useReactTable({
    data: rows,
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
      {canSeeMoney && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-3">
          <div className="col-span-2 brick-card rounded-2xl p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--tx)' }}><Wallet size={14} color="var(--ink-owe)" /> {tx(lang, 'Aracılara borcumuz', 'We owe agents')}</p>
            <p className="mt-1.5 text-lg font-bold tabular-nums" style={{ color: 'var(--ink-owe)' }}>{amounts(owedTotal) || '0'} {owedTotal.length > 0 && <span className="text-xs font-normal" style={{ color: 'var(--tx)' }}>≈ {fmtMoney(Math.round(inTry(owedTotal)), 'TRY')}</span>}</p>
            {owedTotal.length > 0 && (
              <div className="mt-2 space-y-1.5 text-sm">
                {([
                  [tx(lang, 'Müşteri ödedi, aracıya ödenebilir', 'Client paid, can be paid out'), readyTotal, 'var(--ink-ok)', CheckCircle2],
                  [tx(lang, 'Müşteri henüz ödemedi', 'Client has not paid yet'), waitTotal, 'var(--ink-wait)', Hourglass],
                ] as const).map(([label, p, color, Icon]) => (
                  <p key={label} className="flex items-center gap-1.5"><Icon size={13} color={color} className="shrink-0" /><span className="flex-1 text-xs" style={{ color: 'var(--tx)' }}>{label}</span><b className="tabular-nums whitespace-nowrap" style={{ color }}>{amounts(p) || '0'}</b></p>
                ))}
              </div>
            )}
          </div>
          {([
            { label: tx(lang, 'Komisyonu bekleyen yerleşme', 'Placements awaiting commission'), icon: Hourglass, color: 'var(--ink-wait)', value: String(waiting), hint: tx(lang, 'Aracıya ödenmedi', 'Agent not paid yet') },
            { label: tx(lang, 'Ödenen komisyon', 'Commission paid'), icon: CheckCircle2, color: 'var(--ink-ok)', value: amounts(paidOut) || '0', hint: tx(lang, 'Bugüne kadar', 'To date') },
          ]).map(x => (
            <div key={x.label} className="brick-card rounded-2xl p-3.5">
              <p className="flex items-start gap-1.5 text-xs font-semibold" style={{ color: 'var(--tx)' }}><x.icon size={14} color={x.color} className="shrink-0 mt-px" /> {x.label}</p>
              <p className="mt-1.5 text-lg font-bold tabular-nums" style={{ color: x.color }}>{x.value}</p>
              <p className="text-xs tabular-nums" style={{ color: 'var(--tx)' }}>{x.hint}</p>
            </div>
          ))}
        </div>
      )}

      {/* Borçlu olduğumuz aracılar: her komisyon bir satır, müşterisi ödeyenler üstte */}
      {debts.length > 0 && (
        <div className="mb-4">
          <MoneyTable title={tx(lang, 'Aracılara borçlarımız', 'What we owe agents')} count={tx(lang, `${debts.length} komisyon`, `${debts.length} commissions`)} rows={showAll ? debtRows : debtRows.slice(0, 10)} rowKey={d => `${d.matchId}-${d.side}`} empty=""
            onRow={d => router.push(`/dashboard/agents/${d.agentId}#odeme`)} columns={[
              { key: 'agent', label: tx(lang, 'Aracı', 'Agent'), sort: d => agentName(d.agentId), cell: d => (
                <div className="flex items-start md:items-center gap-2.5">
                  <Initials name={agentName(d.agentId)} tone="purple" />
                  <div className="min-w-0">
                    <p className="font-semibold" style={{ color: 'var(--tx)' }}>{agentName(d.agentId)}</p>
                    <div className="md:hidden text-xs" style={{ color: 'var(--muted2)' }}><p>{d.employer} → {d.candidate}</p>{clientState(d)}</div>
                  </div>
                </div>
              ) },
              { key: 'match', label: tx(lang, 'İşveren → Aday', 'Employer → Applicant'), wide: true, sort: d => d.employer, cell: d => (
                <>
                  <Link href={`/dashboard/employers/${d.employerId}#odeme`} onClick={e => e.stopPropagation()} className="hover:underline" style={{ color: 'var(--tx)' }}>{d.employer}</Link>
                  <span style={{ color: 'var(--muted)' }}> → {d.candidate}</span>
                </>
              ) },
              { key: 'start', label: tx(lang, 'Yerleşme', 'Placed on'), wide: true, sort: d => d.start, cell: d => fmtDate(d.start) || '—' },
              { key: 'client', label: tx(lang, 'Müşteri ödemesi', 'Client payment'), wide: true, sort: d => d.clientLeft, cell: clientState },
              { key: 'left', label: tx(lang, 'Borcumuz', 'We owe'), right: true, sort: d => inTry([[d.cur, d.left]]), cell: d => <><b className="whitespace-nowrap" style={{ color: '#e1a086' }}>{fmtMoney(d.left, d.cur)}</b><div className="md:hidden mt-1">{payButton(d)}</div></> },
              { key: 'pay', label: '', right: true, wide: true, cell: payButton },
            ]} />
          {debts.length > 10 && <button type="button" onClick={() => setShowAll(v => !v)} className="px-2 py-1 text-xs font-semibold" style={{ color: 'var(--brand)' }}>{showAll ? tx(lang, 'Daha az göster', 'Show less') : tx(lang, `Tümünü göster (${debts.length})`, `Show all (${debts.length})`)}</button>}
        </div>
      )}

      <div className="bg-white rounded-2xl px-4 py-3 mb-3 flex flex-wrap items-center gap-3" style={{ border: '1px solid var(--line)' }}>
        <h2 className="text-lg font-bold whitespace-nowrap" style={{ color: 'var(--tx)' }}>
          {L.title} <span className="text-sm font-semibold" style={{ color: 'var(--muted)' }}>({agents.length})</span>
        </h2>
        <button
          onClick={() => { setEditingAgent(null); setShowModal(true) }}
          className="order-last ml-auto flex items-center gap-2 px-4 py-2 rounded-xl brand-btn text-sm font-medium hover:opacity-90"
         >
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

      <div>
        <div className="overflow-x-auto overflow-y-hidden">
          {loading ? (
            <div className="p-12 text-center text-gray-400">{L.loading}</div>
          ) : (
            <>
              <table className="row-cards w-full hidden md:table">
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
                        onClick={() => openAgent(row.original)}>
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
              <MobileCards boxed summary={['nationality', 'country', 'default_rate', 'owed', 'active']} table={table} mainId="full_name" onRowClick={row => openAgent(row.original)} />

              <div className="flex items-center justify-between px-4 py-3">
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
