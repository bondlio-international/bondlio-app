'use client'

import { useState, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  LayoutDashboard,
  Building2,
  Users,
  Handshake,
  TrendingDown,
  Megaphone,
  Globe,
  Inbox,
  CalendarDays,
  Wallet,
  Landmark,
  LogOut,
  UserRound,
  ChevronDown,
  Menu,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react'
import { LangProvider } from '@/lib/LangContext'
import { LookupsProvider } from '@/lib/useLookups'
import { DialogHost } from '@/components/Dialogs'
import { CommissionPayHost } from '@/components/CommissionPay'
import { useLang } from '@/lib/LangContext'


type MenuItem = { href: string; labelTr: string; labelEn: string; icon: typeof LayoutDashboard; tint: string }

// Her sayfanın kendi pastel rengi (tablo başlıklarıyla aynı)
const menuGroups: { tr: string; en: string; items: MenuItem[] }[] = [
  {
    tr: 'Çalışma', en: 'Work', items: [
      { href: '/dashboard', labelTr: 'Genel Bakış', labelEn: 'Dashboard', icon: LayoutDashboard, tint: '#fde7dc' },
      { href: '/dashboard/calendar', labelTr: 'Takvim', labelEn: 'Calendar', icon: CalendarDays, tint: '#E8F0FE' },
      { href: '/dashboard/leads', labelTr: 'Web · İşveren', labelEn: 'Web · Employer', icon: Globe, tint: '#fde7dc' },
      { href: '/dashboard/applications', labelTr: 'Web · Aday', labelEn: 'Web · Applicant', icon: Inbox, tint: '#d7f5ee' },
    ]
  },
  {
    tr: 'Kişiler', en: 'People', items: [
      { href: '/dashboard/employers', labelTr: 'İşverenler', labelEn: 'Employers', icon: Building2, tint: '#f7ede4' },
      { href: '/dashboard/candidates', labelTr: 'Adaylar', labelEn: 'Applicants', icon: Users, tint: '#d7f5ee' },
      { href: '/dashboard/agents', labelTr: 'Aracılar', labelEn: 'Agents', icon: Handshake, tint: '#d9d3f1' },
    ]
  },
  {
    tr: 'Para', en: 'Money', items: [
      { href: '/dashboard/collections', labelTr: 'Tahsilat', labelEn: 'Collections', icon: Wallet, tint: '#caf3dd' },
      { href: '/dashboard/cash', labelTr: 'Kasa & Hesaplar', labelEn: 'Cash & Accounts', icon: Landmark, tint: '#fdf1c7' },
      { href: '/dashboard/expenses', labelTr: 'Giderler', labelEn: 'Expenses', icon: TrendingDown, tint: '#ffccd3' },
    ]
  },
  {
    tr: 'İçerik', en: 'Content', items: [
      { href: '/dashboard/reports', labelTr: 'İş İlanları', labelEn: 'Job Offers', icon: Megaphone, tint: '#fff3c4' },
    ]
  },
  {
    tr: 'Ayarlar', en: 'Settings', items: [
      { href: '/dashboard/users', labelTr: 'Kullanıcılar & Roller', labelEn: 'Users & Roles', icon: ShieldCheck, tint: '#eceaf0' },
      { href: '/dashboard/admin', labelTr: 'Admin', labelEn: 'Admin', icon: Settings, tint: '#eceaf0' },
    ]
  },
]

const ROLE_LABEL: Record<string, { tr: string; en: string; color: string }> = {
  admin: { tr: 'Admin', en: 'Admin', color: '#E8673A' },
  staff: { tr: 'Personel', en: 'Staff', color: '#0EA5E9' },
  agent: { tr: 'Aracı', en: 'Agent', color: '#8B5CF6' },
}

const HEADER_HEIGHT = 'h-16'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <LangProvider>
      <LookupsProvider>
        <DashboardInner>{children}</DashboardInner>
      </LookupsProvider>
    </LangProvider>
  )
}

function DashboardInner({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const supabase = createClient()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [userMenu, setUserMenu] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const { lang, toggleLang, userRole, userName, isAdmin, canSeeMoney } = useLang()


  useEffect(() => {
    const checkMobile = () => {
      const mobile = window.innerWidth < 768
      setIsMobile(mobile)
      setSidebarOpen(!mobile)
    }
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/login')
  }

  const closeSidebar = () => {
    if (isMobile) setSidebarOpen(false)
  }

  // Para sayfaları sadece admin + personel, Admin sayfası sadece admin
  const canOpen = (href: string) => {
    if (!canSeeMoney && ['/dashboard/collections', '/dashboard/cash', '/dashboard/expenses'].includes(href)) return false
    if (!isAdmin && ['/dashboard/admin', '/dashboard/users'].includes(href)) return false
    // Aracılar birbirlerini / komisyonları görmesin
    if (userRole === 'agent' && href === '/dashboard/agents') return false
    // Aracılar genel bakışı (şirket rakamları) görmesin
    if (userRole === 'agent' && href === '/dashboard') return false
    return true
  }
  const visibleGroups = menuGroups
    .map(g => ({ ...g, items: g.items.filter(i => canOpen(i.href)) }))
    .filter(g => g.items.length > 0)
  const role = ROLE_LABEL[userRole]
  const initials = (userName || 'B').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()

  return (
    <div className="flex h-screen w-screen overflow-hidden" style={{ background: '#F7F6FB' }}>

      {/* Mobile overlay */}
      {isMobile && sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/40"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className="flex flex-col flex-shrink-0 shadow-sm transition-all duration-300 h-full"
        style={{
          width: sidebarOpen ? '240px' : isMobile ? '0px' : '64px',
          minWidth: sidebarOpen ? '240px' : isMobile ? '0px' : '64px',
          background: '#fff',
          borderRight: '1px solid #ede9e3',
          position: isMobile ? 'fixed' : 'relative',
          zIndex: isMobile ? 30 : 'auto',
          overflow: 'hidden',
        }}
      >
        {/* Logo */}
        <div className={`${HEADER_HEIGHT} flex items-center gap-3 px-4 flex-shrink-0`}
          style={{ borderBottom: '1px solid #ede9e3' }}>
          {sidebarOpen ? (
            <img src="/bondlio-logo.png" alt="Bondlio" className="h-10 w-auto" />
          ) : (
            !isMobile && <img src="/bondlio-icon.png" alt="Bondlio" className="h-9 w-auto" />
          )}
        </div>

        {/* Menu */}
        <nav className="flex-1 py-4 overflow-y-auto">
          {/* usePathname() is dynamic on [id] routes, so the menu streams in behind a boundary. */}
          <Suspense fallback={null}>
            <NavGroups groups={visibleGroups} sidebarOpen={sidebarOpen} lang={lang} onNavigate={closeSidebar} roleReady={!!userRole} />
          </Suspense>
        </nav>

      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">

        {/* Header */}
        <header
          className={`${HEADER_HEIGHT} bg-white px-4 flex items-center gap-3 flex-shrink-0`}
          style={{ borderBottom: '1px solid #ede9e3' }}
        >
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 rounded-lg transition-colors flex-shrink-0"
            style={{ color: '#4A4A4A' }}
          >
            {isMobile && sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>

          <div className="flex-1" />

          <div className="flex items-center gap-1 p-1 rounded-lg flex-shrink-0"
            style={{ background: '#F7F6FB', border: '1px solid #ede9e3' }}>
            <button
              onClick={() => lang !== 'tr' && toggleLang()}
              className="px-2.5 py-1 rounded-md text-xs font-semibold transition-all"
              style={{
                background: lang === 'tr' ? '#E8673A' : 'transparent',
                color: lang === 'tr' ? '#fff' : '#9CA3AF',
              }}>
              TR
            </button>
            <button
              onClick={() => lang !== 'en' && toggleLang()}
              className="px-2.5 py-1 rounded-md text-xs font-semibold transition-all"
              style={{
                background: lang === 'en' ? '#E8673A' : 'transparent',
                color: lang === 'en' ? '#fff' : '#9CA3AF',
              }}>
              EN
            </button>
          </div>

          {/* Giriş yapan kullanıcı → menü: Profil / Çıkış */}
          <div className="relative pl-3 ml-1 flex-shrink-0" style={{ borderLeft: '1px solid #ede9e3' }}>
            <button onClick={() => setUserMenu(v => !v)} className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 transition-colors hover:bg-[#F7F6FB]">
              <div className="hidden sm:block text-right leading-tight">
                <p className="text-sm font-semibold" style={{ color: '#4A4A4A' }}>{userName || '—'}</p>
                {role && (
                  <p className="text-[11px] font-semibold" style={{ color: role.color }}>{lang === 'tr' ? role.tr : role.en}</p>
                )}
              </div>
              <div className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white"
                style={{ background: role?.color ?? '#9CA3AF' }}>
                {initials}
              </div>
              <ChevronDown size={14} color="#9CA3AF" />
            </button>
            {userMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setUserMenu(false)} />
                <div className="absolute right-0 top-full mt-2 z-50 w-48 bg-white rounded-xl shadow-lg py-1.5"
                  style={{ border: '1px solid #ede9e3' }}>
                  <div className="sm:hidden px-3 py-2 mb-1" style={{ borderBottom: '1px solid #ede9e3' }}>
                    <p className="text-sm font-semibold" style={{ color: '#4A4A4A' }}>{userName || '—'}</p>
                    {role && <p className="text-[11px] font-semibold" style={{ color: role.color }}>{lang === 'tr' ? role.tr : role.en}</p>}
                  </div>
                  <Link href="/dashboard/profile" onClick={() => setUserMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-[#fdf1ec]" style={{ color: '#4A4A4A' }}>
                    <UserRound size={16} /> {lang === 'tr' ? 'Profilim' : 'My profile'}
                  </Link>
                  <button onClick={handleLogout}
                    className="flex items-center gap-2.5 w-full px-3 py-2 text-sm hover:bg-[#fdf1ec]" style={{ color: '#E8673A' }}>
                    <LogOut size={16} /> {lang === 'tr' ? 'Çıkış Yap' : 'Log out'}
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        {/* Content */}
        <DialogHost lang={lang} />
        <CommissionPayHost lang={lang} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 md:p-4">
          {children}
        </main>
      </div>
    </div>
  )
}

function NavGroups({ groups, sidebarOpen, lang, onNavigate, roleReady }: {
  groups: { tr: string; en: string; items: MenuItem[] }[]
  sidebarOpen: boolean
  lang: string
  onNavigate: () => void
  roleReady: boolean
}) {
  const pathname = usePathname()
  const router = useRouter()
  // Rolün göremediği bir sayfaya adresten girilirse dashboard'a dön (veri zaten RLS ile korunuyor)
  useEffect(() => {
    if (!roleReady) return
    const allowed = new Set(groups.flatMap(g => g.items.map(i => i.href)))
    const hidden = menuGroups.flatMap(g => g.items.map(i => i.href)).filter(h => h !== '/dashboard' && !allowed.has(h))
    // Genel bakış kapalıysa açılış sayfası Adaylar (yoksa ilk açık sayfa)
    const home = allowed.has('/dashboard') ? '/dashboard' : allowed.has('/dashboard/candidates') ? '/dashboard/candidates' : [...allowed][0]
    if (!home) return
    if (pathname === '/dashboard' && home !== '/dashboard') router.replace(home)
    else if (hidden.some(h => pathname.startsWith(h))) router.replace(home)
  }, [roleReady, groups, pathname, router])
  const isActiveHref = (href: string) => href === '/dashboard' ? pathname === href : pathname.startsWith(href)
  return (
    <>
      {groups.map(group => (
        <div key={group.tr} className="mb-3">
          {sidebarOpen && (
            <p className="px-6 mb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: '#B0ABB8' }}>
              {lang === 'tr' ? group.tr : group.en}
            </p>
          )}
          {group.items.map(item => {
            const isActive = isActiveHref(item.href)
            const Icon = item.icon
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                title={sidebarOpen ? undefined : (lang === 'tr' ? item.labelTr : item.labelEn)}
                className="flex items-center gap-3 px-2 py-1.5 mx-2 rounded-xl mb-0.5 transition-all"
                style={isActive ? { background: '#E8673A', color: '#fff' } : { color: '#4A4A4A' }}
                onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.background = item.tint }}
                onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.background = 'transparent' }}
              >
                <span className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{ background: isActive ? 'rgba(255,255,255,0.18)' : item.tint }}>
                  <Icon size={16} />
                </span>
                {sidebarOpen && (
                  <span className="text-sm font-medium whitespace-nowrap">
                    {lang === 'tr' ? item.labelTr : item.labelEn}
                  </span>
                )}
              </Link>
            )
          })}
        </div>
      ))}
    </>
  )
}
