'use client'

import { Suspense } from 'react'
import { LangProvider } from '@/lib/LangContext'
import { LookupsProvider } from '@/lib/useLookups'

export default function ReportLayout({ children }: { children: React.ReactNode }) {
  return (
    <LangProvider>
      <LookupsProvider>
        <Suspense>{children}</Suspense>
      </LookupsProvider>
    </LangProvider>
  )
}
