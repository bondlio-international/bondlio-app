'use client'

import { Fragment, useLayoutEffect, useState } from 'react'

/**
 * Next.js sayfaları kapatmak yerine gizleyip durumlarını saklıyor (Activity).
 * Sayfa gizlendiğinde anahtarı değiştirip alt ağacı sıfırlıyoruz; böylece menüden
 * bir sayfaya yeniden gelindiğinde arama ve filtreler temiz açılır.
 */
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  const [visit, setVisit] = useState(0)
  useLayoutEffect(() => () => setVisit(v => v + 1), [])
  return <Fragment key={visit}>{children}</Fragment>
}
