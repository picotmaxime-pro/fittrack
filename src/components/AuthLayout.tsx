import type { ReactNode } from 'react'

interface AuthLogoProps {
  compact?: boolean
}

/** Logo et typographie partagés par la connexion et les pages d’authentification. */
export function AuthLogo({ compact = false }: AuthLogoProps) {
  if (compact) {
    return (
      <div className="inline-flex items-center space-x-2.5 px-4 py-2 rounded-full liquid-glass border border-white/15 shadow-2xl">
        <img
          src="/logo/main-logo.jpg"
          alt="FitTrack Logo"
          className="w-7 h-7 rounded-lg object-cover border border-[#ffcf00]/40"
        />
        <span className="text-xs font-black tracking-widest text-white">FITTRACK</span>
      </div>
    )
  }

  return (
    <div className="flex items-center space-x-3.5 mb-6">
      <img
        src="/logo/main-logo.jpg"
        alt="FitTrack Logo"
        className="w-14 h-14 rounded-2xl object-cover shadow-lg border-2 border-[#ffcf00]"
      />
      <div>
        <span className="text-3xl font-black tracking-widest text-white block">
          FITTRACK
        </span>
        <span className="text-[10px] font-black uppercase tracking-widest text-[#ffcf00]">
          Performance &amp; Musculation
        </span>
      </div>
    </div>
  )
}

function AuthHeroImage() {
  return (
    <div className="hidden lg:block relative w-[54%] xl:w-[56%] h-full overflow-hidden bg-[#1D1C24]">
      <div
        className="w-full h-full relative"
        style={{ clipPath: 'polygon(0 0, 100% 0, 88% 100%, 0 100%)' }}
      >
        <img
          src="/menu-media/menu.jpg"
          alt="Athlète FitTrack Musculation"
          className="w-full h-full object-cover object-[center_20%]"
        />
      </div>
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none"
        preserveAspectRatio="none"
        viewBox="0 0 100 100"
        aria-hidden="true"
      >
        <line
          x1="100"
          y1="0"
          x2="88"
          y2="100"
          stroke="rgba(255, 207, 0, 0.4)"
          strokeWidth="0.4"
        />
      </svg>
    </div>
  )
}

function AuthMobileBackground() {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-0 lg:hidden">
      <img
        src="/menu-media/menu.jpg"
        alt="Entraînement FitTrack"
        className="w-full h-full object-cover object-[center_22%]"
      />
    </div>
  )
}

interface AuthPageShellProps {
  title: string
  description: string
  icon: ReactNode
  children: ReactNode
}

/**
 * Même composition que Auth : image et formulaire sur PC, fond sportif et
 * carte liquid-glass sur mobile. Le contenu n’est rendu qu’une seule fois.
 */
export default function AuthPageShell({
  title,
  description,
  icon,
  children,
}: AuthPageShellProps) {
  const heading = (
    <div className="mb-6">
      <div className="flex items-center space-x-3 mb-3">
        <div className="w-12 h-12 shrink-0 rounded-2xl bg-[#ffcf00]/10 border border-[#ffcf00]/20 flex items-center justify-center">
          {icon}
        </div>
        <h1 className="text-xl font-extrabold tracking-tight text-white">{title}</h1>
      </div>
      <p className="text-xs text-gray-400 leading-relaxed">{description}</p>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#1D1C24] text-white lg:flex lg:h-screen lg:overflow-hidden">
      <AuthHeroImage />

      <div className="relative flex min-h-[100dvh] flex-col justify-between overflow-x-hidden bg-[#1D1C24] lg:h-full lg:min-h-0 lg:w-[46%] lg:flex-none lg:items-center lg:justify-center lg:overflow-y-auto lg:p-8 xl:w-[44%] xl:p-14">
        <AuthMobileBackground />

        <div className="relative z-10 p-4 pt-6 lg:hidden">
          <AuthLogo compact />
        </div>

        <div className="flex-1 min-h-[120px] pointer-events-none lg:hidden" />

        <div className="relative z-10 w-full p-4 pb-6 lg:w-full lg:max-w-md lg:p-0">
          <div className="w-full max-w-md mx-auto rounded-3xl p-5 liquid-glass border border-white/15 shadow-2xl lg:mx-0 lg:max-w-none lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none">
            <div className="hidden lg:block">
              <AuthLogo />
              <div className="mb-6 space-y-1.5">
                <h2 className="text-2xl xl:text-3xl font-black text-white tracking-tight">
                  Prêt à vous entraîner ?
                </h2>
                <p className="text-sm text-gray-300 font-medium">
                  Suivez vos séries, charges et progrès en toute simplicité.
                </p>
              </div>
            </div>

            {heading}
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
