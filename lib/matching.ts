import { candidateNationality } from '@/lib/candidate-origin'

// Eşleştirme motoru: bir işin kriterlerine göre adayları puanlar.
// Tek kesin şart: aday kara listede ve şu an yerleşmiş (çalışıyor) olmamalı. Gerisi puandır.

export type MatchCandidate = {
  id: number
  full_name: string
  phone: string | null
  nationality?: string | null
  origin_country?: string | null
  religion: string | null
  languages: string[] | null
  birth_date: string | null
  legal_status: string | null
  work_type: string | null
  skills: string[] | null
  smokes: boolean | null
  drinks: boolean | null
  pet_ok: boolean | null
  can_swim: boolean | null
  expected_salary: number | null
  salary_currency: string | null
  availability: string | null
  current_city: string | null
  ok_to_relocate: boolean | null
  blacklist: boolean | null
  yellow_card?: boolean | null
  agent_id?: number | null
}

export const MATCH_CANDIDATE_COLUMNS =
  'id, full_name, phone, origin_country, religion, languages, birth_date, legal_status, work_type, skills, smokes, drinks, pet_ok, can_swim, expected_salary, salary_currency, availability, current_city, ok_to_relocate, blacklist, yellow_card, agent_id'

export type MatchJob = {
  service: string | null
  /** ayrıca istenen hizmetler (aynı Hizmetler listesinden) */
  responsibilities: string[] | null
  work_type: string | null
  desired_nationality: string[] | null
  language_pref: string[] | null
  religion_pref: string | null
  min_age: number | null
  max_age: number | null
  max_salary: number | null
  salary_currency: string | null
  legal_required: boolean | null
  smoking_ok: boolean | null
  drinking_ok: boolean | null
  has_pet: boolean | null
  must_swim: boolean | null
  city: string | null
}

export type Verdict = 'ok' | 'warn' | 'bad'
export type CriterionKey =
  | 'service' | 'workType' | 'nationality' | 'language' | 'religion' | 'age' | 'salary'
  | 'legal' | 'smoking' | 'drinking' | 'pet' | 'swim' | 'city' | 'availability'

export type Criterion = { key: CriterionKey; verdict: Verdict; tr: string; en: string; weight: number }
export type Score = { percent: number; criteria: Criterion[] }

const ANY_RELIGION = ['Fark Etmez', '']

/** Birleşik hizmet kalemleri: ikisini de yapan aday bu kalemi de karşılar (ve tersi). */
const COMBO: Record<string, string[]> = { 'Çocuk Bakımı + Ev Yardımcısı': ['Çocuk Bakımı', 'Temizlik'] }
function expandSkills(skills: string[]): Set<string> {
  const s = new Set(skills)
  for (const [combo, parts] of Object.entries(COMBO)) if (s.has(combo)) parts.forEach(p => s.add(p))
  return s
}
const LIVE_IN_OUT = 'Yatılı & Gündüzlü'

function age(birth: string | null): number | null {
  if (!birth) return null
  const b = new Date(birth); const n = new Date()
  let a = n.getFullYear() - b.getFullYear()
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--
  return a
}

/** Hard rule: may this candidate be suggested at all? */
export function isEligible(c: MatchCandidate, placedIds: Set<number>): boolean {
  return !c.blacklist && !placedIds.has(c.id) && c.availability !== 'Yerleşti' && c.availability !== 'Müsait Değil'
}

/**
 * Score a candidate for a job.
 * @param legalColor colour of the candidate's legal status (green / amber / red) from lookups
 */
export function scoreCandidate(job: MatchJob, c: MatchCandidate, legalColor?: string | null): Score {
  const out: Criterion[] = []
  const add = (key: CriterionKey, verdict: Verdict, weight: number, tr: string, en: string) =>
    out.push({ key, verdict, weight, tr, en })

  // Hizmet kapsaması: iş başlığı (service) + ayrıca istenenler (responsibilities), adayın becerilerine karşı
  const wanted = [...new Set([job.service, ...(job.responsibilities ?? [])].filter(Boolean) as string[])]
  if (wanted.length) {
    const skills = expandSkills(c.skills ?? [])
    const covers = (s: string) => skills.has(s) || (COMBO[s]?.every(x => skills.has(x)) ?? false)
    const missing = wanted.filter(s => !covers(s))
    const headlineOk = !job.service || covers(job.service)
    const v: Verdict = !headlineOk ? 'bad' : missing.length === 0 ? 'ok' : 'warn'
    const n = wanted.length - missing.length
    add('service', v, 3,
      missing.length ? `Hizmet ${n}/${wanted.length} — eksik: ${missing.join(', ')}` : `Hizmetlerin hepsi uygun (${wanted.length}/${wanted.length})`,
      missing.length ? `Services ${n}/${wanted.length} — missing: ${missing.join(', ')}` : `All services fit (${wanted.length}/${wanted.length})`)
  }
  if (job.work_type) {
    const ok = c.work_type === job.work_type || c.work_type === LIVE_IN_OUT
    add('workType', ok ? 'ok' : c.work_type ? 'bad' : 'warn', 2,
      ok ? `Çalışma şekli uygun (${c.work_type})` : c.work_type ? `Çalışma şekli: ${c.work_type} (istenen ${job.work_type})` : 'Çalışma şekli belirtilmemiş',
      ok ? `Work type fits (${c.work_type})` : c.work_type ? `Work type: ${c.work_type} (wanted ${job.work_type})` : 'Work type unknown')
  }
  if (job.desired_nationality?.length) {
    const nationality = candidateNationality(c.origin_country, c.nationality)
    const ok = !!nationality && job.desired_nationality.includes(nationality)
    add('nationality', ok ? 'ok' : 'bad', 2, ok ? `Uyruk uygun: ${nationality}` : `Uyruk istenmiyor: ${nationality ?? '—'}`,
      ok ? `Nationality fits: ${nationality}` : `Nationality not wanted: ${nationality ?? '—'}`)
  }
  if (job.language_pref?.length) {
    const langs = c.languages ?? []
    const hit = job.language_pref.filter(l => langs.includes(l))
    const v: Verdict = hit.length === job.language_pref.length ? 'ok' : hit.length ? 'warn' : 'bad'
    add('language', v, 1, `Dil: ${hit.length}/${job.language_pref.length} (${job.language_pref.join(', ')})`,
      `Language: ${hit.length}/${job.language_pref.length} (${job.language_pref.join(', ')})`)
  }
  if (job.religion_pref && !ANY_RELIGION.includes(job.religion_pref)) {
    const ok = c.religion === job.religion_pref
    add('religion', ok ? 'ok' : 'warn', 1, ok ? `Din uygun: ${c.religion}` : `Din: ${c.religion ?? '—'} (istenen ${job.religion_pref})`,
      ok ? `Religion fits: ${c.religion}` : `Religion: ${c.religion ?? '—'} (wanted ${job.religion_pref})`)
  }
  if (job.min_age || job.max_age) {
    const a = age(c.birth_date)
    const lo = job.min_age ?? 0, hi = job.max_age ?? 200
    const v: Verdict = a == null ? 'warn' : a >= lo && a <= hi ? 'ok' : a >= lo - 3 && a <= hi + 3 ? 'warn' : 'bad'
    add('age', v, 1, a == null ? 'Yaş bilinmiyor' : `Yaş ${a} (istenen ${job.min_age ?? '?'}–${job.max_age ?? '?'})`,
      a == null ? 'Age unknown' : `Age ${a} (wanted ${job.min_age ?? '?'}–${job.max_age ?? '?'})`)
  }
  if (job.max_salary && c.expected_salary && job.salary_currency === c.salary_currency) {
    const r = Number(c.expected_salary) / Number(job.max_salary)
    const v: Verdict = r <= 1 ? 'ok' : r <= 1.1 ? 'warn' : 'bad'
    add('salary', v, 2, `Maaş beklentisi ${c.expected_salary} ${c.salary_currency} (bütçe ${job.max_salary})`,
      `Expects ${c.expected_salary} ${c.salary_currency} (budget ${job.max_salary})`)
  }
  if (job.legal_required) {
    const v: Verdict = legalColor === '#16A34A' ? 'ok' : legalColor === '#F59E0B' ? 'warn' : 'bad'
    add('legal', v, 2, `Legal: ${c.legal_status ?? 'bilinmiyor'}`, `Legal: ${c.legal_status ?? 'unknown'}`)
  }
  if (job.smoking_ok === false) {
    add('smoking', c.smokes ? 'bad' : 'ok', 1, c.smokes ? 'Sigara içiyor — işveren istemiyor' : 'Sigara içmiyor',
      c.smokes ? 'Smokes — employer says no' : 'Does not smoke')
  }
  if (job.drinking_ok === false) {
    add('drinking', c.drinks ? 'bad' : 'ok', 1, c.drinks ? 'Alkol kullanıyor — işveren istemiyor' : 'Alkol kullanmıyor',
      c.drinks ? 'Drinks — employer says no' : 'Does not drink')
  }
  if (job.has_pet) {
    add('pet', c.pet_ok === false ? 'bad' : 'ok', 1, c.pet_ok === false ? 'Evcil hayvanla çalışmak istemiyor' : 'Evcil hayvan sorun değil',
      c.pet_ok === false ? 'Not OK with pets' : 'OK with pets')
  }
  if (job.must_swim) {
    add('swim', c.can_swim ? 'ok' : 'bad', 1, c.can_swim ? 'Yüzme biliyor' : 'Yüzme bilmiyor', c.can_swim ? 'Can swim' : 'Cannot swim')
  }
  if (job.city) {
    const v: Verdict = c.current_city === job.city ? 'ok' : c.ok_to_relocate ? 'ok' : 'warn'
    add('city', v, 1, c.current_city === job.city ? `Aynı şehirde (${job.city})` : c.ok_to_relocate ? 'Taşınabilir' : `Şehir: ${c.current_city ?? '—'}`,
      c.current_city === job.city ? `Same city (${job.city})` : c.ok_to_relocate ? 'Can relocate' : `City: ${c.current_city ?? '—'}`)
  }
  {
    const a = c.availability
    const v: Verdict = !a || a === 'Havuzda' ? 'ok' : a === 'Görüşme' || a === 'Eşleşti' ? 'warn' : 'bad'
    add('availability', v, 1, `Durum: ${a ?? '—'}`, `Status: ${a ?? '—'}`)
  }

  const total = out.reduce((s, x) => s + x.weight, 0)
  const got = out.reduce((s, x) => s + x.weight * (x.verdict === 'ok' ? 1 : x.verdict === 'warn' ? 0.5 : 0), 0)
  return { percent: total ? Math.round((got / total) * 100) : 0, criteria: out }
}
