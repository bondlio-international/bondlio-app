'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { X, ChevronDown } from 'lucide-react'
import { C } from '@/components/ui'

export type ComboOption = { value: string; label: string; count?: number }

/** Lowercase + strip Turkish accents so "istanbul" finds "İstanbul". */
export const norm = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i')

/**
 * Small type-to-search filter: shows its label until something is chosen, then the
 * chosen value in colour with an X. Typing narrows the option list.
 */
export function FilterCombo({ label, value, options, onChange, width = 'w-32' }: {
  label: string
  value: string
  options: ComboOption[]
  onChange: (v: string) => void
  width?: string
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); setQ('') } }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const list = useMemo(() => {
    const n = norm(q.trim())
    return n ? options.filter(o => norm(o.label).includes(n)) : options
  }, [q, options])

  const chosen = options.find(o => o.value === value)
  const pick = (v: string) => { onChange(v); setOpen(false); setQ(''); input.current?.blur() }

  return (
    <div ref={box} className={`relative ${width}`}>
      <div className="filter-combo-field flex items-center rounded-full text-xs h-7 pl-2.5 pr-1" data-selected={!!value}
        style={value
          ? { background: 'rgba(255,241,235,0.13)', border: `1px solid ${C.brand}`, color: C.brand }
          : { background: C.bg, border: `1px solid ${C.border}`, color: C.text }}>
        <input ref={input} aria-label={label}
          value={open ? q : chosen?.label ?? ''}
          placeholder={label}
          onFocus={() => { setOpen(true); setHi(0) }}
          onChange={e => { setQ(e.target.value); setOpen(true); setHi(0) }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, list.length - 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)) }
            else if (e.key === 'Enter' && list[hi]) { e.preventDefault(); pick(list[hi].value) }
            else if (e.key === 'Escape') { setOpen(false); setQ(''); input.current?.blur() }
          }}
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-gray-500 ${value && !open ? 'font-semibold' : ''}`} />
        {value
          ? <button type="button" onClick={() => pick('')} className="p-0.5 rounded-full hover:bg-white/70" aria-label="Temizle"><X size={12} /></button>
          : <ChevronDown size={12} className="mr-1 text-gray-400 shrink-0" />}
      </div>
      {open && (
        <div className="filter-combo-menu absolute z-30 mt-1 min-w-full w-max max-w-64 max-h-64 overflow-y-auto rounded-xl bg-white py-1 shadow-lg"
          style={{ border: `1px solid ${C.border}` }}>
          {list.length === 0 && <p className="px-3 py-1.5 text-xs" style={{ color: C.faint }}>—</p>}
          {list.map((o, i) => (
            <button key={o.value} type="button" onMouseDown={e => e.preventDefault()} onClick={() => pick(o.value)}
              onMouseEnter={() => setHi(i)} data-highlighted={i === hi} data-selected={o.value === value}
              className="w-full flex items-center justify-between gap-3 px-3 py-1.5 text-left text-xs"
              style={{ background: i === hi ? 'rgba(255,246,241,0.13)' : undefined, color: o.value === value ? C.brand : C.text, fontWeight: o.value === value ? 600 : 400 }}>
              <span>{o.label}</span>
              {o.count != null && <span style={{ color: C.faint }}>{o.count}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Small on/off chip for quick status filters. */
export function FilterChip({ on, label, count, color, tag, onClick }: {
  on: boolean; label: string; count?: number; color: string; /** Seçiliyken dolu renk (kara liste, sarı kart) */ tag?: { background: string; color: string; border: string }; onClick: () => void
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className="filter-status-chip inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors"
      style={on && tag ? tag : on ? { background: color, color: '#fff', border: `1px solid ${color}` } : { background: `color-mix(in srgb, ${color} 8%, transparent)`, color, border: `1px solid color-mix(in srgb, ${color} 20%, transparent)` }}>
      {label}
      {count != null && <span className="text-[10px] font-bold opacity-80">{count}</span>}
    </button>
  )
}
