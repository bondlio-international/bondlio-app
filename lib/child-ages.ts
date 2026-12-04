function parseChildAge(value: string) {
  const match = /^([0-9]+)\s*(m|y|aylık|ay|months?|mo|yaşında|yaş|years?|yrs?|yo)?$/iu.exec(value.trim())
  if (!match) return null
  const unit: 'm' | 'y' = /^(m|aylık|ay|months?|mo)$/iu.test(match[2] ?? '') ? 'm' : 'y'
  return { amount: match[1], unit }
}

export function splitChildAges(value: string) {
  return value ? value.split(/[,;\n]/).map(age => age.trim()) : []
}

export function isChildBirthDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function todayForChildAges() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(new Date())
}

function ageLabel(amount: number, unit: 'm' | 'y', lang: string) {
  if (lang !== 'en') return `${amount} ${unit === 'm' ? 'aylık' : 'yaş'}`
  const label = unit === 'm' ? 'month' : 'year'
  return `${amount} ${label}${amount === 1 ? '' : 's'}`
}

export function formatChildAges(value: string, lang: string, today = todayForChildAges()) {
  const [year, month, day] = today.split('-').map(Number)
  return splitChildAges(value).filter(Boolean).map(age => {
    if (!isChildBirthDate(age)) {
      const parsed = parseChildAge(age)
      return parsed ? ageLabel(Number(parsed.amount), parsed.unit, lang) : age
    }
    if (age > today) return '—'
    const [birthYear, birthMonth, birthDay] = age.split('-').map(Number)
    const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
    const months = (year - birthYear) * 12 + month - birthMonth - Number(day < Math.min(birthDay, lastDayOfMonth))
    if (months < 12) return ageLabel(months, 'm', lang)
    const years = ageLabel(Math.floor(months / 12), 'y', lang)
    if (months >= 24 || months % 12 === 0) return years
    return `${years} ${ageLabel(months % 12, 'm', lang)}`
  }).join(', ')
}
