'use client'

import { useState } from 'react'
import { DateInput } from '@/components/DateInput'
import { SearchSelect } from '@/components/SearchSelect'
import { createClient } from '@/lib/supabase/client'
import { useLookups, citiesFor } from '@/lib/useLookups'
import { Star, X, FolderOpen, Cigarette, Wine, Waves, Sparkles, PawPrint, ArrowRightFromLine, AlertCircle } from 'lucide-react'
import { useLang } from '@/lib/LangContext'
import { showName, getLabels } from '@/lib/i18n'
import { countryFromNationality } from '@/lib/candidate-origin'
import { notify } from '@/components/Dialogs'
import { SamePhoneHint } from '@/components/SamePhoneHint'
import { createDriveFolder } from '@/lib/drive-folder'
import { findSamePhone, samePhoneText } from '@/lib/same-phone'
import { AgentSelect } from '@/components/AgentSelect'
import { plainName } from '@/lib/plain-text'

export type Candidate = {
  id: number
  full_name: string
  phone: string
  whatsapp_phone: string | null
  email: string
  nationality: string
  religion: string
  religion_consent_at?: string | null
  languages: string[]
  legal_status: string
  availability: string
  skills: string[]
  rank: number
  blacklist: boolean
  origin_city: string
  origin_country: string
  source?: string | null
  current_country: string
  current_city: string
  current_district: string | null
  work_type: string
  salary_currency: string
  expected_salary: number
  can_swim: boolean
  smokes: boolean
  drinks: boolean
  tattoo: boolean
  married: boolean
  num_children: number
  children_ages: string | null
  available_from: string
  reason_for_leaving: string
  reference_name: string
  reference_contact: string
  documents_url: string
  notes: string
  created_at: string
  pet_ok: boolean
  ok_to_relocate: boolean
  birth_date: string
  turkey_arrival_date: string | null
  agent_id?: number | null
}

/** Add / edit applicant (shared by the list and the applicant card). */
export function CandidateModal({ candidate, lookups, onClose, onSave }: {
  candidate: Candidate | null
  lookups: ReturnType<typeof useLookups>['lookups']
  onClose: () => void
  onSave: () => void
}) {
  const supabase = createClient()

  const { lang, agentId: myAgent } = useLang()
  const labels = getLabels(lang)
  const L = { ...labels, ...labels.candidates }


  const [form, setForm] = useState({
    full_name: candidate?.full_name ?? '',
    phone: candidate?.phone ?? '',
    whatsapp_phone: candidate?.whatsapp_phone ?? '',
    email: candidate?.email ?? '',
    origin_country: candidate?.origin_country || countryFromNationality(candidate?.nationality) || '',
    religion: candidate?.religion ?? '',
    languages: candidate?.languages ?? [],
    legal_status: candidate?.legal_status ?? '',
    availability: candidate?.availability ?? '',
    skills: candidate?.skills ?? [],
    work_type: candidate?.work_type ?? '',
    current_country: candidate?.current_country ?? '',
    current_city: candidate?.current_city ?? '',
    current_district: candidate?.current_district ?? '',
    expected_salary: candidate?.expected_salary ?? '',
    salary_currency: candidate?.salary_currency ?? 'USD',
    rank: candidate?.rank ?? 3,
    blacklist: candidate?.blacklist ?? false,
    can_swim: candidate?.can_swim ?? false,
    smokes: candidate?.smokes ?? false,
    drinks: candidate?.drinks ?? false,
    tattoo: candidate?.tattoo ?? false,
    pet_ok: candidate?.pet_ok ?? true,
    married: candidate?.married ?? false,
    num_children: candidate?.num_children ?? 0,
    children_ages: candidate?.children_ages ?? '',
    available_from: candidate?.available_from ?? '',
    reason_for_leaving: candidate?.reason_for_leaving ?? '',
    reference_name: candidate?.reference_name ?? '',
    reference_contact: candidate?.reference_contact ?? '',
    documents_url: candidate?.documents_url ?? '',
    notes: candidate?.notes ?? '',
    ok_to_relocate: candidate?.ok_to_relocate ?? false,
    birth_date: candidate?.birth_date ?? '',
    turkey_arrival_date: candidate?.turkey_arrival_date ?? '',
    agent_id: (candidate ? candidate.agent_id : myAgent) ?? null as number | null,
  })
  const [saving, setSaving] = useState(false)
  const set = (field: string, value: unknown) => setForm(f => ({ ...f, [field]: value }))
  // Ülke değişince, o ülkeye ait olmayan şehri temizle
  const setCountry = (value: string) =>
    setForm(f => ({
      ...f,
      current_country: value,
      current_city: citiesFor(lookups, value).some(c => c.name === f.current_city) ? f.current_city : '',
      current_district: value === f.current_country ? f.current_district : '',
    }))

  const toggleArray = (field: 'skills' | 'languages', value: string) => {
    setForm(f => ({
      ...f,
      [field]: f[field].includes(value)
        ? f[field].filter((v: string) => v !== value)
        : [...f[field], value]
    }))
  }

  const handleSave = async () => {
    if (!form.full_name) return notify('Ad Soyad zorunludur.')
    setSaving(true)
    const payload = {
      ...form,
      expected_salary: form.expected_salary ? Number(form.expected_salary) : null,
      num_children: Number(form.num_children),
      children_ages: form.num_children > 0 ? form.children_ages.trim() || null : null,
      whatsapp_phone: form.whatsapp_phone.trim() || null,
      available_from: form.available_from || null,
      birth_date: form.birth_date || null,
      turkey_arrival_date: form.turkey_arrival_date || null,
      origin_country: form.origin_country || null,
      current_country: form.current_country || null,
      current_city: form.current_city || null,
      current_district: form.current_district.trim() || null,
      legal_status: form.legal_status || null,
      religion: form.religion || null,
      work_type: form.work_type || null,
      agent_id: form.agent_id || null,
      full_name: plainName(form.full_name),
    }
    if (candidate) {
      const { error } = await supabase.from('candidates').update(payload).eq('id', candidate.id)
      if (error) { showSaveError(error.message); return }
    } else {
      const { data, error } = await supabase.from('candidates').insert(payload).select().single()
      if (error) { showSaveError(error.message); return }

      // Yeni aday → Drive klasörü oluştur
      if (data) {
        if (!await createDriveFolder(data.id, data.full_name)) notify(lang === 'en' ? 'Applicant created, but the Drive folder could not be created.' : 'Aday açıldı ama Drive klasörü oluşturulamadı.')
      }
    }


    setSaving(false)
    onSave()
  }

  const showSaveError = async (message: string) => {
    setSaving(false)
    if (message === 'candidate_phone_already_exists') {
      const owner = await findSamePhone('candidates', [form.phone, form.whatsapp_phone], candidate?.id)
      if (owner) return notify(samePhoneText('candidates', owner, lang))
      notify(lang === 'en'
        ? 'This phone or WhatsApp number is already linked to another applicant. Check the existing record.'
        : 'Bu telefon veya WhatsApp numarası başka bir adayda kayıtlı. Mevcut aday kaydını kontrol edin.')
      return
    }
    notify((lang === 'en' ? 'Error: ' : 'Hata: ') + message)
  }

  const traits = [
    { field: 'can_swim', trueLabel: L.canSwim, falseLabel: L.cannotSwim, icon: Waves },
    { field: 'smokes', trueLabel: L.smokes, falseLabel: L.notSmokes, icon: Cigarette },
    { field: 'drinks', trueLabel: L.drinks, falseLabel: L.notDrinks, icon: Wine },
    { field: 'tattoo', trueLabel: L.hasTattoo, falseLabel: L.noTattoo, icon: Sparkles },
    { field: 'married', trueLabel: L.married, falseLabel: L.single, icon: Star },
    { field: 'pet_ok', trueLabel: L.petOk, falseLabel: L.petNotOk, icon: PawPrint },
    { field: 'ok_to_relocate', trueLabel: L.okToRelocate, falseLabel: L.notOkToRelocate, icon: ArrowRightFromLine },
    { field: 'blacklist', trueLabel: L.blacklist, falseLabel: L.notBlacklist, icon: AlertCircle },
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.4)' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl flex flex-col"
        style={{ maxHeight: '90vh' }}>

        {/* Sabit Header */}
        <div className="flex items-center justify-between p-6 flex-shrink-0"
          style={{ borderBottom: '1px solid var(--line)' }}>
          <h3 className="font-bold text-lg" style={{ color: 'var(--tx)' }}>
            {candidate ? L.editTitle : L.newTitle}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
            <X size={18} color="var(--muted)" />
          </button>
        </div>

        {/* Scroll İçerik */}
        <div className="overflow-y-auto flex-1">
          <div className="p-6 space-y-5">
            <div className="space-y-3">
              <div className="grid grid-cols-2 items-end gap-3 rounded-xl p-3 bg-[rgba(80,200,200,0.07)] border border-[rgba(80,200,200,0.20)] [&_input]:bg-white sm:grid-cols-[2fr_1fr]">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.fullName} *</label>
                  <input value={form.full_name} onChange={e => set('full_name', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div className="min-w-0">
                  <AgentSelect value={form.agent_id} onChange={v => set('agent_id', v)} lang={lang} />
                </div>
              </div>
              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
                <div className="min-w-0">
                  <label htmlFor="candidate-whatsapp-phone" className="block text-xs font-medium text-gray-500 mb-1">
                    {lang === 'en' ? 'WhatsApp number' : 'WhatsApp Numarası'}
                  </label>
                  <input id="candidate-whatsapp-phone" type="tel" placeholder="+90 5XX XXX XX XX"
                    value={form.whatsapp_phone} onChange={e => set('whatsapp_phone', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.phone}</label>
                  <input value={form.phone} onChange={e => set('phone', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.email}</label>
                  <input type="email" value={form.email} onChange={e => set('email', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{lang === 'en' ? 'Country of origin' : 'Uyruk / Memleket Ülkesi'}</label>
                  <SearchSelect value={form.origin_country} onChange={e => set('origin_country', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                    <option value="">{labels.select}</option>
                    {lookups.countries.map(n => (
                      <option key={n.id} value={n.name}>{showName(n.name, lookups.countries, lang)}</option>
                    ))}
                  </SearchSelect>
                </div>
              </div>
              <SamePhoneHint table="candidates" phones={[form.phone, form.whatsapp_phone]} exceptId={candidate?.id} lang={lang} />
              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.currentCountry}</label>
                  <SearchSelect value={form.current_country} onChange={e => setCountry(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                    <option value="">{labels.select}</option>
                    {lookups.countries.map(c => (
                      <option key={c.id} value={c.name}>{showName(c.name, lookups.countries, lang)}</option>
                    ))}
                  </SearchSelect>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.currentCity}</label>
                  <SearchSelect value={form.current_city} onChange={e => setForm(f => ({ ...f, current_city: e.target.value, current_district: '' }))}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                    <option value="">{L.select}</option>
                    {citiesFor(lookups, form.current_country).map(c => (
                      <option key={c.id} value={c.name}>
                        {lang === 'en' ? (c.name_en || c.name) : c.name}
                      </option>
                    ))}
                  </SearchSelect>
                </div>
                <div className="min-w-0">
                  <label htmlFor="candidate-current-district" className="block text-xs font-medium text-gray-500 mb-1">
                    {lang === 'en' ? 'District' : 'Semt'}
                  </label>
                  <input id="candidate-current-district" value={form.current_district}
                    onChange={e => set('current_district', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
              </div>
              <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,0.8fr)]">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{lang === 'en' ? 'Date of birth' : 'Doğum Tarihi'}</label>
                  <DateInput value={form.birth_date}
                    onValueChange={value => set('birth_date', value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div className="min-w-0">
                  <label htmlFor="candidate-turkey-arrival-date" className="block text-xs font-medium text-gray-500 mb-1">
                    {lang === 'en' ? 'Arrival in Türkiye' : 'Türkiye’ye Geliş'}
                  </label>
                  <DateInput id="candidate-turkey-arrival-date" value={form.turkey_arrival_date}
                    onValueChange={value => set('turkey_arrival_date', value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div className="min-w-0">
                  <label htmlFor="candidate-available-from" className="block text-xs font-medium text-gray-500 mb-1">{L.availableFrom}</label>
                  <DateInput id="candidate-available-from" value={form.available_from}
                    onValueChange={value => set('available_from', value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.religion}</label>
                  <SearchSelect value={form.religion} onChange={e => set('religion', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                    <option value="">{labels.select}</option>
                    {lookups.religions.map(r => (
                      <option key={r.id} value={r.name}>{showName(r.name, lookups.religions, lang)}</option>
                    ))}
                  </SearchSelect>
                </div>
              </div>
              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(5rem,0.65fr)_minmax(0,1fr)]">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.workType}</label>
                  <SearchSelect value={form.work_type} onChange={e => set('work_type', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                    <option value="">{labels.select}</option>
                    {lookups.workTypes.map(w => (
                      <option key={w.id} value={w.name}>{showName(w.name, lookups.workTypes, lang)}</option>
                    ))}
                  </SearchSelect>
                </div>
                <div className="min-w-0">
                  <label htmlFor="candidate-expected-salary" className="block text-xs font-medium text-gray-500 mb-1">{L.expectedSalary}</label>
                  <input id="candidate-expected-salary" type="number" value={form.expected_salary}
                    onChange={e => set('expected_salary', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div className="min-w-0">
                  <label htmlFor="candidate-salary-currency" className="block text-xs font-medium text-gray-500 mb-1">
                    {lang === 'en' ? 'Currency' : 'Para Birimi'}
                  </label>
                  <SearchSelect id="candidate-salary-currency" value={form.salary_currency} onChange={e => set('salary_currency', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                    {lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}
                  </SearchSelect>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.legalStatus}</label>
                  <SearchSelect value={form.legal_status} onChange={e => set('legal_status', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                    <option value="">{labels.select}</option>
                    {lookups.legalStatus.map(l => (
                      <option key={l.id} value={l.name}>{showName(l.name, lookups.legalStatus, lang)}</option>
                    ))}
                  </SearchSelect>
                </div>
              </div>
              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.75fr)_minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.numChildren}</label>
                  <input type="number" min={0} value={form.num_children}
                    onChange={e => set('num_children', Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div className="min-w-0">
                  <label htmlFor="candidate-children-ages" className="block text-xs font-medium text-gray-500 mb-1">
                    {lang === 'en' ? "Kids' ages" : 'Çocukların Yaşları'}
                  </label>
                  <input id="candidate-children-ages" placeholder="2, 5" value={form.children_ages}
                    onChange={e => set('children_ages', e.target.value)} disabled={form.num_children <= 0}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none disabled:bg-gray-100"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{lang === 'en' ? 'Stage' : 'Aşama'}</label>
                  <SearchSelect value={form.availability} onChange={e => set('availability', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                    <option value="">{labels.select}</option>
                    {lookups.availability.map(a => (
                      <option key={a.id} value={a.name}>{showName(a.name, lookups.availability, lang)}</option>
                    ))}
                  </SearchSelect>
                </div>
                <div className="min-w-0">
                  <span className="block text-xs font-medium text-gray-500 mb-1">{L.rank}</span>
                  <div role="group" aria-label={L.rank} className="flex h-9 items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map(i => (
                      <button key={i} type="button" aria-label={String(i)} aria-pressed={form.rank === i} onClick={() => set('rank', i)}>
                        <Star size={18}
                          fill={i <= form.rank ? 'var(--brand)' : 'none'}
                          color={i <= form.rank ? 'var(--brand)' : 'rgba(255,255,255,0.22)'} />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* İş Bilgileri */}
            <div>
              <div className="space-y-3">

                {/* Hizmetler */}
                <div>
                  <label className="block text-xs font-medium tracking-wide mb-2" style={{ color: '#eb7a2e' }}>{L.services}</label>
                  <div className="flex flex-wrap gap-2">
                    {lookups.services.map(s => {
                      const checked = form.skills.includes(s.name)
                      return (
                        <button key={s.id} type="button"
                          onClick={() => toggleArray('skills', s.name)}
                          className="px-3 py-1.5 rounded-lg text-xs transition-colors"
                          style={{
                            background: checked ? 'var(--brand)' : 'var(--bg2)',
                            color: checked ? '#fff' : 'var(--tx)',
                            border: `1px solid ${checked ? 'var(--brand)' : 'var(--line)'}`
                          }}>
                          {showName(s.name, lookups.services, lang)}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Diller */}
                <div>
                  <label className="block text-xs font-medium mb-2" style={{ color: '#eb7a2e' }}>{L.languages}</label>
                  <div className="flex flex-wrap gap-2">
                    {lookups.languages.map(l => {
                      const checked = form.languages.includes(l.name)
                      return (
                        <button key={l.id} type="button"
                          onClick={() => toggleArray('languages', l.name)}
                          className="px-3 py-1.5 rounded-lg text-xs transition-colors"
                          style={{
                            background: checked ? '#9dc1fb' : 'var(--bg2)',
                            color: checked ? '#fff' : 'var(--tx)',
                            border: `1px solid ${checked ? '#9dc1fb' : 'var(--line)'}`
                          }}>
                          {showName(l.name, lookups.languages, lang)}
                        </button>
                      )
                    })}
                  </div>
                </div>

              </div>
            </div>

            {/* Kişisel */}
            <div>
              <p className="text-xs font-semibold tracking-wide mb-3" style={{ color: 'var(--muted)' }}>{L.personal}</p>



              {/* Özellikler */}
              <div className="grid grid-cols-3 gap-2">
                {traits.map(item => {
                  const Icon = item.icon
                  const checked = !!form[item.field as keyof typeof form]
                  const isBlacklist = item.field === 'blacklist'
                  const activeColor = isBlacklist ? '#fff' : 'var(--brand)'
                  const activeBg = isBlacklist ? '#333' : 'rgba(253,241,236,0.13)'
                  const activeBorder = isBlacklist ? '#1F2937' : 'var(--brand)'
                  return (
                    <button
                      key={item.field}
                      type="button"
                      onClick={() => set(item.field, !checked)}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left"
                      style={{
                        background: checked ? activeBg : 'var(--bg2)',
                        border: `1px solid ${checked ? activeBorder : 'var(--line)'}`
                      }}>
                      <Icon size={14} color={checked ? activeColor : 'var(--muted)'} />
                      <span className="text-xs" style={{ color: checked ? activeColor : 'var(--muted2)' }}>
                        {checked ? item.trueLabel : item.falseLabel}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Referans */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide mb-3" style={{ color: 'var(--muted)' }}>{L.reference}</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.referenceName}</label>
                  <input value={form.reference_name} onChange={e => set('reference_name', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.referenceContact}</label>
                  <input value={form.reference_contact} onChange={e => set('reference_contact', e.target.value)}
                    placeholder="Telefon veya email"
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
              </div>
            </div>

            {/* Linkler */}
            <div>
              <p className="text-xs font-semibold tracking-wide mb-3" style={{ color: 'var(--muted)' }}>{L.links}</p>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">
                    <div className="flex items-center gap-1.5">
                      <FolderOpen size={12} />
                      {L.documents}
                    </div>
                  </label>
                  <input value={form.documents_url} onChange={e => set('documents_url', e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
              </div>
            </div>

            {/* Ayrılma Sebebi + Notlar */}
            <div>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.departureReason}</label>
                  <textarea value={form.reason_for_leaving}
                    onChange={e => set('reason_for_leaving', e.target.value)}
                    rows={2}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none resize-none"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.notes}</label>
                  <textarea value={form.notes} onChange={e => set('notes', e.target.value)}
                    rows={6}
                    className="w-full min-h-[9rem] max-h-[30rem] px-3 py-2 rounded-lg text-sm outline-none resize-y [field-sizing:content]"
                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sabit Footer */}
        <div className="flex justify-end gap-3 p-6 flex-shrink-0"
          style={{ borderTop: '1px solid var(--line)' }}>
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
