'use client'

import { useRef, useState, type ComponentProps } from 'react'
import { CalendarDays } from 'lucide-react'
import { fmtDate } from '@/components/ui'
import { useLang } from '@/lib/LangContext'

type Props = Omit<ComponentProps<'input'>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'> & {
  value: string
  min?: string
  max?: string
  onValueChange: (value: string) => void
}

function dateFromText(text: string) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text)
  if (!match || match[3] === '0000') return null
  const value = `${match[3]}-${match[2]}-${match[1]}`
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null
}

export function DateInput({ className, style, value, min, max, onValueChange, onBlur, ...props }: Props) {
  const { lang } = useLang()
  const picker = useRef<HTMLInputElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<{ source: string; text: string } | null>(null)
  const text = draft?.source === value ? draft.text : fmtDate(value)
  const withinBounds = (date: string) => (!min || date >= min) && (!max || date <= max)
  const parsedDate = dateFromText(text)

  function editDate(input: string) {
    const digits = input.replace(/\D/g, '').slice(0, 8)
    const text = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('.')
    const date = dateFromText(text)
    const next = text === '' ? '' : date && withinBounds(date) ? date : null
    setDraft({ source: next ?? value, text })
    if (next != null && next !== value) onValueChange(next)
  }

  return (
    <span data-date className={`relative inline-flex min-w-0 max-w-full items-center gap-1 ${className ?? ''}`} style={style}>
      <input {...props} data-keep ref={field} type="text" inputMode="numeric" value={text} placeholder="dd.mm.yyyy"
        aria-invalid={text.length === 10 && (parsedDate == null || !withinBounds(parsedDate))}
        className="min-w-0 flex-1 bg-transparent tabular-nums outline-none aria-invalid:text-red-700"
        style={{ font: 'inherit' }}
        size={10} onChange={event => editDate(event.target.value)}
        onBlur={event => { setDraft(null); onBlur?.(event) }} />
      <input data-keep ref={picker} type="date" value={value || ''} min={min} max={max}
        tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute bottom-0 right-0 size-px opacity-0"
        onChange={event => { setDraft(null); onValueChange(event.target.value) }} />
      <button type="button" disabled={props.disabled || props.readOnly}
        aria-label={lang === 'en' ? 'Open calendar' : 'Takvimi aç'}
        className="inline-flex shrink-0 items-center rounded text-gray-600 hover:bg-gray-100"
        onClick={event => {
          event.preventDefault()
          try {
            if (picker.current?.showPicker) picker.current.showPicker()
            else field.current?.focus()
          } catch {
            field.current?.focus()
          }
        }}>
        <CalendarDays size={13} aria-hidden="true" />
      </button>
    </span>
  )
}
