'use client'

// Telefonda (md altı) TanStack tablosunu kart kart gösterir; aynı hücreleri (ikonlar, rozetler, lambalar) kullanır.
// Masaüstünde tablo aynen kalır: tabloyu `hidden md:block` içine, bunu yanına koyun.

import { flexRender, type Table, type Row } from '@tanstack/react-table'
import { C } from '@/components/ui'

export function MobileCards<T>({ table, onRowClick, mainId = 'full_name', rowBackground, empty, boxed }: {
  table: Table<T>
  onRowClick?: (row: Row<T>) => void
  /** column id shown as the card title */
  mainId?: string
  rowBackground?: (row: Row<T>) => string | undefined
  empty?: string
  /** her kayıt ayrı, köşeleri yuvarlak bir kutu olur */
  boxed?: boolean
}) {
  const rows = table.getRowModel().rows
  if (!rows.length) return <p className="md:hidden p-8 text-center text-sm" style={{ color: C.muted }}>{empty ?? '—'}</p>
  return (
    <div className={`md:hidden ${boxed ? 'space-y-1.5' : ''}`}>
      {rows.map(row => {
        const cells = row.getVisibleCells()
        const idCell = cells.find(c => c.column.id === 'id')
        const actions = cells.find(c => c.column.id === 'actions')
        const main = cells.find(c => c.column.id === mainId) ?? cells.find(c => c !== idCell && c !== actions)
        const rest = cells.filter(c => c !== idCell && c !== actions && c !== main)
        return (
          <div key={row.id} onClick={() => onRowClick?.(row)}
            className={`px-3 py-3 ${boxed ? 'rounded-[1.25rem]' : ''} ${onRowClick ? 'cursor-pointer active:bg-orange-50' : ''}`}
            style={boxed
              ? { border: `1px solid ${C.border}`, background: rowBackground?.(row) ?? 'var(--row-card)' }
              : { borderTop: `1px solid ${C.border}`, background: rowBackground?.(row) }}>
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">{main && flexRender(main.column.columnDef.cell, main.getContext())}</div>
              {idCell && <div className="flex-shrink-0">{flexRender(idCell.column.columnDef.cell, idCell.getContext())}</div>}
            </div>
            {rest.length > 0 && (
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 mt-2">
                {rest.map(c => {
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
            {actions && (
              <div className="flex justify-end mt-1" onClick={e => e.stopPropagation()}>
                {flexRender(actions.column.columnDef.cell, actions.getContext())}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
