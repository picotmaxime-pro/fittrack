import { Link, useLocation } from 'react-router-dom'
import { Home, Plus, History, Settings, Sparkles } from 'lucide-react'

const navItems = [
  { path: '/', icon: Home, label: 'Accueil' },
  { path: '/programs?tab=templates', icon: Sparkles, label: 'Séances', isSpecial: true },
  { path: '/session/new', icon: Plus, label: 'Créer', isCenterCta: true },
  { path: '/history', icon: History, label: 'Historique' },
  { path: '/settings', icon: Settings, label: 'Profil' },
]

export default function Navigation() {
  const location = useLocation()

  return (
    <nav className="fixed bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-md sm:max-w-lg z-50">
      <div className="liquid-dock rounded-3xl p-1.5 sm:p-2 flex items-center justify-between gap-1">
        {navItems.map(({ path, icon: Icon, label, isCenterCta }) => {
          const basePath = path.split('?')[0]
          const isActive = location.pathname === basePath || (basePath === '/' && location.pathname === '/')

          if (isCenterCta) {
            return (
              <Link
                key={path}
                to={path}
                aria-label={label}
                className="group flex flex-col items-center justify-center px-1"
              >
                <div className="w-10 h-10 rounded-2xl bg-[#ffcf00] hover:bg-[#ffd924] active:bg-[#e6ba00] transition-all duration-200 transform group-active:scale-95 flex items-center justify-center text-[#141319] shadow-md">
                  <Plus size={22} className="stroke-[3]" />
                </div>
                <span className="text-[10px] font-black tracking-wider text-[#ffcf00] mt-0.5">
                  {label}
                </span>
              </Link>
            )
          }

          return (
            <Link
              key={path}
              to={path}
              className={`relative flex-1 flex flex-col items-center justify-center py-2 px-1 rounded-2xl transition-all duration-200 ${
                isActive
                  ? 'text-white'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              {isActive && (
                <div className="absolute inset-0 bg-white/[0.08] rounded-2xl border border-white/[0.12] -z-10" />
              )}

              <div className="relative">
                <Icon
                  size={20}
                  className={`transition-transform duration-150 ${
                    isActive ? 'scale-105 text-[#ffcf00]' : 'text-gray-400'
                  }`}
                />
              </div>

              <span
                className={`text-[10px] mt-1 tracking-tight transition-all ${
                  isActive
                    ? 'font-bold text-[#ffcf00]'
                    : 'font-medium text-gray-400'
                }`}
              >
                {label}
              </span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
