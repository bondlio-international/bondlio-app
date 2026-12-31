'use client'

import { Toggle } from '@/components/FormParts'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useLookups, citiesFor } from '@/lib/useLookups'
import { X } from 'lucide-react'
import { showName, getLabels } from '@/lib/i18n'
import { notify } from '@/components/Dialogs'
import { SearchSelect } from '@/components/SearchSelect'
import { plainName } from '@/lib/plain-text'

export type Agent = {
  id: number
  full_name: string
  phone: string
  email: string
  nationality: string
  country: string
  city: string
  default_rate: number
  active: boolean
  notes: string
  created_at: string
}

/** Add / edit agent (shared by the list and the agent card). */
export function AgentModal({ agent, lookups, lang, onClose, onSave }: {
  agent: Agent | null
  lookups: ReturnType<typeof useLookups>['lookups']
  lang: string
  onClose: () => void
  onSave: () => void
}) {
  const supabase = createClient()
  const labels = getLabels(lang)
  const L = { ...labels, ...labels.agents }

  const [form, setForm] = useState({
    full_name: agent?.full_name ?? '',
    phone: agent?.phone ?? '',
    email: agent?.email ?? '',
    nationality: agent?.nationality ?? '',
    country: agent?.country ?? '',
    city: agent?.city ?? '',
    default_rate: agent?.default_rate ?? 10,
    active: agent?.active ?? true,
    notes: agent?.notes ?? '',
  })
  const [saving, setSaving] = useState(false)
  const set = (field: string, value: unknown) => setForm(f => ({ ...f, [field]: value }))

  // Ülke değişince, o ülkeye ait olmayan şehri temizle
  const setCountry = (value: string) =>
    setForm(f => ({ ...f, country: value, city: citiesFor(lookups, value).some(c => c.name === f.city) ? f.city : '' }))

  const handleSave = async () => {
    if (!form.full_name) return notify(L.nameRequired)
    setSaving(true)
    if (agent) {
      const { error } = await supabase.from('agents').update({ ...form, full_name: plainName(form.full_name) }).eq('id', agent.id)
      if (error) { notify(L.errorPrefix + error.message); setSaving(false); return }
    } else {
      const { error } = await supabase.from('agents').insert({ ...form, full_name: plainName(form.full_name) })
      if (error) { notify(L.errorPrefix + error.message); setSaving(false); return }
    }
    setSaving(false)
    onSave()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.4)' }}>
      <div className="pop w-full max-w-lg">

        <div className="pop-head">
          <h3>
            {agent ? L.editAgent : L.newAgent}
          </h3>
          <button type="button" onClick={onClose} aria-label={lang === 'en' ? 'Close' : 'Kapat'}><X size={18} strokeWidth={1.5} color="var(--muted)" />
          </button>
        </div>

        <div className="pop-body space-y-4">
          <div>
            <label className="block text-xs text-[var(--muted)] mb-1.5">{L.fullName} *</label>
            <input value={form.full_name} onChange={e => set('full_name', e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-sm outline-none"
              style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">{L.phone}</label>
              <input value={form.phone} onChange={e => set('phone', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">{L.email}</label>
              <input value={form.email} onChange={e => set('email', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">{L.nationality}</label>
              <SearchSelect value={form.nationality} onChange={e => set('nationality', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                <option value="">{L.select}</option>
                {lookups.nationalities.map(n => (
                  <option key={n.id} value={n.name}>
                    {showName(n.name, lookups.nationalities, lang)}
                  </option>
                ))}
              </SearchSelect>
            </div>
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">{L.country}</label>
              <SearchSelect value={form.country} onChange={e => setCountry(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                <option value="">{L.select}</option>
                {lookups.countries.map(c => (
                  <option key={c.id} value={c.name}>
                    {showName(c.name, lookups.countries, lang)}
                  </option>
                ))}
              </SearchSelect>
            </div>
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">{L.city}</label>
              <SearchSelect value={form.city} onChange={e => set('city', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                <option value="">{lang === 'en' ? 'Select' : 'Seçiniz'}</option>
                {citiesFor(lookups, form.country).map(c => (
                  <option key={c.id} value={c.name}>{showName(c.name, lookups.cities, lang)}</option>
                ))}
              </SearchSelect>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">{L.defaultRate}</label>
              <input type="number" min={0} max={100} value={form.default_rate}
                onChange={e => set('default_rate', Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            <div className="flex items-end pb-2">
              <Toggle on={!!form.active} onChange={v => set('active', v)} color="#8bd1a5" offRed label={form.active ? L.active : L.passive} />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[var(--muted)] mb-1.5">{L.notes}</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-lg text-sm outline-none resize-none"
              style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
          </div>
        </div>

        <div className="pop-foot">
          <button type="button" onClick={onClose} className="pop-cancel">{L.cancel}</button>
          <button type="button" onClick={handleSave} disabled={saving} className="pop-save">{saving ? L.saving : L.save}</button>
        </div>
      </div>
    </div>
  )
}