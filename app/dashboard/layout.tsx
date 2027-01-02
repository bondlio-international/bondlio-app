'use client'

import { useState, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Manrope } from 'next/font/google'
import './overview.css'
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
  Database,
  Banknote,
  ShieldCheck,
  ListChecks,
  X,
  Sun,
  Moon,
} from 'lucide-react'
import { LangProvider } from '@/lib/LangContext'
import { LookupsProvider } from '@/lib/useLookups'
import { DialogHost } from '@/components/Dialogs'
import { MoneyDialogHost } from '@/components/MoneyDialog'
import { useLang } from '@/lib/LangContext'
import { GlobalSearch } from '@/components/GlobalSearch'
import { PageTitle } from '@/lib/page-title'


type MenuItem = { href: string; labelTr: string; labelEn: string; icon: typeof LayoutDashboard; tint: string }

// Her sayfanın kendi pastel rengi (tablo başlıklarıyla aynı)
type MenuGroup = { tr: string; en: string; items: MenuItem[]; /** alt menü: başlığa basınca açılır */ fold?: boolean }
const menuGroups: MenuGroup[] = [
  {
    tr: 'Çalışma', en: 'Work', items: [
      { href: '/dashboard', labelTr: 'Genel Bakış', labelEn: 'Dashboard', icon: LayoutDashboard, tint: 'rgba(253,231,220,0.13)' },
      { href: '/dashboard/plan', labelTr: 'İş Planı', labelEn: 'Work Plan', icon: ListChecks, tint: 'rgba(253,241,199,0.13)' },
      { href: '/dashboard/calendar', labelTr: 'Takvim', labelEn: 'Calendar', icon: CalendarDays, tint: 'rgba(232,240,254,0.13)' },
      { href: '/dashboard/leads', labelTr: 'Web · İşveren', labelEn: 'Web · Employer', icon: Globe, tint: 'rgba(253,231,220,0.13)' },
      { href: '/dashboard/applications', labelTr: 'Web · Aday', labelEn: 'Web · Applicant', icon: Inbox, tint: 'rgba(215,245,238,0.13)' },
    ]
  },
  {
    tr: 'Kişiler', en: 'People', items: [
      { href: '/dashboard/employers', labelTr: 'İşverenler', labelEn: 'Employers', icon: Building2, tint: 'rgba(247,237,228,0.13)' },
      { href: '/dashboard/candidates', labelTr: 'Adaylar', labelEn: 'Applicants', icon: Users, tint: 'rgba(215,245,238,0.13)' },
      { href: '/dashboard/agents', labelTr: 'Aracılar', labelEn: 'Agents', icon: Handshake, tint: 'rgba(217,211,241,0.13)' },
    ]
  },
  {
    tr: 'Para', en: 'Money', items: [
      { href: '/dashboard/collections', labelTr: 'Tahsilatlar', labelEn: 'Payments', icon: Wallet, tint: 'rgba(202,243,221,0.13)' },
      { href: '/dashboard/expenses', labelTr: 'Giderler', labelEn: 'Expenses', icon: TrendingDown, tint: 'rgba(255,204,211,0.13)' },
      { href: '/dashboard/salaries', labelTr: 'Maaşlar', labelEn: 'Salaries', icon: Banknote, tint: 'rgba(202,243,221,0.13)' },
      { href: '/dashboard/cash', labelTr: 'Kasa & Hesaplar', labelEn: 'Cash & Accounts', icon: Landmark, tint: 'rgba(253,241,199,0.13)' },
    ]
  },
  {
    tr: 'İçerik', en: 'Content', items: [
      { href: '/dashboard/reports', labelTr: 'İş İlanları', labelEn: 'Job Offers', icon: Megaphone, tint: 'rgba(255,243,196,0.13)' },
    ]
  },
  {
    tr: 'Admin', en: 'Admin', fold: true, items: [
      { href: '/dashboard/users', labelTr: 'Kullanıcılar & Roller', labelEn: 'Users & Roles', icon: ShieldCheck, tint: 'rgba(236,234,240,0.13)' },
      { href: '/dashboard/admin', labelTr: 'Kaynakları Yönet', labelEn: 'Manage Resources', icon: Database, tint: 'rgba(236,234,240,0.13)' },
    ]
  },
]

const ROLE_LABEL: Record<string, { tr: string; en: string; color: string }> = {
  admin: { tr: 'Admin', en: 'Admin', color: 'var(--brand)' },
  staff: { tr: 'Personel', en: 'Staff', color: '#0EA5E9' },
  agent: { tr: 'Aracı', en: 'Agent', color: '#c5aefb' },
}

const HEADER_HEIGHT = 'h-16'
const manrope = Manrope({ subsets: ['latin', 'latin-ext'], variable: '--font-overview' })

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
  const [dark, setDark] = useState(true)
  useEffect(() => { setDark(localStorage.getItem('bondlio-theme') !== 'light') }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('light', !dark)
    localStorage.setItem('bondlio-theme', dark ? 'dark' : 'light')
  }, [dark])
  const { lang, toggleLang, userRole, userName, isAdmin, canSeeMoney, agentId } = useLang()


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
    if (!isAdmin && ['/dashboard/admin', '/dashboard/users', '/dashboard/salaries'].includes(href)) return false
    // Aracılar birbirlerini / komisyonları görmesin
    if (userRole === 'agent' && href === '/dashboard/agents') return false
    // Aracılar genel bakışı (şirket rakamları) görmesin
    if (userRole === 'agent' && href === '/dashboard') return false
    return true
  }
  // Aracı girişi kendi kartını görür
  const ownGroup: MenuGroup[] = agentId == null ? [] : [{ tr: 'Hesabım', en: 'My account', items: [{ href: `/dashboard/agents/${agentId}`, labelTr: 'Benim Sayfam', labelEn: 'My Page', icon: Handshake, tint: 'rgba(217,211,241,0.13)' }] }]
  const visibleGroups = [...ownGroup, ...menuGroups]
    .map(g => ({ ...g, items: g.items.filter(i => canOpen(i.href)) }))
    .filter(g => g.items.length > 0)
  const role = ROLE_LABEL[userRole]
  const initials = (userName || 'B').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()

  return (
    <div className={`dashboard-shell ${manrope.variable} flex h-screen w-screen overflow-hidden`}>

      {/* Mobile overlay */}
      {isMobile && sidebarOpen && (
        <div
          className="fixed inset-0 z-[35] bg-black/40"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`dashboard-sidebar flex flex-col flex-shrink-0 transition-all duration-300 glass rounded-3xl ${isMobile ? "m-2" : "m-3 mr-0"} ${isMobile && !sidebarOpen ? "invisible border-0" : ""} ${!sidebarOpen ? "max-md:hidden" : ""}`}
        style={{
          width: sidebarOpen ? '240px' : isMobile ? '0px' : '64px',
          minWidth: sidebarOpen ? '240px' : isMobile ? '0px' : '64px',
          height: isMobile ? 'calc(100% - 1rem)' : 'calc(100% - 1.5rem)',
          ...(isMobile ? { background: 'var(--mobile-menu)', backdropFilter: 'blur(20px)' } : {}),
          boxShadow: '0 20px 60px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.06)',
          position: isMobile ? 'fixed' : 'relative',
          zIndex: isMobile ? 40 : 'auto',
          ...(isMobile ? { top: 0, left: 0 } : {}),
          overflow: 'hidden',
        }}
      >
        {/* Logo */}
        <div className={`${HEADER_HEIGHT} flex items-center gap-3 flex-shrink-0 ${sidebarOpen ? "px-4" : "justify-center"}`}>
          {/* Aracı kendi sayfasına, yönetim anasayfaya döner */}
          <Link href={agentId != null ? `/dashboard/agents/${agentId}` : userRole === 'agent' ? '/dashboard/plan' : '/dashboard'}
            onClick={() => { if (isMobile) setSidebarOpen(false) }} aria-label={agentId != null ? (lang === 'en' ? 'My Page' : 'Benim Sayfam') : (lang === 'en' ? 'Home' : 'Anasayfa')}>
            {sidebarOpen ? (
              <img src={dark ? "/bondlio-logo-light.png" : "/bondlio-logo.png"} alt="Bondlio" className="h-10 w-auto" />
            ) : (
              !isMobile && <img src={dark ? "/bondlio-icon-light.png" : "/bondlio-icon.png"} alt="Bondlio" className="h-8 w-8 object-contain max-w-none" />
            )}
          </Link>
        </div>

        {/* Menu */}
        <nav className={`flex-1 overflow-y-auto pb-1 ${sidebarOpen ? 'pt-4' : 'pt-2'}`}>
          {/* usePathname() is dynamic on [id] routes, so the menu streams in behind a boundary. */}
          <Suspense fallback={null}>
            <NavGroups groups={visibleGroups} sidebarOpen={sidebarOpen} lang={lang} onNavigate={closeSidebar} roleReady={!!userRole} />
          </Suspense>
        </nav>

        {/* Açık / koyu tema */}
        <div className="flex-shrink-0 px-3 py-3">
          <button onClick={() => setDark(d => !d)}
            title={dark ? (lang === 'tr' ? 'Açık tema' : 'Light theme') : (lang === 'tr' ? 'Koyu tema' : 'Dark theme')}
            className={`flex items-center gap-2.5 w-full rounded-xl py-1.5 ${sidebarOpen ? 'px-2' : 'justify-center'}`}
            style={{ color: 'var(--muted2)' }}>
            {sidebarOpen ? (
              <>
                <Sun size={16} style={{ opacity: dark ? 0.5 : 1 }} />
                <span className="relative w-9 h-5 rounded-full transition-colors" style={{ background: dark ? 'var(--brand)' : 'var(--line)' }}>
                  <span className="absolute top-0.5 w-4 h-4 rounded-full bg-[#fff] transition-all" style={{ left: dark ? 18 : 2 }} />
                </span>
                <Moon size={16} style={{ opacity: dark ? 1 : 0.5 }} />
                </>
            ) : (dark ? <Moon size={16} /> : <Sun size={16} />)}
          </button>
        </div>

      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">

        {/* Header */}
        <header
          className={`${HEADER_HEIGHT} dashboard-header glass relative z-30 mx-3 mt-3 rounded-2xl px-4 flex items-center gap-3 flex-shrink-0`}
        >
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 rounded-lg transition-colors flex-shrink-0"
            style={{ color: 'var(--tx)' }}
          >
            {isMobile && sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>

          <GlobalSearch />

          <div className="flex items-center gap-1 p-1 rounded-lg flex-shrink-0"
            style={{ background: 'var(--bg2)', border: '1px solid var(--line)' }}>
            <button
              onClick={() => lang !== 'tr' && toggleLang()}
              className="px-2.5 py-1 rounded-md text-xs font-semibold transition-all"
              style={{
                background: lang === 'tr' ? 'var(--brand)' : 'transparent',
                color: lang === 'tr' ? '#fff' : 'var(--muted)',
              }}>
              TR
            </button>
            <button
              onClick={() => lang !== 'en' && toggleLang()}
              className="px-2.5 py-1 rounded-md text-xs font-semibold transition-all"
              style={{
                background: lang === 'en' ? 'var(--brand)' : 'transparent',
                color: lang === 'en' ? '#fff' : 'var(--muted)',
              }}>
              EN
            </button>
          </div>

          {/* Giriş yapan kullanıcı → menü: Profil / Çıkış */}
          <div className="relative pl-3 ml-1 flex-shrink-0" style={{ borderLeft: '1px solid var(--line)' }}>
            <button onClick={() => setUserMenu(v => !v)} className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 transition-colors hover:bg-[var(--bg2)]">
              <div className="hidden sm:block text-right leading-tight">
                <p className="text-sm font-semibold" style={{ color: 'var(--tx)' }}>{userName || '—'}</p>
                {role && (
                  <p className="text-[11px] font-semibold" style={{ color: role.color }}>{lang === 'tr' ? role.tr : role.en}</p>
                )}
              </div>
              <div className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white"
                style={{ background: role?.color ?? 'var(--muted)' }}>
                {initials}
              </div>
              <ChevronDown size={14} color="var(--muted)" />
            </button>
            {userMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setUserMenu(false)} />
                <div className="absolute right-0 top-full mt-2 z-50 w-48 bg-white rounded-xl shadow-lg py-1.5"
                  style={{ border: '1px solid var(--line)' }}>
                  <div className="sm:hidden px-3 py-2 mb-1" style={{ borderBottom: '1px solid var(--line)' }}>
                    <p className="text-sm font-semibold" style={{ color: 'var(--tx)' }}>{userName || '—'}</p>
                    {role && <p className="text-[11px] font-semibold" style={{ color: role.color }}>{lang === 'tr' ? role.tr : role.en}</p>}
                  </div>
                  <Link href="/dashboard/profile" onClick={() => setUserMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-[rgba(253,241,236,0.13)]" style={{ color: 'var(--tx)' }}>
                    <UserRound size={16} /> {lang === 'tr' ? 'Profilim' : 'My profile'}
                  </Link>
                  <button onClick={handleLogout}
                    className="flex items-center gap-2.5 w-full px-3 py-2 text-sm hover:bg-[rgba(253,241,236,0.13)]" style={{ color: 'var(--brand)' }}>
                    <LogOut size={16} /> {lang === 'tr' ? 'Çıkış Yap' : 'Log out'}
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        {/* Content */}
        <DialogHost lang={lang} />
        <MoneyDialogHost lang={lang} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 md:p-4">
          {children}
        </main>
      </div>
    </div>
  )
}

function NavGroups({ groups, sidebarOpen, lang, onNavigate, roleReady }: {
  groups: MenuGroup[]
  sidebarOpen: boolean
  lang: string
  onNavigate: () => void
  roleReady: boolean
}) {
  const pathname = usePathname()
  const router = useRouter()
  const [folded, setFolded] = useState<boolean | null>(null)   // null: içindeki bir sayfadaysak açık
  // Rolün göremediği bir sayfaya adresten girilirse dashboard'a dön (veri zaten RLS ile korunuyor)
  useEffect(() => {
    if (!roleReady) return
    const allowed = new Set(groups.flatMap(g => g.items.map(i => i.href)))
    const hidden = menuGroups.flatMap(g => g.items.map(i => i.href)).filter(h => h !== '/dashboard' && !allowed.has(h))
    // Genel bakış kapalıysa açılış sayfası Adaylar (yoksa ilk açık sayfa)
    const home = allowed.has('/dashboard') ? '/dashboard' : allowed.has('/dashboard/candidates') ? '/dashboard/candidates' : [...allowed][0]
    if (!home) return
    if (pathname === '/dashboard' && home !== '/dashboard') router.replace(home)
    else if (hidden.some(h => pathname.startsWith(h)) && !allowed.has(pathname)) router.replace(home)
  }, [roleReady, groups, pathname, router])
  const isActiveHref = (href: string) => href === '/dashboard' ? pathname === href : pathname.startsWith(href)
  const page = [...groups, ...menuGroups].flatMap(g => g.items).find(i => isActiveHref(i.href))
  const section = page ? (lang === 'tr' ? page.labelTr : page.labelEn) : pathname.startsWith('/dashboard/profile') ? (lang === 'tr' ? 'Profilim' : 'My Profile') : undefined
  return (
    <>
      <PageTitle section={section} />
      {groups.map(group => {
        const foldable = !!group.fold && sidebarOpen   // dar menüde alt sayfalar doğrudan görünür
        const isOpen = !foldable || !(folded ?? !group.items.some(i => isActiveHref(i.href)))
        return (
        <div key={group.tr} className="mt-4 first:mt-0">
          {foldable && (
            <button type="button" aria-expanded={isOpen} onClick={() => setFolded(isOpen)}
              className="flex items-center gap-3 px-2 py-[3px] mx-2 mb-0.5 rounded-xl hover:bg-[var(--bg2)]" style={{ width: 'calc(100% - 1rem)', color: 'var(--muted2)', border: '1px solid transparent' }}>
              <span className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'var(--bg2)', border: '1px solid var(--line2)' }}><Settings size={16} /></span>
              <span className="text-sm font-medium flex-1 text-left">{lang === 'tr' ? group.tr : group.en}</span>
              <ChevronDown size={14} className={`mr-1 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
          )}
          {isOpen && group.items.map(item => {
            const isActive = isActiveHref(item.href)
            const Icon = item.icon
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={pathname === item.href ? 'page' : undefined}
                title={sidebarOpen ? undefined : (lang === 'tr' ? item.labelTr : item.labelEn)}
                className={`flex items-center px-2 mx-2 rounded-xl mb-0.5 transition-all ${foldable ? "ml-7 gap-2 py-0.5" : "gap-3 py-[3px]"}`}
                style={isActive ? { background: 'rgba(240,150,110,0.22)', color: 'var(--nav-on)', border: '1px solid rgba(240,150,110,0.35)' } : { color: 'var(--muted2)', border: '1px solid transparent' }}
                onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.background = 'var(--bg2)' }}
                onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.background = 'transparent' }}
              >
                <span className={`${foldable ? "w-7 h-7" : "w-8 h-8"} rounded-lg flex items-center justify-center flex-shrink-0`}
                  style={{ background: isActive ? 'rgba(240,150,110,0.22)' : 'var(--bg2)', border: '1px solid var(--line2)' }}>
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
        )
      })}
    </>
  )
}
