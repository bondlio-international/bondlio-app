'use client'

// Telefonda (md altı) TanStack tablosunu kart kart gösterir; aynı hücreleri (ikonlar, rozetler, lambalar) kullanır.
// Masaüstünde tablo aynen kalır: tabloyu `hidden md:block` içine, bunu yanına koyun.

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { flexRender, type Table, type Row } from '@tanstack/react-table'
import { C, fmtDate } from '@/components/ui'
import { useLang } from '@/lib/LangContext'

export function MobileCards<T>({ table, onRowClick, mainId = 'full_name', rowBackground, empty, boxed, summary, hide }: {
  table: Table<T>
  onRowClick?: (row: Row<T>) => void
  /** column id shown as the card title */
  mainId?: string
  rowBackground?: (row: Row<T>) => string | undefined
  empty?: string
  /** her kayıt ayrı, köşeleri yuvarlak bir kutu olur */
  boxed?: boolean
  /** kısa kart: yalnızca bu sütunlar başlıksız görünür, kalanı "Detay" ile açılır */
  summary?: string[]
  /** telefonda hiç gösterilmeyen sütunlar */
  hide?: string[]
}) {
  const { lang } = useLang()
  const [opened, setOpened] = useState<Record<string, boolean>>({})
  const rows = table.getRowModel().rows
  if (!rows.length) return <p className="md:hidden p-8 text-center text-sm" style={{ color: C.muted }}>{empty ?? '—'}</p>
  return (
    <div className={`md:hidden ${boxed ? 'space-y-1.5' : ''}`}>
      {rows.map(row => {
        const cells = row.getVisibleCells()
        const idCell = cells.find(c => c.column.id === 'id')
        const actions = cells.find(c => c.column.id === 'actions')
        const main = cells.find(c => c.column.id === mainId) ?? cells.find(c => c !== idCell && c !== actions)
        const rest = cells.filter(c => c !== idCell && c !== actions && c !== main && !hide?.includes(c.column.id))
        const short = summary ? summary.flatMap(id => rest.find(c => c.column.id === id) ?? []) : []
        const more = summary ? rest.filter(c => !short.includes(c)) : rest
        const isOpen = !summary || !!opened[row.id]
        const createdAt = summary ? (row.original as { created_at?: string | null }).created_at : null
        return (
          <div key={row.id} onClick={() => onRowClick?.(row)}
            className={`px-3 ${summary ? 'py-2' : 'py-3'} ${boxed ? 'rounded-[1.25rem]' : ''} ${onRowClick ? 'cursor-pointer active:bg-orange-50' : ''}`}
            style={boxed
              ? { border: `1px solid ${C.border}`, background: rowBackground?.(row) ?? 'var(--row-card)' }
              : { borderTop: `1px solid ${C.border}`, background: rowBackground?.(row) }}>
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">{main && flexRender(main.column.columnDef.cell, main.getContext())}</div>
              {idCell && (
                <div className="flex-shrink-0 flex items-center gap-1.5 text-xs" style={{ color: C.muted }}>
                  {createdAt && <span className="tabular-nums">{fmtDate(createdAt)}</span>}
                  {flexRender(idCell.column.columnDef.cell, idCell.getContext())}
                </div>
              )}
            </div>
            {short.length > 0 && (
              <div className="grid grid-cols-2 items-start gap-x-3 mt-1.5">
                {/* iki sütun ayrı ayrı akar: biri uzun olunca yanında boşluk kalmaz */}
                {[0, 1].map(side => (
                  <div key={side} className="min-w-0 space-y-1">
                    {short.filter((_, i) => i % 2 === side).map(c => (
                      <div key={c.id} className="text-sm overflow-hidden">{flexRender(c.column.columnDef.cell, c.getContext())}</div>
                    ))}
                  </div>
                ))}
              </div>
            )}
            {isOpen && more.length > 0 && (
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 mt-2" style={summary ? { borderTop: `1px solid ${C.border}`, paddingTop: 8 } : undefined}>
                {more.map(c => {
                  const h = c.column.columnDef.header
                  return (
                    <div key={c.id} className="min-w-0">
                      {typeof h === 'string' && h && (
                        <p className="text-[10px] font-semibold mb-0.5" style={{ color: C.muted }}>{h}</p>
                      )}
                      <div className="text-sm overflow-hidden">{flexRender(c.column.columnDef.cell, c.getContext())}</div>
                    </div>
                  )
                })}
              </div>
            )}
            {(actions || summary) && (
              <div className={`flex items-center justify-end ${summary ? 'mobile-actions gap-2' : 'mt-1'}`} onClick={e => e.stopPropagation()}>
                {summary && more.length > 0 && (
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpened(o => ({ ...o, [row.id]: !o[row.id] }))}
                    className="detail-toggle mr-auto -ml-1 flex items-center gap-1 px-1 py-1.5 text-xs font-semibold">
                    <ChevronDown size={14} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} /> {lang === 'en' ? 'Details' : 'Detay'}
                  </button>
                )}
                {actions && flexRender(actions.column.columnDef.cell, actions.getContext())}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
