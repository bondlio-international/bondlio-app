'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useLookups, citiesFor } from '@/lib/useLookups'
import { Star, X, DoorClosed, AlertCircle } from 'lucide-react'
import { useLang } from '@/lib/LangContext'
import { showName, getLabels } from '@/lib/i18n'
import { notify } from '@/components/Dialogs'
import { AgentSelect } from '@/components/AgentSelect'

export type Employer = {
  id: number
  full_name: string
  phone: string
  email: string
  country: string
  city: string
  district: string
  num_kids: number
  kids_ages: string
  source: string
  blacklist: boolean
  rank: number
  notes: string
  created_at: string
  birth_date: string
  private_room?: boolean
  agent_id?: number | null
}

/** Add / edit employer (shared by the list and the employer card). */
export function EmployerModal({ employer, lookups, onClose, onSave }: {
  employer: Employer | null
  lookups: ReturnType<typeof useLookups>['lookups']
  onClose: () => void
  onSave: () => void
}) {
  const { lang } = useLang()
  const labels = getLabels(lang)
  const L = { ...labels, ...labels.employers }

  const supabase = createClient()
  const [form, setForm] = useState({
    full_name: employer?.full_name ?? '',
    phone: employer?.phone ?? '',
    email: employer?.email ?? '',
    country: employer?.country ?? 'Türkiye',
    city: employer?.city ?? '',
    district: employer?.district ?? '',
    num_kids: employer?.num_kids ?? 1,
    kids_ages: employer?.kids_ages ?? '',
    source: employer?.source ?? '',
    blacklist: employer?.blacklist ?? false,
    private_room: employer?.private_room ?? false,
    rank: employer?.rank ?? 3,
    notes: employer?.notes ?? '',
    birth_date: employer?.birth_date ?? '',
    agent_id: employer?.agent_id ?? null as number | null,
  })
  const [saving, setSaving] = useState(false)
  const set = (field: string, value: unknown) => setForm(f => ({ ...f, [field]: value }))

  // Ülke değişince, o ülkeye ait olmayan şehri temizle
  const setCountry = (value: string) =>
    setForm(f => ({ ...f, country: value, city: citiesFor(lookups, value).some(c => c.name === f.city) ? f.city : '' }))


  const handleSave = async () => {
    if (!form.full_name) return notify('Ad Soyad zorunludur.')
    setSaving(true)
    const payload = { ...form, birth_date: form.birth_date || null, city: form.city || null, source: form.source || null, agent_id: form.agent_id || null }
    if (employer) {
      const { error } = await supabase.from('employers').update(payload).eq('id', employer.id)
      if (error) { notify('Hata: ' + error.message); setSaving(false); return }
    } else {
      const { error } = await supabase.from('employers').insert(payload)
      if (error) { notify('Hata: ' + error.message); setSaving(false); return }
    }
    setSaving(false)
    onSave()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.4)' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6" style={{ borderBottom: '1px solid #ede9e3' }}>
          <h3 className="font-bold text-lg" style={{ color: '#4A4A4A' }}>
            {employer ? L.editTitle : L.newTitle}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
            <X size={18} color="#9CA3AF" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Ad Soyad */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1"> {L.fullName}  *</label>
            <input value={form.full_name} onChange={e => set('full_name', e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-sm outline-none"
              style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
          </div>

          {/* Telefon + Email + Doğum Tarihi */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.phone} </label>
              <input value={form.phone} onChange={e => set('phone', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.email} </label>
              <input value={form.email} onChange={e => set('email', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{lang === 'en' ? 'Date of birth' : 'Doğum Tarihi'}</label>
              <input type="date" value={form.birth_date}
                onChange={e => set('birth_date', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
            </div>
          </div>

          {/* Ülke + Şehir */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.country} </label>
              <select value={form.country} onChange={e => setCountry(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                <option value="">{L.select}</option>
                {lookups.countries.map(c => (
                  <option key={c.id} value={c.name}> {showName(c.name, lookups.countries, lang)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.city} </label>
              <select value={form.city} onChange={e => set('city', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                <option value="">{L.select}</option>
                {citiesFor(lookups, form.country).map(c => (
                  <option key={c.id} value={c.name}> {showName(c.name, lookups.cities, lang)}</option>
                ))}
              </select>
            </div>
          </div>

          {/* İlçe + Kaynak */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.district} </label>
              <input value={form.district} onChange={e => set('district', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.source} </label>
              <select value={form.source} onChange={e => set('source', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                <option value="">{L.select}</option>
                {lookups.sources.map(s => (
                  <option key={s.id} value={s.name}> {showName(s.name, lookups.sources, lang)}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Getiren aracı */}
          <AgentSelect value={form.agent_id} onChange={v => set('agent_id', v)} lang={lang} />

          {/* Çocuk Sayısı + Çocuk Yaşları + Rank */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.numKids} </label>
              <input type="number" min={0} value={form.num_kids}
                onChange={e => set('num_kids', Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.kidsAges} </label>
              <input value={form.kids_ages} onChange={e => set('kids_ages', e.target.value)}
                placeholder="2, 5"
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.rank} </label>
              <div className="flex gap-0.5 mt-1">
                {[1, 2, 3, 4, 5].map(i => (
                  <button key={i} type="button" onClick={() => set('rank', i)}>
                    <Star size={20}
                      fill={i <= form.rank ? '#E8673A' : 'none'}
                      color={i <= form.rank ? '#E8673A' : '#D1D5DB'} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Özellikler */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-2"> {L.features} </label>
            <div className="flex flex-wrap gap-2">
              {[
                { field: 'private_room', icon: DoorClosed, color: '#0EA5E9', trueLabel: L.privateRoom, falseLabel: L.noPrivateRoom },
                { field: 'blacklist', icon: AlertCircle, color: '#EF4444', trueLabel: L.blacklist, falseLabel: L.notBlacklist },
              ].map(item => {
                const checked = !!form[item.field as keyof typeof form]
                const Icon = item.icon
                return (
                  <button key={item.field} type="button" onClick={() => set(item.field, !checked)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-colors"
                    style={{ background: checked ? `${item.color}1a` : '#F7F6FB', border: `1px solid ${checked ? item.color : '#ede9e3'}`, color: checked ? item.color : '#9CA3AF' }}>
                    <Icon size={13} /> {checked ? item.trueLabel : item.falseLabel}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Notlar */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">{L.notes}</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-lg text-sm outline-none resize-none"
              style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
          </div>
        </div>

        <div className="flex gap-3 p-6" style={{ borderTop: '1px solid #ede9e3' }}>
          <button onClick={onClose}
            className="flex-1 py-2 rounded-xl text-sm font-medium"
            style={{ background: '#F7F6FB', color: '#4A4A4A', border: '1px solid #ede9e3' }}>
            {L.cancel}
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 py-2 rounded-xl text-sm font-medium text-white hover:opacity-90"
            style={{ background: '#E8673A' }}>
            {saving ? L.saving : L.save}
          </button>
        </div>
      </div>
    </div>
  )
}