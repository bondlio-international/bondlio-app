'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useLookups, citiesFor } from '@/lib/useLookups'
import { X, Star } from 'lucide-react'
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
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col"
        style={{ maxHeight: '90vh' }}>

        <div className="flex items-center justify-between p-6 flex-shrink-0"
          style={{ borderBottom: '1px solid var(--line)' }}>
          <h3 className="font-bold text-lg" style={{ color: 'var(--tx)' }}>
            {agent ? L.editAgent : L.newAgent}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
            <X size={18} color="var(--muted)" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">{L.fullName} *</label>
            <input value={form.full_name} onChange={e => set('full_name', e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-sm outline-none"
              style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.phone}</label>
              <input value={form.phone} onChange={e => set('phone', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.email}</label>
              <input value={form.email} onChange={e => set('email', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.nationality}</label>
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
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.country}</label>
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
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.city}</label>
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
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.defaultRate}</label>
              <input type="number" min={0} max={100} value={form.default_rate}
                onChange={e => set('default_rate', Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-lg transition-colors"
                style={{
                  background: form.active ? 'rgba(240,253,244,0.13)' : 'var(--bg2)',
                  border: `1px solid ${form.active ? '#10B981' : 'var(--line)'}`
                }}>
                <input type="checkbox" className="hidden"
                  checked={form.active}
                  onChange={e => set('active', e.target.checked)} />
                <Star size={14} color={form.active ? '#10B981' : 'var(--muted)'} />
                <span className="text-xs" style={{ color: form.active ? '#10B981' : 'var(--tx)' }}>
                  {form.active ? L.active : L.passive}
                </span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">{L.notes}</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-lg text-sm outline-none resize-none"
              style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
          </div>
        </div>

        <div className="flex justify-end gap-3 p-6 flex-shrink-0" style={{ borderTop: '1px solid var(--line)' }}>
          <button onClick={onClose}
            className="px-6 py-2 rounded-xl text-sm font-medium"
            style={{ background: 'var(--bg2)', color: 'var(--tx)', border: '1px solid var(--line)' }}>
            {L.cancel}
          </button>
          <button onClick={handleSave} disabled={saving}
            className="px-6 py-2 rounded-xl text-sm font-medium text-white hover:opacity-90"
            style={{ background: 'var(--brand)', boxShadow: '0 6px 20px rgba(240,140,95,0.35)' }}>
            {saving ? L.saving : L.save}
          </button>
        </div>
      </div>
    </div>
  )
}