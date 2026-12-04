'use client'

import type { ComponentProps } from 'react'
import { CalendarDays } from 'lucide-react'
import { fmtDate } from '@/components/ui'

export function DateInput({ className, style, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <span className={`relative inline-flex min-w-0 items-center ${className ?? ''}`} style={style}>
      {/* Keep the native picker, keyboard editing and ISO value for saving. */}
      <input type="date" {...props}
        className="peer absolute inset-0 z-10 h-full w-full min-w-0 rounded-[inherit] bg-white opacity-0 focus-visible:opacity-100"
        style={{ padding: 'inherit', color: 'inherit', font: 'inherit' }} />
      <span aria-hidden="true" className="flex w-full items-center justify-between gap-2 whitespace-nowrap tabular-nums peer-focus-visible:invisible">
        {fmtDate(String(props.value ?? '')) || 'GG.AA.YYYY'}
        <CalendarDays size={13} className="shrink-0" />
      </span>
    </span>
  )
}
