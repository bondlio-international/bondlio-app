'use client'

import { useState } from 'react'
import { DateInput } from '@/components/DateInput'
import { SearchSelect } from '@/components/SearchSelect'
import { createClient } from '@/lib/supabase/client'
import { useLookups, citiesFor } from '@/lib/useLookups'
import { Star, X, DoorClosed, AlertCircle, TriangleAlert } from 'lucide-react'
import { useLang } from '@/lib/LangContext'
import { showName, getLabels } from '@/lib/i18n'
import { askConfirm, notify } from '@/components/Dialogs'
import { SamePhoneHint } from '@/components/SamePhoneHint'
import { findSamePhone, samePhoneText } from '@/lib/same-phone'
import { AgentSelect } from '@/components/AgentSelect'
import { formatChildAges, isChildBirthDate, splitChildAges, todayForChildAges } from '@/lib/child-ages'
import { CAREGIVER_HISTORY, CAREGIVER_HISTORY_KEYS } from '@/lib/web-leads'
import { plainName } from '@/lib/plain-text'

export type Employer = {
  id: number
  full_name: string
  phone: string
  whatsapp_phone: string | null
  email: string
  country: string
  origin_country?: string | null
  city: string
  district: string
  num_kids: number
  kids_ages: string
  source: string
  blacklist: boolean
  yellow_card: boolean
  rank: number
  notes: string
  created_at: string
  birth_date: string
  private_room?: boolean
  caregiver_history?: string | null
  other_caregiver?: boolean | null
  agent_id?: number | null
}

/** Add / edit employer (shared by the list and the employer card). */
export function EmployerModal({ employer, lookups, onClose, onSave }: {
  employer: Employer | null
  lookups: ReturnType<typeof useLookups>['lookups']
  onClose: () => void
  onSave: () => void
}) {
  const { lang, agentId: myAgent } = useLang()
  const labels = getLabels(lang)
  const L = { ...labels, ...labels.employers }

  const supabase = createClient()
  const [form, setForm] = useState({
    full_name: employer?.full_name ?? '',
    phone: employer?.phone ?? '',
    whatsapp_phone: employer?.whatsapp_phone ?? '',
    email: employer?.email ?? '',
    country: employer?.country ?? 'Türkiye',
    origin_country: employer?.origin_country || 'Türkiye',
    city: employer?.city ?? '',
    district: employer?.district ?? '',
    num_kids: employer?.num_kids ?? 1,
    source: employer?.source ?? '',
    blacklist: employer?.blacklist ?? false,
    yellow_card: employer?.yellow_card ?? false,
    private_room: employer ? (employer.private_room ?? false) : true,
    caregiver_history: employer?.caregiver_history ?? '',
    other_caregiver: employer?.other_caregiver ?? null as boolean | null,
    rank: employer?.rank ?? 3,
    notes: employer?.notes ?? '',
    birth_date: employer?.birth_date ?? '',
    agent_id: (employer ? employer.agent_id : myAgent) ?? null as number | null,
  })
  const [saving, setSaving] = useState(false)
  const [childAges, setChildAges] = useState(() => splitChildAges(employer?.kids_ages ?? ''))
  const today = todayForChildAges()
  const set = (field: string, value: unknown) => setForm(f => ({ ...f, [field]: value }))
  const setChildBirthDate = (index: number, date: string) => {
    setChildAges(ages => {
      const next = [...ages]
      next[index] = date
      return next
    })
  }

  // Ülke değişince, o ülkeye ait olmayan şehri temizle
  const setCountry = (value: string) =>
    setForm(f => ({ ...f, country: value, city: citiesFor(lookups, value).some(c => c.name === f.city) ? f.city : '' }))


  const handleSave = async () => {
    if (!form.full_name) return notify('Ad Soyad zorunludur.')
    const agesToSave = form.num_kids === employer?.num_kids ? childAges : childAges.slice(0, form.num_kids)
    if (form.num_kids > 0 && agesToSave.some(age => isChildBirthDate(age) && age > today)) {
      return notify(lang === 'en' ? 'A child’s date of birth cannot be in the future.' : 'Çocuğun doğum tarihi gelecekte olamaz.')
    }
    setSaving(true)
    // Aynı telefon başka işverendeyse sor (yeni kayıtta ya da numara değişince)
    if (!employer || form.phone !== (employer.phone ?? '') || form.whatsapp_phone !== (employer.whatsapp_phone ?? '')) {
      const owner = await findSamePhone('employers', [form.phone, form.whatsapp_phone], employer?.id)
      if (owner && !await askConfirm(`${samePhoneText('employers', owner, lang)} ${lang === 'en' ? 'Save anyway?' : 'Yine de kaydedilsin mi?'}`)) { setSaving(false); return }
    }
    const payload = {
      ...form,
      kids_ages: form.num_kids > 0
        ? agesToSave.join(', ').replace(/(?:, )+$/, '')
        : '',
      whatsapp_phone: form.whatsapp_phone.trim() || null,
      birth_date: form.birth_date || null,
      origin_country: form.origin_country || null,
      city: form.city || null,
      source: form.source || null,
      caregiver_history: form.caregiver_history || null,
      agent_id: form.agent_id || null,
      full_name: plainName(form.full_name),
    }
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
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex shrink-0 items-center justify-between p-6" style={{ borderBottom: '1px solid var(--line)' }}>
          <h3 className="font-bold text-lg" style={{ color: 'var(--tx)' }}>
            {employer ? L.editTitle : L.newTitle}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
            <X size={18} color="var(--muted)" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-6 space-y-4">
          <div className="grid grid-cols-2 items-end gap-3 rounded-xl p-3 bg-[rgba(80,200,200,0.07)] border border-[rgba(80,200,200,0.20)] sm:grid-cols-[2fr_1fr_1fr]">
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <label htmlFor="employer-full-name" className="block text-xs font-medium text-gray-500 mb-1">{L.fullName} *</label>
              <input id="employer-full-name" value={form.full_name} onChange={e => set('full_name', e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            <div className="min-w-0">
              <label htmlFor="employer-origin-country" className="block text-xs font-medium text-gray-500 mb-1">{lang === 'en' ? 'Country of origin' : 'Uyruk / Memleket'}</label>
              <SearchSelect id="employer-origin-country" value={form.origin_country} onChange={e => set('origin_country', e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                {lookups.countries.map(c => (
                  <option key={c.id} value={c.name}>{showName(c.name, lookups.countries, lang)}</option>
                ))}
              </SearchSelect>
            </div>
            <div className="min-w-0">
              <AgentSelect value={form.agent_id} onChange={v => set('agent_id', v)} lang={lang} />
            </div>
          </div>

          <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.phone} </label>
              <input value={form.phone} onChange={e => set('phone', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            <div>
              <label htmlFor="employer-whatsapp-phone" className="block text-xs font-medium text-gray-500 mb-1">
                {lang === 'en' ? 'WhatsApp number' : 'WhatsApp Numarası'}
              </label>
              <input id="employer-whatsapp-phone" type="tel" placeholder="+90 5XX XXX XX XX"
                value={form.whatsapp_phone} onChange={e => set('whatsapp_phone', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.email} </label>
              <input value={form.email} onChange={e => set('email', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-medium text-gray-500 mb-1">{lang === 'en' ? 'Date of birth' : 'Doğum Tarihi'}</label>
              <DateInput value={form.birth_date}
                onValueChange={value => set('birth_date', value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
          </div>

          <SamePhoneHint table="employers" phones={[form.phone, form.whatsapp_phone]} exceptId={employer?.id} lang={lang} />

          {/* Adres ve kaynak */}
          <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.country} </label>
              <SearchSelect value={form.country} onChange={e => setCountry(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                <option value="">{L.select}</option>
                {lookups.countries.map(c => (
                  <option key={c.id} value={c.name}> {showName(c.name, lookups.countries, lang)}</option>
                ))}
              </SearchSelect>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.city} </label>
              <SearchSelect value={form.city} onChange={e => set('city', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                <option value="">{L.select}</option>
                {citiesFor(lookups, form.country).map(c => (
                  <option key={c.id} value={c.name}> {showName(c.name, lookups.cities, lang)}</option>
                ))}
              </SearchSelect>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.district} </label>
              <input value={form.district} onChange={e => set('district', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.source} </label>
              <SearchSelect value={form.source} onChange={e => set('source', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                <option value="">{L.select}</option>
                {lookups.sources.map(s => (
                  <option key={s.id} value={s.name}> {showName(s.name, lookups.sources, lang)}</option>
                ))}
              </SearchSelect>
            </div>
          </div>

          <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-[6rem_minmax(0,1fr)_auto]">
            <div>
              <label htmlFor="employer-num-kids" className="block text-xs font-medium text-gray-500 mb-1">{L.numKids}</label>
              <input id="employer-num-kids" type="number" min={0} step={1} value={form.num_kids}
                onChange={e => {
                  const count = Math.max(0, Math.trunc(e.target.valueAsNumber || 0))
                  set('num_kids', count)
                }}
                className="w-20 max-w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
            </div>
            {form.num_kids > 0 && (
              <fieldset className="col-span-2 min-w-0 sm:col-span-1">
                <legend className="mb-1 text-xs font-medium text-gray-500">{lang === 'en' ? 'Children’s dates of birth' : 'Çocukların Doğum Tarihleri'}</legend>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                  {Array.from({ length: form.num_kids }, (_, index) => {
                    const storedAge = childAges[index] ?? ''
                    const birthDate = isChildBirthDate(storedAge) ? storedAge : ''
                    const child = lang === 'en' ? `Child ${index + 1}` : `${index + 1}. çocuk`
                    return (
                      <div key={index} className="min-w-0 text-xs text-gray-500">
                        <DateInput id={`employer-child-birth-date-${index}`} max={today} value={birthDate}
                          onValueChange={value => setChildBirthDate(index, value)}
                          className="w-full rounded-lg border border-[var(--line)] px-2 py-2 text-sm text-gray-700" />
                        <label htmlFor={`employer-child-birth-date-${index}`} className="mt-1 block">{child}{storedAge ? ` – ${formatChildAges(storedAge, lang, today)}` : ''}</label>
                      </div>
                    )
                  })}
                </div>
              </fieldset>
            )}
            <div className="col-start-2 row-start-1 sm:col-start-3">
              <label className="block text-xs font-medium text-gray-500 mb-1"> {L.rank} </label>
              <div className="flex gap-0.5 mt-1">
                {[1, 2, 3, 4, 5].map(i => (
                  <button key={i} type="button" onClick={() => set('rank', i)}>
                    <Star size={20}
                      fill={i <= form.rank ? 'var(--brand)' : 'none'}
                      color={i <= form.rank ? 'var(--brand)' : 'rgba(255,255,255,0.22)'} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Bakıcı geçmişi */}
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="employer-caregiver-history" className="block text-xs font-medium text-gray-500 mb-1">{lang === 'en' ? 'Caregiver history' : 'Bakıcı Geçmişi'}</label>
            <SearchSelect id="employer-caregiver-history" value={form.caregiver_history} onChange={e => set('caregiver_history', e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-sm outline-none"
              style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
              <option value="">{L.select}</option>
              {CAREGIVER_HISTORY_KEYS.map(k => (
                <option key={k} value={k}>{lang === 'en' ? CAREGIVER_HISTORY[k].en : CAREGIVER_HISTORY[k].tr}</option>
              ))}
            </SearchSelect>
          </div>
          <div>
            <label htmlFor="employer-other-caregiver" className="block text-xs font-medium text-gray-500 mb-1">{lang === 'en' ? 'Another caregiver at home' : 'Evde Başka Bakıcı'}</label>
            <SearchSelect id="employer-other-caregiver" value={form.other_caregiver == null ? '' : String(form.other_caregiver)}
              onChange={e => set('other_caregiver', e.target.value === '' ? null : e.target.value === 'true')}
              className="w-full px-3 py-2 rounded-lg text-sm outline-none"
              style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
              <option value="">{L.select}</option>
              <option value="true">{lang === 'en' ? 'Yes' : 'Var'}</option>
              <option value="false">{lang === 'en' ? 'No' : 'Yok'}</option>
            </SearchSelect>
          </div>
          </div>

          {/* Özellikler */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-2"> {L.features} </label>
            <div className="flex flex-wrap gap-2">
              {[
                { field: 'private_room', icon: DoorClosed, color: '#0EA5E9', trueLabel: L.privateRoom, falseLabel: L.noPrivateRoom },
                { field: 'yellow_card', icon: TriangleAlert, color: '#d0b183', trueLabel: lang === 'en' ? 'Yellow Card' : 'Sarı Kart', falseLabel: lang === 'en' ? 'Yellow Card' : 'Sarı Kart' },
                { field: 'blacklist', icon: AlertCircle, color: '#f7a2a2', trueLabel: L.blacklist, falseLabel: L.notBlacklist },
              ].map(item => {
                const checked = !!form[item.field as keyof typeof form]
                const Icon = item.icon
                return (
                  <button key={item.field} type="button" aria-pressed={checked} onClick={() => set(item.field, !checked)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-colors"
                    style={{ background: checked ? `color-mix(in srgb, ${item.color} 10%, transparent)` : 'var(--bg2)', border: `1px solid ${checked ? item.color : 'var(--line)'}`, color: checked ? item.color : 'var(--muted)' }}>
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
              rows={3}
              className="w-full min-h-[5rem] max-h-[24rem] px-3 py-2 rounded-lg text-sm outline-none resize-y [field-sizing:content]"
              style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
          </div>
        </div>

        <div className="flex justify-end shrink-0 gap-3 p-6" style={{ borderTop: '1px solid var(--line)' }}>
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
