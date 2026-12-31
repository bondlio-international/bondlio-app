'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { DateInput } from '@/components/DateInput'
import { SearchSelect } from '@/components/SearchSelect'
import { X, Briefcase, Home, Wallet, UserSearch, CalendarDays, StickyNote, Bell } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { useLookups } from '@/lib/useLookups'
import { citiesFor } from '@/lib/useLookups'
import { showName, getLabels } from '@/lib/i18n'
import { notify } from '@/components/Dialogs'
import { REQ_DONE, REQ_LOST } from '@/components/ui'
import { OutcomePicker } from '@/components/OrderOutcome'
import { chipStyle as chip, Knob, Section } from '@/components/FormParts'

/** One job (= requests row) of an employer: criteria the matching engine uses. */
export type JobRow = {
  id: number
  employer_id: number
  stage: string | null
  service: string | null
  city: string | null
  work_type: string | null
  work_start: string | null
  work_end: string | null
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

/** Gündüzlü işlerde (yalnız yatılı değilse) çalışma saati istenir */
export const needsHours = (workType: string | null | undefined) => !!workType && workType.includes('Gündüzlü')

/** Saat alanı hep görünür; sadece yatılıda (gündüzlü kısmı olmayan işte) pasiftir */
const hoursOff = (workType: string) => !!workType && !needsHours(workType)

/** Add / edit a job's criteria (opened from the employer card). */
export function JobForm({ request, employerId, lookups, lang, onClose, onSave }: {
  request: JobRow | null
  /** İş kartı hep bir işverene bağlı açılır */
  employerId: number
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
    work_start: (request?.work_start ?? (request && !request.work_type ? '' : '09:00')).slice(0, 5),
    work_end: (request?.work_end ?? (request && !request.work_type ? '' : '17:00')).slice(0, 5),
    salary_currency: request?.salary_currency ?? 'USD',
    max_salary: request?.max_salary ?? '',
    min_salary: request?.min_salary ?? '',
    home_type: request?.home_type ?? '',
    // Yeni talepte Hayır seçili gelir; cevabı boş kalmış eski talepte yine sorulur
    other_help: (request ? request.other_help ?? null : false) as boolean | null,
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
  })
  // Ülke sadece şehir listesini daraltır (talepte ayrı saklanmaz); kayıtlı şehrin ülkesiyle açılır, yoksa Türkiye
  const [country, setCountry] = useState(() => {
    const city = request?.city
    if (!city || citiesFor(lookups, HOME_COUNTRY).some(c => c.name === city)) return HOME_COUNTRY
    return lookups.countries.find(k => citiesFor(lookups, k.name).some(c => c.name === city))?.name ?? HOME_COUNTRY
  })
  const cityOptions = citiesFor(lookups, country)
  const pickCountry = (value: string) => {
    setCountry(value)
    setForm(f => ({ ...f, city: citiesFor(lookups, value).some(c => c.name === f.city) ? f.city : '' }))
  }
  const [saving, setSaving] = useState(false)
  const set = (field: string, value: unknown) => setForm(f => ({ ...f, [field]: value }))

  // Kaybedilen talep pasif olur, geri alınan talep yeniden aktif
  const pickStage = (stage: string) => setForm(f => {
    const lost = REQ_LOST.includes(stage)
    return { ...f, stage, is_active: lost ? false : REQ_LOST.includes(f.stage) ? true : f.is_active }
  })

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
    const hasHours = !hoursOff(form.work_type)
    if (needsHours(form.work_type) && (!form.work_start || !form.work_end)) {
      notify(lang === 'en' ? 'Please enter working hours.' : 'Lütfen çalışma saatlerini girin.')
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
      work_start: hasHours ? form.work_start || null : null,
      work_end: hasHours ? form.work_end || null : null,
    }
    if (request) {
      const { error } = await supabase.from('requests').update(payload).eq('id', request.id)
      if (error) { notify(L.errorPrefix + error.message); setSaving(false); return }
    } else {
      const { error } = await supabase.from('requests').insert(payload)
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
  const noHours = hoursOff(form.work_type)
  const inp = 'h-10 w-full min-w-0 rounded-xl px-3 text-sm outline-none transition-colors focus:!border-[var(--brand)]'
  const inpStyle = { backgroundColor: 'color-mix(in srgb, var(--tx) 5%, transparent)', border: '1px solid color-mix(in srgb, var(--tx) 9%, transparent)', color: 'var(--tx)' }
  const currencySelect = (field: 'salary_currency' | 'allowance_currency') => (
    <select value={form[field]} onChange={e => set(field, e.target.value)}
      className="h-10 w-[5.2rem] shrink-0 rounded-xl px-3 text-sm outline-none" style={inpStyle}>
      {lookups.currencies.map(c => <option key={c.id} value={c.code}>{c.code}</option>)}
    </select>
  )
  const helpMissing = tried && form.other_help === null

  return (
    <div className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center sm:p-4"
      style={{ background: 'rgba(0,0,0,0.4)' }} onClick={onClose}>
      <div className="bg-[var(--pop-bg)] sm:rounded-3xl shadow-2xl w-full sm:max-w-3xl flex flex-col sm:max-h-[92vh] overflow-hidden"
        onClick={e => e.stopPropagation()}>

        <div className="flex flex-shrink-0 flex-wrap items-center gap-x-3 gap-y-3 px-5 pb-3 pt-5 sm:flex-nowrap sm:px-7 sm:pt-6">
          <h3 className="order-1 shrink-0 text-xl font-light" style={{ color: 'var(--tx)' }}>
            {request ? L.editRequest : L.newRequest}
            {request && <span className="ml-2 text-sm" style={{ color: 'var(--muted)' }}>#{request.id}</span>}
          </h3>
          <button onClick={onClose} aria-label={en ? 'Close' : 'Kapat'} className="order-2 ml-auto rounded-lg p-1.5 hover:opacity-70 shrink-0 sm:order-3">
            <X size={18} strokeWidth={1.5} color="var(--muted)" />
          </button>
          {request && (
            <div className="order-3 w-full sm:order-2 sm:ml-2 sm:w-auto">
              <OutcomePicker value={form} wasWon={request.stage === REQ_DONE} lookups={lookups} lang={lang} onChange={v => setForm(f => ({ ...f, ...v }))}
                openStage={request.stage && request.stage !== REQ_DONE && !REQ_LOST.includes(request.stage) ? request.stage : 'Aday Aranıyor'} />
            </div>
          )}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-3 sm:px-6">

          {/* 1 · İş */}
          <Section icon={<Briefcase size={16} strokeWidth={1.5} color="var(--brand)" />} title={en ? 'Service to provide' : 'Verilecek Hizmet'}>
            <div className="grid grid-cols-2 lg:grid-cols-12 gap-x-3 gap-y-4">
              <Field className="lg:col-span-4" label={`${L.service} ${en ? '(job title)' : '(iş başlığı)'}`}>
                <SearchSelect value={form.service} onChange={e => setForm(f => ({ ...f, service: e.target.value, responsibilities: f.responsibilities.filter(v => v !== e.target.value) }))}
                  className={inp} style={inpStyle}>
                  <option value="">{L.select}</option>
                  {lookups.services.map(s => <option key={s.id} value={s.name}>{showName(s.name, lookups.services, lang)}</option>)}
                </SearchSelect>
              </Field>
              <Field className="lg:col-span-3" label={L.workType}>
                <SearchSelect value={form.work_type} onChange={e => set('work_type', e.target.value)} className={inp} style={inpStyle}>
                  <option value="">{L.select}</option>
                  {lookups.workTypes.map(w => <option key={w.id} value={w.name}>{showName(w.name, lookups.workTypes, lang)}</option>)}
                </SearchSelect>
              </Field>
              <Field className="col-span-2 lg:col-span-5" label={en ? 'Working hours' : 'Çalışma saatleri'}>
                <div className={`flex items-center gap-1.5 ${noHours ? 'opacity-40' : ''}`}>
                  <input type="time" disabled={noHours} value={noHours ? '' : form.work_start} onChange={e => set('work_start', e.target.value)} className={inp} style={inpStyle} />
                  <span className="text-xs" style={{ color: 'var(--muted)' }}>–</span>
                  <input type="time" disabled={noHours} value={noHours ? '' : form.work_end} onChange={e => set('work_end', e.target.value)} className={inp} style={inpStyle} />
                </div>
              </Field>
              <Field className="lg:col-span-4" label={en ? 'Country' : 'Ülke'}>
                <SearchSelect value={country} onChange={e => pickCountry(e.target.value)} className={inp} style={inpStyle}>
                  {lookups.countries.map(c => <option key={c.id} value={c.name}>{showName(c.name, lookups.countries, lang)}</option>)}
                </SearchSelect>
              </Field>
              <Field className="lg:col-span-4" label={L.city}>
                <SearchSelect value={form.city} onChange={e => set('city', e.target.value)} className={inp} style={inpStyle}>
                  <option value="">{L.select}</option>
                  {form.city && !cityOptions.some(c => c.name === form.city) && <option value={form.city}>{form.city}</option>}
                  {cityOptions.map(c => <option key={c.id} value={c.name}>{en ? (c.name_en || c.name) : c.name}</option>)}
                </SearchSelect>
              </Field>
              <Field className="col-span-2 lg:col-span-4" label={L.stage}>
                <SearchSelect value={form.stage} onChange={e => pickStage(e.target.value)} className={inp} style={inpStyle}>
                  {lookups.requestStages.map(s => <option key={s.id} value={s.name}>{en ? (s.name_en || s.name) : s.name}</option>)}
                </SearchSelect>
              </Field>
            </div>
          </Section>

          {/* 2 · Ev */}
          <Section icon={<Home size={16} strokeWidth={1.5} color="var(--brand)" />} title={en ? 'Home - Details' : 'Ev - Detaylar'}>
            <div className="space-y-5">
              <Field label={en ? 'Home type' : 'Konut tipi'}>
                <div className="flex flex-wrap gap-2">
                  {HOME_TYPES.map(h => (
                    <button key={h} type="button" onClick={() => set('home_type', form.home_type === h ? '' : h)}
                      className="rounded-full px-3.5 py-1.5 text-xs transition-colors" style={chip(form.home_type === h)}>
                      {en ? h.replace('kat', h.endsWith('(1 kat)') ? 'floor' : 'floors') : h}
                    </button>
                  ))}
                </div>
              </Field>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-4">
                <Field label={L.numKids}>
                  <input type="number" min={0} value={form.num_kids} onChange={e => set('num_kids', e.target.value)} className={inp} style={inpStyle} />
                </Field>
                <Field label={L.kidsAges}>
                  <input value={form.kids_ages} onChange={e => set('kids_ages', e.target.value)} placeholder="2, 5" className={inp} style={inpStyle} />
                </Field>
                <Field label={(en ? 'Other help at home?' : 'Evde başka yardımcı var mı?') + ' *'} wide>
                  <div className="flex gap-2 rounded-xl" style={helpMissing ? { outline: '2px solid #f7a2a2', outlineOffset: 2 } : undefined}>
                    {[true, false].map(v => (
                      <button key={String(v)} type="button" onClick={() => set('other_help', v)}
                        className="h-10 flex-1 rounded-xl px-3 text-sm transition-colors" style={chip(form.other_help === v)}>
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
                      className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs transition-colors" style={chip(v, 'var(--brand)')}>
                      <Knob on={v} /> {v ? t.on : t.off}
                    </button>
                  )
                })}
              </div>
            </div>
          </Section>

          {/* 3 · Maaş */}
          <Section icon={<Wallet size={16} strokeWidth={1.5} color="var(--brand)" />} title={en ? 'Salary' : 'Maaş'}
            hint={en ? 'Job Offers always show the Max salary as "Salary".' : 'İş ilanlarında her zaman Max maaş "Maaş" olarak görünür.'}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-3 gap-y-4">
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
          <Section icon={<UserSearch size={16} strokeWidth={1.5} color="var(--brand)" />} title={L.candidateCriteria}>
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-4">
                <Field label={L.minAge}><input type="number" value={form.min_age} onChange={e => set('min_age', e.target.value)} className={inp} style={inpStyle} /></Field>
                <Field label={L.maxAge}><input type="number" value={form.max_age} onChange={e => set('max_age', e.target.value)} className={inp} style={inpStyle} /></Field>
                <Field label={L.religionPref} wide>
                  <SearchSelect value={form.religion_pref} onChange={e => set('religion_pref', e.target.value)} className={inp} style={inpStyle}>
                    <option value="">{L.select}</option>
                    {lookups.religions.map(r => <option key={r.id} value={r.name}>{showName(r.name, lookups.religions, lang)}</option>)}
                  </SearchSelect>
                </Field>
              </div>
              <Field label={L.nationalityPref}>
                <div className="flex flex-wrap gap-2">
                  {lookups.nationalities.map(n => (
                    <button key={n.id} type="button" onClick={() => toggleArray('desired_nationality', n.name)}
                      className="rounded-full px-3.5 py-1.5 text-xs transition-colors" style={chip(form.desired_nationality.includes(n.name))}>
                      {showName(n.name, lookups.nationalities, lang)}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={L.languagePref}>
                <div className="flex flex-wrap gap-2">
                  {lookups.languages.map(l => (
                    <button key={l.id} type="button" onClick={() => toggleArray('language_pref', l.name)}
                      className="rounded-full px-3.5 py-1.5 text-xs transition-colors" style={chip(form.language_pref.includes(l.name), '#9dc1fb')}>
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
                        className="rounded-full px-3.5 py-1.5 text-xs transition-colors" style={chip(on)}>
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
                      className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs transition-colors" style={chip(hot, t.warnWhenOff ? '#ec9797' : 'var(--brand)')}>
                      <Knob on={v} /> {v ? t.on : t.off}
                    </button>
                  )
                })}
              </div>
            </div>
          </Section>

          {/* 5 · Tarihler */}
          <Section icon={<CalendarDays size={16} strokeWidth={1.5} color="var(--brand)" />} title={en ? 'Dates & reminders' : 'Tarihler ve hatırlatmalar'}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-4">
              {[1, 2, 3].map(i => (
                <Field key={i} label={`${L.followupCall} ${i}`}>
                  <DateInput value={form[`followup_${i}` as keyof typeof form] as string}
                    onValueChange={value => set(`followup_${i}`, value)} className={inp} style={inpStyle} />
                </Field>
              ))}
              <Field label={L.desiredStart}>
                <DateInput value={form.desired_start} onValueChange={value => set('desired_start', value)} className={inp} style={inpStyle} />
              </Field>
              <Field label={<><Bell size={12} />{L.alertDate}</>}>
                <DateInput value={form.alert_date} onValueChange={value => set('alert_date', value)} className={inp} style={inpStyle} />
              </Field>
              <Field label={<><Bell size={12} />{en ? 'Time' : 'Saat'}</>}>
                <input type="time" value={form.alert_time} onChange={e => set('alert_time', e.target.value)} className={inp} style={inpStyle} />
              </Field>
              <Field label={L.farewellDate}>
                <DateInput value={form.farewell_date} onValueChange={value => set('farewell_date', value)} className={inp} style={inpStyle} />
              </Field>
            </div>
          </Section>

          {/* 6 · Not */}
          <Section icon={<StickyNote size={16} strokeWidth={1.5} color="var(--brand)" />} title={L.notes}>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
              className={inp + ' resize-y !h-auto py-2.5'} style={inpStyle} />
          </Section>
        </div>

        <div className="flex flex-shrink-0 justify-end gap-2 px-5 py-4 sm:px-6">
          <button onClick={onClose} className="h-10 rounded-xl px-5 text-sm" style={{ color: 'var(--muted2)', border: '1px solid color-mix(in srgb, var(--tx) 13%, transparent)' }}>
            {L.cancel}
          </button>
          <button onClick={handleSave} disabled={saving} className="h-10 rounded-xl px-6 text-sm font-semibold hover:opacity-90 disabled:opacity-50" style={{ background: 'var(--brand)', color: '#23180f' }}>
            {saving ? L.saving : L.save}
          </button>
        </div>
      </div>
    </div>
  )
}

const HOME_COUNTRY = 'Türkiye'

export const HOME_TYPES = ['1+1', '2+1', '3+1', '4+1', '5+1', 'Villa (1 kat)', 'Villa (2 kat)', 'Villa (3 kat)', 'Villa (4 kat)']

function Field({ label, wide, className, children }: { label: ReactNode; wide?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={className ?? (wide ? 'col-span-full sm:col-span-2' : '')}>
      <label className="flex items-center gap-1 mb-1.5 text-xs text-[var(--muted)]">{label}</label>
      {children}
    </div>
  )
}
