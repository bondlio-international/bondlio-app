'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { X, Briefcase, Home, Wallet, UserSearch, CalendarDays, StickyNote } from 'lucide-react'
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
  min_salary: number | null
  home_type: string | null
  other_help: boolean | null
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
    min_salary: request?.min_salary ?? '',
    home_type: request?.home_type ?? '',
    other_help: (request?.other_help ?? null) as boolean | null,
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

  const [tried, setTried] = useState(false)
  const handleSave = async () => {
    setTried(true)
    if (form.other_help === null) {
      notify(lang === 'en' ? 'Please answer: is there other help at home?' : 'Lütfen "Evde başka yardımcı var mı?" sorusunu cevaplayın.')
      return
    }
    if (form.min_salary && form.max_salary && Number(form.min_salary) > Number(form.max_salary)) {
      notify(lang === 'en' ? 'Min salary cannot be higher than max salary.' : 'Min maaş, max maaştan büyük olamaz.')
      return
    }
    setSaving(true)
    const payload = {
      ...form,
      employer_id: employerId,
      max_salary: form.max_salary ? Number(form.max_salary) : null,
      min_salary: form.min_salary ? Number(form.min_salary) : null,
      home_type: form.home_type || null,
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


  // Esc kapatır
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const en = lang === 'en'
  const inp = 'w-full min-w-0 px-3 py-2 rounded-lg text-sm outline-none bg-white'
  const inpStyle = { border: '1px solid #ede9e3', color: '#4A4A4A' }
  const chip = (on: boolean, color = '#E8673A') => ({
    background: on ? color : '#F7F6FB', color: on ? '#fff' : '#4A4A4A', border: `1px solid ${on ? color : '#ede9e3'}`,
  })
  const currencySelect = (field: 'salary_currency' | 'allowance_currency') => (
    <select value={form[field]} onChange={e => set(field, e.target.value)}
      className="shrink-0 w-24 px-2 py-2 rounded-lg text-sm outline-none bg-white" style={inpStyle}>
      {lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}
    </select>
  )
  const agentOptions = agents.map(a => <option key={a.id} value={a.id}>{a.full_name}{a.active === false ? (en ? ' (inactive)' : ' (pasif)') : ''}</option>)
  const helpMissing = tried && form.other_help === null

  return (
    <div className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center sm:p-4"
      style={{ background: 'rgba(0,0,0,0.4)' }} onClick={onClose}>
      <div className="bg-[#F7F6FB] sm:rounded-2xl shadow-2xl w-full sm:max-w-4xl flex flex-col sm:max-h-[92vh]"
        onClick={e => e.stopPropagation()}>

        <div className="flex items-center justify-between px-5 py-4 flex-shrink-0 bg-white sm:rounded-t-2xl"
          style={{ borderBottom: '1px solid #ede9e3' }}>
          <h3 className="font-bold text-lg" style={{ color: '#4A4A4A' }}>
            {request ? L.editRequest : L.newRequest}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
            <X size={18} color="#9CA3AF" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-4 sm:p-5 space-y-4">

          {/* 1 · İş */}
          <Section icon={<Briefcase size={15} color="#E8673A" />} title={en ? 'Service to provide' : 'Verilecek Hizmet'}>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Field label={`${L.service} ${en ? '(job title)' : '(iş başlığı)'}`}>
                <select value={form.service} onChange={e => setForm(f => ({ ...f, service: e.target.value, responsibilities: f.responsibilities.filter(v => v !== e.target.value) }))}
                  className={inp} style={inpStyle}>
                  <option value="">{L.select}</option>
                  {lookups.services.map(s => <option key={s.id} value={s.name}>{showName(s.name, lookups.services, lang)}</option>)}
                </select>
              </Field>
              <Field label={L.workType}>
                <select value={form.work_type} onChange={e => set('work_type', e.target.value)} className={inp} style={inpStyle}>
                  <option value="">{L.select}</option>
                  {lookups.workTypes.map(w => <option key={w.id} value={w.name}>{showName(w.name, lookups.workTypes, lang)}</option>)}
                </select>
              </Field>
              <Field label={L.city}>
                <select value={form.city} onChange={e => set('city', e.target.value)} className={inp} style={inpStyle}>
                  <option value="">{L.select}</option>
                  {lookups.cities?.map(c => <option key={c.id} value={c.name}>{en ? (c.name_en || c.name) : c.name}</option>)}
                </select>
              </Field>
              <Field label={L.stage}>
                <select value={form.stage} onChange={e => set('stage', e.target.value)} className={inp} style={inpStyle}>
                  {lookups.requestStages.map(s => <option key={s.id} value={s.name}>{en ? (s.name_en || s.name) : s.name}</option>)}
                </select>
              </Field>
              <Field label={L.employerAgent} wide>
                <select value={form.employer_agent_id} onChange={e => set('employer_agent_id', e.target.value)} className={inp} style={inpStyle}>
                  <option value="">{L.select}</option>{agentOptions}
                </select>
              </Field>
              <Field label={L.candidateAgent} wide>
                <select value={form.candidate_agent_id} onChange={e => set('candidate_agent_id', e.target.value)} className={inp} style={inpStyle}>
                  <option value="">{L.select}</option>{agentOptions}
                </select>
              </Field>
            </div>
          </Section>

          {/* 2 · Ev */}
          <Section icon={<Home size={15} color="#E8673A" />} title={en ? 'Home - Details' : 'Ev - Detaylar'}>
            <div className="space-y-3">
              <Field label={en ? 'Home type' : 'Konut tipi'}>
                <div className="flex flex-wrap gap-2">
                  {HOME_TYPES.map(h => (
                    <button key={h} type="button" onClick={() => set('home_type', form.home_type === h ? '' : h)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium" style={chip(form.home_type === h)}>
                      {en ? h.replace('kat', h.endsWith('(1 kat)') ? 'floor' : 'floors') : h}
                    </button>
                  ))}
                </div>
              </Field>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Field label={L.numKids}>
                  <input type="number" min={0} value={form.num_kids} onChange={e => set('num_kids', e.target.value)} className={inp} style={inpStyle} />
                </Field>
                <Field label={L.kidsAges}>
                  <input value={form.kids_ages} onChange={e => set('kids_ages', e.target.value)} placeholder="2, 5" className={inp} style={inpStyle} />
                </Field>
                <Field label={(en ? 'Other help at home?' : 'Evde başka yardımcı var mı?') + ' *'} wide>
                  <div className="flex gap-2 rounded-lg" style={helpMissing ? { outline: '2px solid #EF4444', outlineOffset: 2 } : undefined}>
                    {[true, false].map(v => (
                      <button key={String(v)} type="button" onClick={() => set('other_help', v)}
                        className="flex-1 px-3 py-2 rounded-lg text-sm font-medium" style={chip(form.other_help === v)}>
                        {v ? (en ? 'Yes' : 'Evet') : (en ? 'No' : 'Hayır')}
                      </button>
                    ))}
                  </div>
                </Field>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { field: 'has_pet', on: L.hasPet, off: L.noPet },
                  { field: 'private_room', on: L.privateRoom, off: L.noPrivateRoom },
                ].map(t => {
                  const v = !!form[t.field as keyof typeof form]
                  return (
                    <button key={t.field} type="button" onClick={() => set(t.field, !v)}
                      className="px-3 py-1.5 rounded-lg text-xs" style={chip(v, '#E8673A')}>
                      {v ? t.on : t.off}
                    </button>
                  )
                })}
              </div>
            </div>
          </Section>

          {/* 3 · Maaş */}
          <Section icon={<Wallet size={15} color="#E8673A" />} title={en ? 'Salary' : 'Maaş'}
            hint={en ? 'Job Offers always show the Max salary as "Salary".' : 'İş ilanlarında her zaman Max maaş "Maaş" olarak görünür.'}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label={en ? 'Min salary' : 'Min maaş'}>
                <input type="number" min={0} value={form.min_salary} onChange={e => set('min_salary', e.target.value)} placeholder="0" className={inp} style={inpStyle} />
              </Field>
              <Field label={en ? 'Max salary' : 'Max maaş'}>
                <div className="flex gap-2">
                  <input type="number" min={0} value={form.max_salary} onChange={e => set('max_salary', e.target.value)} placeholder="0" className={inp} style={inpStyle} />
                  {currencySelect('salary_currency')}
                </div>
              </Field>
              <Field label="Allowance">
                <div className="flex gap-2">
                  <input type="number" min={0} value={form.allowance} onChange={e => set('allowance', e.target.value)} placeholder="0" className={inp} style={inpStyle} />
                  {currencySelect('allowance_currency')}
                </div>
              </Field>
            </div>
          </Section>

          {/* 4 · Aday kriterleri */}
          <Section icon={<UserSearch size={15} color="#E8673A" />} title={L.candidateCriteria}>
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Field label={L.minAge}><input type="number" value={form.min_age} onChange={e => set('min_age', e.target.value)} className={inp} style={inpStyle} /></Field>
                <Field label={L.maxAge}><input type="number" value={form.max_age} onChange={e => set('max_age', e.target.value)} className={inp} style={inpStyle} /></Field>
                <Field label={L.religionPref} wide>
                  <select value={form.religion_pref} onChange={e => set('religion_pref', e.target.value)} className={inp} style={inpStyle}>
                    <option value="">{L.select}</option>
                    {lookups.religions.map(r => <option key={r.id} value={r.name}>{showName(r.name, lookups.religions, lang)}</option>)}
                  </select>
                </Field>
              </div>
              <Field label={L.nationalityPref}>
                <div className="flex flex-wrap gap-2">
                  {lookups.nationalities.map(n => (
                    <button key={n.id} type="button" onClick={() => toggleArray('desired_nationality', n.name)}
                      className="px-3 py-1.5 rounded-lg text-xs" style={chip(form.desired_nationality.includes(n.name))}>
                      {showName(n.name, lookups.nationalities, lang)}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={L.languagePref}>
                <div className="flex flex-wrap gap-2">
                  {lookups.languages.map(l => (
                    <button key={l.id} type="button" onClick={() => toggleArray('language_pref', l.name)}
                      className="px-3 py-1.5 rounded-lg text-xs" style={chip(form.language_pref.includes(l.name), '#3B82F6')}>
                      {showName(l.name, lookups.languages, lang)}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={en ? 'Also wanted' : 'Ayrıca istenenler'}>
                <div className="flex flex-wrap gap-2">
                  {lookups.services.filter(r => r.name !== form.service).map(r => {
                    const on = form.responsibilities.includes(r.name)
                    return (
                      <button key={r.id} type="button"
                        onClick={() => setForm(f => ({ ...f, responsibilities: on ? f.responsibilities.filter(v => v !== r.name) : [...f.responsibilities, r.name] }))}
                        className="px-3 py-1.5 rounded-lg text-xs" style={chip(on)}>
                        {showName(r.name, lookups.services, lang)}
                      </button>
                    )
                  })}
                </div>
              </Field>
              <div className="flex flex-wrap gap-2">
                {[
                  { field: 'legal_required', on: L.legalRequired, off: L.legalNotRequired, warnWhenOff: false },
                  { field: 'smoking_ok', on: L.smokingOk, off: L.smokingNotOk, warnWhenOff: true },
                  { field: 'drinking_ok', on: L.drinkingOk, off: L.drinkingNotOk, warnWhenOff: true },
                ].map(t => {
                  const v = !!form[t.field as keyof typeof form]
                  const hot = t.warnWhenOff ? !v : v
                  return (
                    <button key={t.field} type="button" onClick={() => set(t.field, !v)}
                      className="px-3 py-1.5 rounded-lg text-xs" style={chip(hot, t.warnWhenOff ? '#d82f2f' : '#E8673A')}>
                      {v ? t.on : t.off}
                    </button>
                  )
                })}
              </div>
            </div>
          </Section>

          {/* 5 · Tarihler */}
          <Section icon={<CalendarDays size={15} color="#E8673A" />} title={en ? 'Dates & reminders' : 'Tarihler ve hatırlatmalar'}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[1, 2, 3].map(i => (
                <Field key={i} label={`${L.followupCall} ${i}`}>
                  <input type="date" value={form[`followup_${i}` as keyof typeof form] as string}
                    onChange={e => set(`followup_${i}`, e.target.value)} className={inp} style={inpStyle} />
                </Field>
              ))}
              <Field label={L.desiredStart}>
                <input type="date" value={form.desired_start} onChange={e => set('desired_start', e.target.value)} className={inp} style={inpStyle} />
              </Field>
              <Field label={`🔔 ${L.alertDate}`}>
                <input type="date" value={form.alert_date} onChange={e => set('alert_date', e.target.value)} className={inp} style={inpStyle} />
              </Field>
              <Field label={`🔔 ${en ? 'Time' : 'Saat'}`}>
                <input type="time" value={form.alert_time} onChange={e => set('alert_time', e.target.value)} className={inp} style={inpStyle} />
              </Field>
              <Field label={L.farewellDate}>
                <input type="date" value={form.farewell_date} onChange={e => set('farewell_date', e.target.value)} className={inp} style={inpStyle} />
              </Field>
              <Field label={L.status}>
                <button type="button" onClick={() => set('is_active', !form.is_active)}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg w-full"
                  style={{ background: form.is_active ? '#f0fdf4' : '#fff', border: `1px solid ${form.is_active ? '#10B981' : '#ede9e3'}` }}>
                  <span className="w-2 h-2 rounded-full" style={{ background: form.is_active ? '#10B981' : '#9CA3AF' }} />
                  <span className="text-xs" style={{ color: form.is_active ? '#10B981' : '#6B7280' }}>{form.is_active ? L.active : L.passive}</span>
                </button>
              </Field>
            </div>
          </Section>

          {/* 6 · Not */}
          <Section icon={<StickyNote size={15} color="#E8673A" />} title={L.notes}>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
              className={inp + ' resize-y'} style={inpStyle} />
          </Section>
        </div>

        <div className="flex gap-3 px-5 py-4 flex-shrink-0 bg-white sm:rounded-b-2xl" style={{ borderTop: '1px solid #ede9e3' }}>
          <button onClick={onClose} className="flex-1 sm:flex-none sm:px-6 py-2.5 rounded-xl text-sm font-medium"
            style={{ background: '#F7F6FB', color: '#4A4A4A', border: '1px solid #ede9e3' }}>
            {L.cancel}
          </button>
          <div className="hidden sm:block flex-1" />
          <button onClick={handleSave} disabled={saving}
            className="flex-1 sm:flex-none sm:px-8 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90"
            style={{ background: '#E8673A' }}>
            {saving ? L.saving : L.save}
          </button>
        </div>
      </div>
    </div>
  )
}

export const HOME_TYPES = ['3+1', '4+1', '5+1', 'Villa (1 kat)', 'Villa (2 kat)', 'Villa (3 kat)', 'Villa (4 kat)']

function Section({ icon, title, hint, children }: { icon: ReactNode; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="bg-white rounded-2xl p-4" style={{ border: '1px solid #ede9e3' }}>
      <div className="flex items-center gap-2 mb-3">
        {icon}
        <p className="text-sm font-semibold" style={{ color: '#4A4A4A' }}>{title}</p>
        {hint && <p className="text-[11px] ml-auto text-right" style={{ color: '#9CA3AF' }}>{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'col-span-full sm:col-span-2' : ''}>
      <label className="block text-xs font-medium text-gray-500 mb-1">{label}</label>
      {children}
    </div>
  )
}
