import type { Metadata } from 'next'
import { Nunito } from 'next/font/google'
import './globals.css'
import './theme-light.css'

const nunito = Nunito({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
})

export const metadata: Metadata = {
  title: 'Bondlio Management',
  description: 'Bondlio Management',
  icons: {
    icon: '/favicon.ico',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={nunito.className}>
      <body className="min-h-screen" style={{ background: 'transparent' }}>
        {children}
      </body>
    </html>
  )
}