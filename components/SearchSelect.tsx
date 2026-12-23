'use client'

import { Children, isValidElement, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'
import { norm } from '@/components/FilterCombo'

type Opt = { value: string; label: string; hidden: boolean }

const textOf = (n: ReactNode): string =>
  n == null || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(textOf).join('') : typeof n === 'object' ? '' : String(n)

/**
 * Yazarak aranan seçim kutusu. <select> ile aynı kullanılır (içine <option> yazılır),
 * tek fark: kutuya yazınca liste daralır. Liste sayfanın en üstünde açılır, formun kenarında kesilmez.
 */
export function SearchSelect({ id, value, onChange, children, className = '', style, disabled }: {
  id?: string
  value: string | number
  onChange: (e: { target: { value: string } }) => void
  children: ReactNode
  className?: string
  style?: CSSProperties
  disabled?: boolean
}) {
  const listId = useId()
  const input = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const [pos, setPos] = useState<CSSProperties>({})

  const options: Opt[] = []
  Children.forEach(children, c => {
    if (!isValidElement<{ value?: string | number; hidden?: boolean; children?: ReactNode }>(c)) return
    const label = textOf(c.props.children).trim()
    options.push({ value: String(c.props.value ?? label), label, hidden: !!c.props.hidden })
  })
  const chosen = options.find(o => o.value === String(value ?? ''))

  // Yazılanla başlayanlar önce, içinde geçenler sonra
  const n = norm(q.trim())
  const visible = options.filter(o => !o.hidden)
  const found = n ? visible.filter(o => o.value !== '' && norm(o.label).includes(n)) : visible
  const list = n ? [...found.filter(o => norm(o.label).startsWith(n)), ...found.filter(o => !norm(o.label).startsWith(n))] : found

  const show = () => {
    if (open || disabled) return
    setQ(''); setHi(Math.max(0, visible.findIndex(o => o.value === String(value ?? '')))); setOpen(true)
  }
  const hide = () => { setOpen(false); setQ('') }
  const pick = (v: string) => { hide(); if (v !== String(value ?? '')) onChange({ target: { value: v } }) }

  // Kutunun altına (yer yoksa üstüne) yerleş; form kaydırılınca birlikte hareket et
  const place = useMemo(() => () => {
    const r = input.current?.getBoundingClientRect()
    if (!r) return
    const h = window.visualViewport?.height ?? window.innerHeight
    const below = h - r.bottom - 12, above = r.top - 12
    const up = below < 180 && above > below
    const width = Math.min(Math.max(r.width, 180), window.innerWidth - 16)
    setPos({
      left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), width,
      maxHeight: Math.min(260, Math.max(120, up ? above : below)),
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    })
  }, [])
  useLayoutEffect(() => {
    if (!open) return
    place()
    const onScroll = (e: Event) => { if (!panel.current?.contains(e.target as Node)) place() }
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', place)
    window.visualViewport?.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('resize', place)
    }
  }, [open, place])
  useEffect(() => {
    if (open) panel.current?.querySelector('[data-hi="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [open, hi])

  return (
    <div className="relative min-w-0">
      <input ref={input} id={id} disabled={disabled} type="text" autoComplete="off" spellCheck={false}
        role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={open && list[hi] ? `${listId}-${hi}` : undefined}
        value={open ? q : chosen?.label ?? ''}
        placeholder={chosen?.label || options.find(o => o.value === '')?.label || ''}
        onFocus={show} onClick={show} onBlur={hide}
        onChange={e => { setQ(e.target.value); setOpen(true); setHi(0) }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!open) show()
            else setHi(h => Math.max(0, Math.min(h + (e.key === 'ArrowDown' ? 1 : -1), list.length - 1)))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (!open) show()
            else if (list[hi]) pick(list[hi].value)
          } else if (e.key === 'Tab') {
            if (open && q.trim() && list[hi]) pick(list[hi].value)
          } else if (e.key === 'Escape' && open) {
            // yalnızca listeyi kapat, formu değil
            e.nativeEvent.stopPropagation(); hide()
          }
        }}
        className={`${className} truncate`} style={{ ...style, paddingRight: 28, ...(!open && chosen?.value === '' ? { color: 'var(--muted)' } : null) }} />
      <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" color="var(--muted)" />
      {open && createPortal(
        <div ref={panel} id={listId} role="listbox" onMouseDown={e => { e.preventDefault(); e.stopPropagation() }} onClick={e => e.stopPropagation()}
          className="fixed z-[95] overflow-y-auto rounded-xl py-1 shadow-xl"
          style={{ ...pos, background: 'var(--menu-bg)', border: '1px solid var(--line)' }}>
          {list.length === 0 && <p className="px-3 py-2 text-sm" style={{ color: 'var(--muted)' }}>—</p>}
          {list.map((o, i) => {
            const on = o.value === String(value ?? '')
            return (
              <div key={o.value} id={`${listId}-${i}`} role="option" aria-selected={on} data-hi={i === hi}
                onMouseMove={() => { if (i !== hi) setHi(i) }} onClick={() => pick(o.value)}
                className="cursor-pointer px-3 py-1.5 text-sm"
                style={{ background: i === hi ? 'rgba(240,140,95,0.18)' : undefined, color: on ? 'var(--brand)' : o.value === '' ? 'var(--muted)' : 'var(--tx)', fontWeight: on ? 600 : 400 }}>
                {o.label}
              </div>
            )
          })}
        </div>, document.body)}
    </div>
  )
}
