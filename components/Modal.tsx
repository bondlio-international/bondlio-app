'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { C, tx } from '@/components/ui'

/** Form penceresi: başlık, kaydırılan gövde, sağ altta Vazgeç / Kaydet. */
export function Modal({ title, icon, lang, children, onClose, onSave, saveLabel, saving, disabled, wide }: {
  title: ReactNode; icon?: ReactNode; lang: string; children: ReactNode; onClose: () => void
  onSave: () => void; saveLabel?: string; saving?: boolean; disabled?: boolean; wide?: boolean
}) {
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-2 sm:p-4" style={{ background: 'rgba(0,0,0,0.5)' }}
      onMouseDown={() => { if (!saving) onClose() }}>
      <div role="dialog" aria-modal="true" className={`rounded-2xl shadow-2xl w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[94dvh] flex flex-col`}
        style={{ background: 'var(--menu-bg)', border: `1px solid ${C.border}` }} onMouseDown={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 sm:px-5 py-3" style={{ borderBottom: `1px solid ${C.border}` }}>
          {icon}<h3 className="font-bold flex-1" style={{ color: C.text }}>{title}</h3>
          <button type="button" onClick={onClose} disabled={saving} aria-label={tx(lang, 'Kapat', 'Close')}><X size={18} color={C.muted} /></button>
        </div>
        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto">{children}</div>
        <div className="flex justify-end gap-2 px-4 sm:px-5 py-3" style={{ borderTop: `1px solid ${C.border}` }}>
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 rounded-xl text-sm font-medium"
            style={{ background: C.bg, color: C.text, border: `1px solid ${C.border}` }}>{tx(lang, 'Vazgeç', 'Cancel')}</button>
          <button type="button" onClick={onSave} disabled={saving || disabled} className="px-5 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50"
            style={{ background: C.brand }}>{saving ? '…' : saveLabel ?? tx(lang, 'Kaydet', 'Save')}</button>
        </div>
      </div>
    </div>
  )
}

export const fieldCls = 'w-full px-3 py-2 rounded-lg text-sm outline-none'
export const fieldSt = { background: C.bg, border: `1px solid ${C.border}`, color: C.text }

export function Field({ label, children, className = '' }: { label: ReactNode; children: ReactNode; className?: string }) {
  return <label className={`block min-w-0 ${className}`}><span className="block text-xs font-medium mb-1" style={{ color: C.muted }}>{label}</span>{children}</label>
}
