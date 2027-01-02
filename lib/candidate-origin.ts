const nationalityByCountry: Record<string, string> = {
  Bangladeş: 'Bangladeşli',
  Cezayir: 'Cezayirli',
  Diğer: 'Diğer',
  Endonezya: 'Endonezyalı',
  Filipinler: 'Filipinli',
  Gürcistan: 'Gürcü',
  Katar: 'Katarlı',
  Kenya: 'Kenyalı',
  Kırgızistan: 'Kırgız',
  Kuveyt: 'Kuveytli',
  Malezya: 'Malezyalı',
  Nepal: 'Nepalli',
  Nijerya: 'Nijeryalı',
  Özbekistan: 'Özbek',
  Rusya: 'Rus',
  Türkiye: 'Türk',
  Türkmenistan: 'Türkmen',
  Uganda: 'Ugandalı',
}

export function countryFromNationality(nationality?: string | null) {
  return Object.entries(nationalityByCountry).find(([, name]) => name === nationality)?.[0]
}

export function candidateNationality(country?: string | null, legacyNationality?: string | null) {
  return country ? nationalityByCountry[country] ?? null : legacyNationality ?? null
}
