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
      <div role="dialog" aria-modal="true" className={`pop w-full ${wide ? 'max-w-2xl' : 'max-w-lg'}`} onMouseDown={e => e.stopPropagation()}>
        <div className="pop-head">
          {icon}<h3>{title}</h3>
          <button type="button" onClick={onClose} disabled={saving} aria-label={tx(lang, 'Kapat', 'Close')}><X size={18} strokeWidth={1.5} color={C.muted} /></button>
        </div>
        <div className="pop-body space-y-4">{children}</div>
        <div className="pop-foot">
          <button type="button" onClick={onClose} disabled={saving} className="pop-cancel">{tx(lang, 'Vazgeç', 'Cancel')}</button>
          <button type="button" onClick={onSave} disabled={saving || disabled} className="pop-save">{saving ? '…' : saveLabel ?? tx(lang, 'Kaydet', 'Save')}</button>
        </div>
      </div>
    </div>
  )
}

export const fieldCls = 'w-full px-3 py-2 rounded-lg text-sm outline-none'
export const fieldSt = { background: C.bg, border: `1px solid ${C.border}`, color: C.text }

export function Field({ label, children, className = '' }: { label: ReactNode; children: ReactNode; className?: string }) {
  return <label className={`block min-w-0 ${className}`}><span className="block text-xs mb-1.5" style={{ color: C.muted }}>{label}</span>{children}</label>
}
