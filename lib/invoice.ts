// Yerleşmenin fatura türü. Ücret, müşterinin ödediği toplamdır (KDV dahil).

import { cents } from '@/lib/money'

export type InvoiceType = 'faturali' | 'tevkifatli' | 'faturasiz'
export const INVOICE: { key: InvoiceType; tr: string; en: string; rate: number }[] = [
  { key: 'faturali', tr: 'Faturalı %20', en: 'Invoiced 20%', rate: 20 },
  { key: 'tevkifatli', tr: 'Tevkifatlı %14', en: 'Withholding 14%', rate: 14 },
  { key: 'faturasiz', tr: 'Faturasız', en: 'No invoice', rate: 0 },
]

/** Toplamı matrah ve KDV'ye böler; faturasızda null. */
export function vatSplit(total: number, type: string | null | undefined) {
  const rate = INVOICE.find(i => i.key === type)?.rate
  if (!rate || !total) return null
  const net = cents(total / (1 + rate / 100))
  return { net, vat: cents(total - net) }
}
