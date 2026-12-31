'use client'

// Web İşveren / Web Aday: siteden gelen kaydın düzeltilebilen alanları için küçük düzenleme penceresi.

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { C } from '@/components/ui'
import { SearchSelect } from '@/components/SearchSelect'

export type EditField = {
  key: string
  label: string
  type?: 'text' | 'number' | 'date' | 'textarea' | 'select'
  options?: [string, string][]
  required?: boolean
  max?: number
  /** İki sütunlu düzende tam genişlik */
  wide?: boolean
}

type Values = Record<string, string | number | null>

export function WebRecordEdit({ title, fields, initial, lang, onSave, onClose }: {
  title: string
  fields: EditField[]
  initial: Values
  lang: string
  onSave: (patch: Values) => Promise<string | null>
  onClose: () => void
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map(f => [f.key, initial[f.key] == null ? '' : String(initial[f.key])])))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function save() {
    const missing = fields.find(f => f.required && !values[f.key].trim())
    if (missing) return setError(`${missing.label}: ${lang === 'en' ? 'required' : 'zorunlu'}`)
    const patch: Values = {}
    for (const f of fields) {
      const v = values[f.key].trim()
      patch[f.key] = v === '' ? null : f.type === 'number' ? Number(v) : v
      if (f.type === 'number' && v !== '' && !Number.isFinite(patch[f.key] as number)) {
        return setError(`${f.label}: ${lang === 'en' ? 'not a number' : 'sayı olmalı'}`)
      }
    }
    setSaving(true)
    const err = await onSave(patch)
    setSaving(false)
    if (err) setError(err)
  }

  const input = 'w-full rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-orange-200'
  const style = { background: C.bg, border: `1px solid ${C.border}`, color: C.text }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.35)' }} onMouseDown={onClose}>
      <div className="pop w-full max-w-xl" onMouseDown={e => e.stopPropagation()}>
        <div className="pop-head">
          <h3>{title}</h3>
          <button onClick={onClose} className="p-1" aria-label={lang === 'en' ? 'Close' : 'Kapat'}>
            <X size={16} color={C.muted} />
          </button>
        </div>
        <div className="pop-body grid grid-cols-1 sm:grid-cols-2 gap-3">
          {fields.map(f => (
            <label key={f.key} className={`block ${f.wide || f.type === 'textarea' ? 'sm:col-span-2' : ''}`}>
              <span className="text-xs font-medium" style={{ color: C.muted }}>{f.label}{f.required ? ' *' : ''}</span>
              {f.type === 'textarea' ? (
                <textarea rows={3} maxLength={f.max} value={values[f.key]} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))}
                  className={`${input} mt-1 resize-y`} style={style} />
              ) : f.type === 'select' ? (
                <div className="mt-1"><SearchSelect value={values[f.key]} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} className={input} style={style}>
                  {!f.required && <option value="">—</option>}
                  {f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </SearchSelect></div>
              ) : (
                <input type={f.type ?? 'text'} maxLength={f.max} value={values[f.key]} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))}
                  className={`${input} mt-1`} style={style} />
              )}
            </label>
          ))}
        </div>
        {error && <p className="px-6 text-sm" style={{ color: C.red }}>{error}</p>}
        <div className="pop-foot">
          <button type="button" onClick={onClose} className="pop-cancel">{lang === 'en' ? 'Cancel' : 'Vazgeç'}</button>
          <button type="button" onClick={save} disabled={saving} className="pop-save">{saving ? '…' : lang === 'en' ? 'Save' : 'Kaydet'}</button>
        </div>
      </div>
    </div>
  )
}
