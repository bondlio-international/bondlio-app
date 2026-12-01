'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { useLookups } from '@/lib/useLookups'
import { showName, getLabels } from '@/lib/i18n'
import { notify } from '@/components/Dialogs'

/** One job (= requests row) of an employer: criteria the matching engine uses. */
export type JobRow = {
  id: number
  employer_id: number
  stage: string | null
  service: string | null
  city: string | null
  work_type: string | null
  salary_currency: string | null
  max_salary: number | null
  allowance: number | null
  allowance_currency: string | null
  legal_required: boolean | null
  desired_nationality: string[] | null
  language_pref: string[] | null
  religion_pref: string | null
  min_age: number | null
  max_age: number | null
  smoking_ok: boolean | null
  drinking_ok: boolean | null
  has_pet: boolean | null
  must_swim: boolean | null
  num_kids: number | null
  kids_ages: string | null
  desired_start: string | null
  followup_1: string | null
  followup_2: string | null
  followup_3: string | null
  followup_1_done: boolean | null
  followup_2_done: boolean | null
  followup_3_done: boolean | null
  farewell_date: string | null
  alert_date: string | null
  alert_time: string | null
  notes: string | null
  is_active: boolean | null
  private_room: boolean | null
  responsibilities: string[] | null
  employer_agent_id: number | null
  candidate_agent_id: number | null
  created_at: string
}

/** Add / edit a job's criteria (opened from the employer card). */
export function JobForm({ request, employerId, defaultEmployerAgentId, agents, lookups, lang, onClose, onSave }: {
  request: JobRow | null
  /** İş kartı hep bir işverene bağlı açılır */
  employerId: number
  /** new order: employer-side agent defaults to the employer's referring agent */
  defaultEmployerAgentId?: number | null
  agents: { id: number; full_name: string; active?: boolean | null }[]
  lookups: ReturnType<typeof useLookups>['lookups']
  lang: string
  onClose: () => void
  onSave: () => void
}) {
  const supabase = createClient()
  const labels = getLabels(lang)
  const L = { ...labels, ...labels.requests }

  const [form, setForm] = useState({
    stage: request?.stage ?? 'Yeni Talep',
    service: request?.service ?? '',
    city: request?.city ?? '',
    work_type: request?.work_type ?? '',
    salary_currency: request?.salary_currency ?? 'USD',
    max_salary: request?.max_salary ?? '',
    allowance: request?.allowance ?? '',
    allowance_currency: request?.allowance_currency ?? 'TRY',
    legal_required: request?.legal_required ?? true,
    desired_nationality: request?.desired_nationality ?? [],
    language_pref: request?.language_pref ?? [],
    religion_pref: request?.religion_pref ?? '',
    min_age: request?.min_age ?? '25',
    max_age: request?.max_age ?? '50',
    smoking_ok: request?.smoking_ok ?? true,
    drinking_ok: request?.drinking_ok ?? true,
    has_pet: request?.has_pet ?? false,
    num_kids: request?.num_kids ?? '',
    kids_ages: request?.kids_ages ?? '',
    desired_start: request?.desired_start ?? '',
    followup_1: request?.followup_1 ?? '',
    followup_2: request?.followup_2 ?? '',
    followup_3: request?.followup_3 ?? '',
    farewell_date: request?.farewell_date ?? '',
    alert_date: request?.alert_date ?? '',
    alert_time: request?.alert_time ?? '',
    notes: request?.notes ?? '',
    is_active: request?.is_active ?? true,
    private_room: request?.private_room ?? true,
    responsibilities: request?.responsibilities ?? [],
    employer_agent_id: request ? (request.employer_agent_id ?? '') : (defaultEmployerAgentId ?? ''),
    candidate_agent_id: request?.candidate_agent_id ?? '',
  })
  const [saving, setSaving] = useState(false)
  const set = (field: string, value: unknown) => setForm(f => ({ ...f, [field]: value }))

  const toggleArray = (field: 'desired_nationality' | 'language_pref', value: string) => {
    setForm(f => ({
      ...f,
      [field]: f[field].includes(value)
        ? f[field].filter((v: string) => v !== value)
        : [...f[field], value]
    }))
  }

  const handleSave = async () => {
    setSaving(true)
    const payload = {
      ...form,
      employer_id: employerId,
      max_salary: form.max_salary ? Number(form.max_salary) : null,
      allowance: form.allowance ? Number(form.allowance) : null,
      allowance_currency: form.allowance_currency || 'TRY',
      min_age: form.min_age ? Number(form.min_age) : null,
      max_age: form.max_age ? Number(form.max_age) : null,
      num_kids: form.num_kids ? Number(form.num_kids) : null,
      desired_start: form.desired_start || null,
      followup_1: form.followup_1 || null,
      followup_2: form.followup_2 || null,
      followup_3: form.followup_3 || null,
      farewell_date: form.farewell_date || null,
      alert_date: form.alert_date || null,
      alert_time: form.alert_time || null,
      employer_agent_id: form.employer_agent_id ? Number(form.employer_agent_id) : null,
      candidate_agent_id: form.candidate_agent_id ? Number(form.candidate_agent_id) : null,
    }
    if (request) {
      const { error } = await supabase.from('requests').update(payload).eq('id', request.id)
      if (error) { notify(L.errorPrefix + error.message); setSaving(false); return }
    } else {
      const { error } = await supabase.from('requests').insert({ ...payload, is_active: true })
      if (error) { notify(L.errorPrefix + error.message); setSaving(false); return }
    }
    setSaving(false)
    onSave()
  }

  const toggleTraits = [
    { field: 'legal_required', trueLabel: L.legalRequired, falseLabel: L.legalNotRequired },
    { field: 'smoking_ok', trueLabel: L.smokingOk, falseLabel: L.smokingNotOk },
    { field: 'drinking_ok', trueLabel: L.drinkingOk, falseLabel: L.drinkingNotOk },
    { field: 'has_pet', trueLabel: L.hasPet, falseLabel: L.noPet },
    { field: 'private_room', trueLabel: L.privateRoom, falseLabel: L.noPrivateRoom },
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.4)' }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col"
        style={{ maxHeight: '90vh' }}>

        <div className="flex items-center justify-between p-6 flex-shrink-0"
          style={{ borderBottom: '1px solid #ede9e3' }}>
          <h3 className="font-bold text-lg" style={{ color: '#4A4A4A' }}>
            {request ? L.editRequest : L.newRequest}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
            <X size={18} color="#9CA3AF" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-6 space-y-5">

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.employerAgent}</label>
              <select value={form.employer_agent_id} onChange={e => set('employer_agent_id', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                <option value="">{L.select}</option>
                {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}{a.active === false ? (lang === 'en' ? ' (inactive)' : ' (pasif)') : ''}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.candidateAgent}</label>
              <select value={form.candidate_agent_id} onChange={e => set('candidate_agent_id', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                <option value="">{L.select}</option>
                {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}{a.active === false ? (lang === 'en' ? ' (inactive)' : ' (pasif)') : ''}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.stage}</label>
              <select value={form.stage} onChange={e => set('stage', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                {lookups.requestStages.map(s => (
                  <option key={s.id} value={s.name}>
                    {lang === 'en' ? (s.name_en || s.name) : s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.service} {lang === 'en' ? '(job title)' : '(iş başlığı)'}</label>
              <select value={form.service} onChange={e => setForm(f => ({ ...f, service: e.target.value, responsibilities: f.responsibilities.filter(v => v !== e.target.value) }))}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                <option value="">{L.select}</option>
                {lookups.services.map(s => (
                  <option key={s.id} value={s.name}>{showName(s.name, lookups.services, lang)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.city}</label>
              <select value={form.city} onChange={e => set('city', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                <option value="">{L.select}</option>
                {lookups.cities?.map(c => (
                  <option key={c.id} value={c.name}>
                    {lang === 'en' ? (c.name_en || c.name) : c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Salary + Allowance */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl" style={{ background: '#F7F6FB', border: '1px solid #ede9e3' }}>
              <p className="text-xs font-semibold mb-2" style={{ color: '#4A4A4A' }}>{L.maxSalary}</p>
              <div className="flex gap-2">
                <input type="number" value={form.max_salary}
                  onChange={e => set('max_salary', e.target.value)}
                  placeholder="0"
                  className="flex-1 px-3 py-2 rounded-lg text-sm outline-none bg-white"
                  style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
                <select value={form.salary_currency} onChange={e => set('salary_currency', e.target.value)}
                  className="px-2 py-2 rounded-lg text-sm outline-none bg-white"
                  style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                  {lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}
                </select>
              </div>
            </div>
            <div className="p-3 rounded-xl" style={{ background: '#fff8f5', border: '1px solid #fcd9cb' }}>
              <p className="text-xs font-semibold mb-2" style={{ color: '#E8673A' }}>Allowance</p>
              <div className="flex gap-2">
                <input type="number" value={form.allowance}
                  onChange={e => set('allowance', e.target.value)}
                  placeholder="0"
                  className="flex-1 px-3 py-2 rounded-lg text-sm outline-none bg-white"
                  style={{ border: '1px solid #fcd9cb', color: '#4A4A4A' }} />
                <select value={form.allowance_currency} onChange={e => set('allowance_currency', e.target.value)}
                  className="px-2 py-2 rounded-lg text-sm outline-none bg-white"
                  style={{ border: '1px solid #fcd9cb', color: '#4A4A4A' }}>
                  {lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.workType}</label>
              <select value={form.work_type} onChange={e => set('work_type', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                <option value="">{L.select}</option>
                {lookups.workTypes.map(w => <option key={w.id} value={w.name}>{showName(w.name, lookups.workTypes, lang)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.religionPref}</label>
              <select value={form.religion_pref} onChange={e => set('religion_pref', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
                <option value="">{L.select}</option>
                {lookups.religions.map(r => (
                  <option key={r.id} value={r.name}>{showName(r.name, lookups.religions, lang)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.minAge}</label>
              <input type="number" value={form.min_age} onChange={e => set('min_age', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.maxAge}</label>
              <input type="number" value={form.max_age} onChange={e => set('max_age', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.numKids}</label>
              <input type="number" value={form.num_kids} onChange={e => set('num_kids', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
            </div>
            <div className="col-span-3">
              <label className="block text-xs font-medium text-gray-500 mb-1">{L.kidsAges}</label>
              <input value={form.kids_ages} onChange={e => set('kids_ages', e.target.value)}
                placeholder="2, 5"
                className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold tracking-wide mb-3" style={{ color: '#E8673A' }}>{L.candidateCriteria}</p>

            <div className="mb-3">
              <label className="block text-xs font-medium mb-2" style={{ color: '#eb8a67' }}>{L.nationalityPref}</label>
              <div className="flex flex-wrap gap-2">
                {lookups.nationalities.map(n => {
                  const checked = form.desired_nationality.includes(n.name)
                  return (
                    <button key={n.id} type="button"
                      onClick={() => toggleArray('desired_nationality', n.name)}
                      className="px-3 py-1.5 rounded-lg text-xs transition-colors"
                      style={{
                        background: checked ? '#E8673A' : '#F7F6FB',
                        color: checked ? '#fff' : '#4A4A4A',
                        border: `1px solid ${checked ? '#E8673A' : '#ede9e3'}`
                      }}>
                      {showName(n.name, lookups.nationalities, lang)}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-2" style={{ color: '#E8673A' }}>{lang === 'en' ? 'Also wanted (same Services list)' : 'Ayrıca istenenler (aynı Hizmetler listesi)'}</label>
              <div className="flex flex-wrap gap-2 mb-4">
                {lookups.services.filter(r => r.name !== form.service).map(r => {
                  const checked = form.responsibilities.includes(r.name)
                  return (
                    <button key={r.id} type="button"
                      onClick={() => setForm(f => ({
                        ...f,
                        responsibilities: checked
                          ? f.responsibilities.filter(v => v !== r.name)
                          : [...f.responsibilities, r.name]
                      }))}
                      className="px-3 py-1.5 rounded-lg text-xs transition-colors"
                      style={{
                        background: checked ? '#E8673A' : '#F7F6FB',
                        color: checked ? '#fff' : '#4A4A4A',
                        border: `1px solid ${checked ? '#E8673A' : '#ede9e3'}`
                      }}>
                      {showName(r.name, lookups.services, lang)}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium" style={{ color: '#eb8a67' }}>{L.languagePref}</label>
              <div className="flex gap-2 overflow-x-auto pb-5">
                {lookups.languages.map(l => {
                  const checked = form.language_pref.includes(l.name)
                  return (
                    <button key={l.id} type="button"
                      onClick={() => toggleArray('language_pref', l.name)}
                      className="px-3 py-1.5 rounded-lg text-xs transition-colors flex-shrink-0"
                      style={{
                        background: checked ? '#3B82F6' : '#F7F6FB',
                        color: checked ? '#fff' : '#4A4A4A',
                        border: `1px solid ${checked ? '#3B82F6' : '#ede9e3'}`
                      }}>
                      {showName(l.name, lookups.languages, lang)}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {toggleTraits.map(item => {
                const checked = !!form[item.field as keyof typeof form]
                const isSmokeOrDrink = item.field === 'smoking_ok' || item.field === 'drinking_ok'
                const isHighlighted = isSmokeOrDrink ? !checked : checked
                const activeBg = isSmokeOrDrink && isHighlighted ? '#d82f2f' : '#fdf1ec'
                const activeBorder = isSmokeOrDrink && isHighlighted ? '#cc1e1e' : '#E8673A'
                const activeColor = isSmokeOrDrink && isHighlighted ? '#ffffff' : '#E8673A'

                return (
                  <button key={item.field} type="button"
                    onClick={() => set(item.field, !checked)}
                    className="flex items-center px-3 py-2 rounded-lg transition-colors text-left"
                    style={{
                      background: isHighlighted ? activeBg : '#F7F6FB',
                      border: `1px solid ${isHighlighted ? activeBorder : '#ede9e3'}`
                    }}>
                    <span className="text-xs" style={{ color: isHighlighted ? activeColor : '#4A4A4A' }}>
                      {checked ? item.trueLabel : item.falseLabel}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide mb-3" style={{ color: '#E8673A' }}>{L.followupCalls}</p>
            <div className="grid grid-cols-2 gap-3">
              {[1, 2, 3].map(i => (
                <div key={i}>
                  <label className="block text-xs font-medium text-gray-500 mb-1">{L.followupCall} {i}</label>
                  <input type="date" value={form[`followup_${i}` as keyof typeof form] as string}
                    onChange={e => set(`followup_${i}`, e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
                </div>
              ))}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">{L.farewellDate}</label>
                <input type="date" value={form.farewell_date} onChange={e => set('farewell_date', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                  style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide mb-3" style={{ color: '#E8673A' }}>{L.otherDates}</p>
            <div className="grid grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">{L.desiredStart}</label>
                <input type="date" value={form.desired_start} onChange={e => set('desired_start', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                  style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">🔔 {L.alertDate}</label>
                <input type="date" value={form.alert_date} onChange={e => set('alert_date', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                  style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">🔔 {lang === 'en' ? 'Time' : 'Saat'}</label>
                <input type="time" value={form.alert_time} onChange={e => set('alert_time', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                  style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">{L.status}</label>
                <button type="button"
                  onClick={() => set('is_active', !form.is_active)}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg transition-colors w-full"
                  style={{
                    background: form.is_active ? '#f0fdf4' : '#F7F6FB',
                    border: `1px solid ${form.is_active ? '#10B981' : '#ede9e3'}`
                  }}>
                  <div className="w-2 h-2 rounded-full" style={{ background: form.is_active ? '#10B981' : '#9CA3AF' }} />
                  <span className="text-xs" style={{ color: form.is_active ? '#10B981' : '#6B7280' }}>
                    {form.is_active ? L.active : L.passive}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">{L.notes}</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-lg text-sm outline-none resize-none"
              style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }} />
          </div>

        </div>

        <div className="flex gap-3 p-6 flex-shrink-0" style={{ borderTop: '1px solid #ede9e3' }}>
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