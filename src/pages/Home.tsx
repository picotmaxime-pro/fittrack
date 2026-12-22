import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Plus,
  Play,
  CalendarDays,
  History,
  Clock,
  Dumbbell,
  Sparkles,
  BookOpen,
  ChevronRight,
  Trophy
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import ActiveWorkoutBanner from '../components/ActiveWorkoutBanner'
import NameSetupModal from '../components/NameSetupModal'

interface RecentWorkout {
  id: string
  session_id: string | null
  session_name: string
  completed_at: string
  started_at: string
  session_snapshot?: { session_exercises?: unknown[] }
}

interface AvailableSession {
  id: string
  name: string
  created_at: string
  planned_day?: string | null
  categories?: string[]
  accent_color?: string | null
  last_performed_at?: string | null
  estimated_seconds?: number
  session_exercises?: Array<{ count?: number }>
}

export default function Home() {
  const { user } = useAuth()
  const [sessions, setSessions] = useState<RecentWorkout[]>([])
  const [availableSessions, setAvailableSessions] = useState<AvailableSession[]>([])
  const [showAllSessions, setShowAllSessions] = useState(false)
  const [sessionSort, setSessionSort] = useState<'created-desc' | 'created-asc' | 'performed-desc' | 'performed-asc' | 'name'>('created-desc')
  const [loading, setLoading] = useState(true)
  const [userProfile, setUserProfile] = useState<{ first_name?: string; last_name?: string } | null>(null)
  const [showNameModal, setShowNameModal] = useState(false)

  useEffect(() => {
    if (user) {
      loadRecentSessions()
      loadAvailableSessions()
      loadUserProfile()
    }
  }, [user])

  useEffect(() => {
    if (!user) return
    try {
      const stored = localStorage.getItem(`fittrack_session_sort_${user.id}`)
      if (stored === 'created-desc' || stored === 'created-asc' || stored === 'performed-desc' || stored === 'performed-asc' || stored === 'name') {
        setSessionSort(stored)
      }
    } catch (error) {
      console.warn('Unable to restore session sort preference:', error)
    }
  }, [user])

  const handleSessionSortChange = (value: typeof sessionSort) => {
    setSessionSort(value)
    if (!user) return
    try {
      localStorage.setItem(`fittrack_session_sort_${user.id}`, value)
    } catch (error) {
      console.warn('Unable to save session sort preference:', error)
    }
  }

  const loadUserProfile = async () => {
    if (!user) return

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('first_name, last_name')
        .eq('id', user.id)
        .single()

      if (error) throw error
      setUserProfile(data)

      if (!data?.first_name) {
        setShowNameModal(true)
      }
    } catch (error) {
      console.warn('Profile fallback:', error)
      setUserProfile({ first_name: 'Alexandre', last_name: 'R.' })
    }
  }

  const loadRecentSessions = async () => {
    if (!user) return

    try {
      const { data, error } = await supabase
        .from('workout_instances')
        .select('*')
        .eq('status', 'completed')
        .order('completed_at', { ascending: false })
        .limit(5)

      if (error) throw error

      setSessions(data || [])
    } catch (error) {
      console.warn('Unable to load recent workouts:', error)
      setSessions([])
    } finally {
      setLoading(false)
    }
  }

  const loadAvailableSessions = async () => {
    if (!user) return

    try {
      const { data, error } = await supabase
        .from('sessions')
        .select('*, session_exercises (count)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })

      if (error) throw error
      setAvailableSessions(data || [])
    } catch (error) {
      console.warn('Unable to load available sessions:', error)
      setAvailableSessions([])
    }
  }

  const sortedAvailableSessions = useMemo(() => [...availableSessions].sort((a, b) => {
    if (sessionSort === 'name') return a.name.localeCompare(b.name, 'fr')
    if (sessionSort === 'performed-desc' || sessionSort === 'performed-asc') {
      if (!a.last_performed_at && !b.last_performed_at) return 0
      if (!a.last_performed_at) return 1
      if (!b.last_performed_at) return -1
      const comparison = new Date(a.last_performed_at).getTime() - new Date(b.last_performed_at).getTime()
      return sessionSort === 'performed-asc' ? comparison : -comparison
    }
    const comparison = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    return sessionSort === 'created-asc' ? comparison : -comparison
  }), [availableSessions, sessionSort])

  const visibleAvailableSessions = showAllSessions ? sortedAvailableSessions : sortedAvailableSessions.slice(0, 5)

  const formatEstimatedDuration = (seconds: number) => {
    const minutes = Math.max(1, Math.round(seconds / 60))
    return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60 ? `${minutes % 60} min` : ''}` : `~ ${minutes} min`
  }

  const formatInfoDate = (value: string) => new Date(value).toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'short', year: 'numeric',
  })

  const handleNameComplete = (firstName: string, lastName: string) => {
    setUserProfile({ first_name: firstName, last_name: lastName })
  }

  const getGreeting = () => {
    const hour = new Date().getHours()
    if (hour >= 5 && hour < 12) return 'Bonjour'
    if (hour >= 12 && hour < 18) return 'Bon après-midi'
    return 'Bonsoir'
  }

  const getInitials = () => {
    if (userProfile?.first_name) {
      return (userProfile.first_name[0] + (userProfile.last_name?.[0] || '')).toUpperCase()
    }
    return 'FT'
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8f7f4] dark:bg-[#1D1C24]">
        <div className="w-8 h-8 rounded-full border-2 border-[#ffcf00]/30 border-t-[#ffcf00] animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f8f7f4] text-[#25222d] dark:bg-[#1D1C24] dark:text-gray-100 pb-32">
      {/* ======================================================== */}
      {/* HEADER : Liquid Glass discret et professionnel           */}
      {/* ======================================================== */}
      <header className="sticky top-0 z-40 bg-white/85 dark:bg-[#363544]/80 backdrop-blur-xl border-b border-[#e6e1d8] dark:border-white/[0.08] px-4 sm:px-6 py-3.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <img
              src="/logo/main-logo.jpg"
              alt="FitTrack Logo"
              className="w-9 h-9 rounded-xl object-cover shadow-sm border border-[#ffcf00]/30"
            />
            <div>
              <span className="font-extrabold tracking-tight text-lg text-[#25222d] dark:text-white">
                FITTRACK
              </span>
              <p className="text-[11px] text-gray-400 capitalize hidden sm:block">
                {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
              </p>
            </div>
          </div>

          <Link
            to="/settings"
            className="flex items-center sm:space-x-2.5 p-1 sm:py-1.5 sm:pl-3 sm:pr-1.5 rounded-xl sm:bg-[#f5f2ec] sm:hover:bg-[#ece7df] sm:border sm:border-[#e6e1d8] dark:sm:bg-white/[0.04] dark:sm:hover:bg-white/[0.08] dark:sm:border-white/[0.08] transition-all group"
          >
            <div className="text-right hidden sm:block">
              <p className="text-xs font-semibold text-[#25222d] dark:text-white group-hover:text-[#c49f00] dark:group-hover:text-[#ffcf00] transition-colors">
                {userProfile?.first_name || 'Athlète'}
              </p>
              <p className="text-[10px] text-gray-400">Mon profil</p>
            </div>
            <div className="w-8 h-8 rounded-xl bg-[#ffcf00] flex items-center justify-center text-[#141319] text-xs font-black shadow-sm transition-all">
              {getInitials()}
            </div>
          </Link>
        </div>
      </header>

      {/* ======================================================== */}
      {/* CONTENU PRINCIPAL : Liquid Glass & Style Moderne         */}
      {/* ======================================================== */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-5 space-y-6">

        {/* Bannière séance active */}
        <ActiveWorkoutBanner />

        {/* Accueil & Bouton principal */}
        <section className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#ffcf00]">
                Tableau de bord
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#25222d] dark:text-white tracking-tight mt-0.5">
                {getGreeting()}, {userProfile?.first_name || 'Athlète'}
              </h1>
            </div>
            <span className="text-xs text-gray-400 font-medium hidden sm:block">
              {new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
            </span>
          </div>

          {/* Bouton d'action principal NOUVELLE SÉANCE */}
          <Link
            to="/session/new"
            className="w-full flex items-center justify-between p-4 sm:p-5 rounded-2xl text-[#141319] font-black bg-[#ffcf00] hover:bg-[#ffd924] active:bg-[#e6b800] transition-all duration-200 shadow-xl group"
          >
            <div className="flex items-center space-x-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#141319] flex items-center justify-center text-[#ffcf00]">
                <Plus size={22} className="stroke-[2.5]" />
              </div>
              <div className="text-left">
                <span className="block text-base tracking-wide uppercase font-black">
                  Nouvelle séance
                </span>
                <span className="block text-xs text-[#141319]/80 font-medium">
                  Démarrer un entraînement libre
                </span>
              </div>
            </div>
            <div className="w-8 h-8 rounded-xl bg-[#141319]/10 flex items-center justify-center group-hover:translate-x-1 transition-transform">
              <ChevronRight size={18} />
            </div>
          </Link>
        </section>

        {/* Volume d'entraînement */}
        <section>
          <div className="p-4 rounded-2xl liquid-glass flex items-center justify-between transition-all">
            <div className="flex items-center space-x-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#ffcf00] flex items-center justify-center text-[#141319] shrink-0 font-black shadow-md">
                <Trophy size={20} />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-gray-400">Activité récente</p>
                <p className="text-base sm:text-lg font-black text-[#25222d] dark:text-white mt-0.5">
                  {sessions.length} séance{sessions.length !== 1 ? 's' : ''} <span className="text-xs text-gray-400 font-normal">terminée{sessions.length !== 1 ? 's' : ''}</span>
                </p>
              </div>
            </div>
            {sessions.length > 0 && (
              <Link
                to="/history"
                className="text-xs font-bold text-[#ffcf00] hover:underline flex items-center space-x-1"
              >
                <span>Historique</span>
                <ChevronRight size={14} />
              </Link>
            )}
          </div>
        </section>

        {/* Carte Programmes & Séances Clés en Main */}
        <section>
          <Link
            to="/programs"
            className="group relative block w-full rounded-3xl overflow-hidden border border-white/10 shadow-2xl transition-all duration-300"
          >
            {/* Image de fond avec recadrage minimal pour préserver l'athlète et la barre */}
            <div className="relative w-full h-56 sm:h-64 md:h-72 bg-[#1D1C24] overflow-hidden">
              <img
                src="/covers/programs.jpg"
                alt="Programmes et Séances adaptées"
                className="w-full h-full object-cover object-[center_32%] group-hover:scale-105 transition-transform duration-500"
              />
              {/* Voile sombre pour lisibilité sans dégradé */}
              <div className="absolute inset-0 bg-black/55" />
            </div>

            {/* Contenu textuel et actions superposés */}
            <div className="theme-image-content absolute inset-0 p-5 sm:p-6 flex flex-col justify-between z-10">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-full bg-black/70 backdrop-blur-md border border-white/20 text-white text-xs font-black tracking-wide shadow-lg">
                  <Sparkles size={13} className="text-[#ffcf00]" />
                  <span>Séances adaptées</span>
                </span>
                <div className="w-8 h-8 rounded-full bg-black/70 backdrop-blur-md border border-white/20 flex items-center justify-center text-white group-hover:translate-x-1 transition-all">
                  <ChevronRight size={18} />
                </div>
              </div>

              <div>
                <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight drop-shadow-md">
                  Trouve ta séance
                </h2>
                <p className="text-xs sm:text-sm text-gray-200 mt-1 max-w-md drop-shadow">
                  Objectifs, niveaux, durées, catégories... tout est prêt.
                </p>

                <div className="mt-3.5 inline-flex items-center space-x-2 px-4 py-2.5 rounded-2xl bg-[#ffcf00] text-[#141319] font-black text-xs sm:text-sm transition-all duration-200 shadow-xl group-hover:bg-[#ffd924]">
                  <span>Explorer les séances</span>
                  <ChevronRight size={16} className="stroke-[2.5]" />
                </div>
              </div>
            </div>
          </Link>
        </section>

        {/* Liste des Séances Récentes */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div>
              <h3 className="text-base font-bold text-[#25222d] dark:text-white">Séances à faire</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Vos séances créées, prêtes à démarrer. {availableSessions.length} au total.</p>
            </div>
            <Link to="/session/new" className="text-xs font-bold text-[#c49f00] dark:text-[#ffcf00] hover:underline">Créer</Link>
          </div>

          {availableSessions.length === 0 ? (
            <div className="card p-6 text-center">
              <p className="text-sm font-semibold text-[#25222d] dark:text-white">Aucune séance créée</p>
              <Link to="/session/new" className="btn-primary inline-flex mt-3 py-2 px-4 text-xs">Créer une séance</Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 px-1">
                <label htmlFor="session-sort" className="text-xs font-bold text-gray-500 dark:text-gray-400 shrink-0">Trier par</label>
                <select id="session-sort" value={sessionSort} onChange={event => handleSessionSortChange(event.target.value as typeof sessionSort)} className="input-field py-2 text-xs flex-1">
                  <option value="created-desc">Création : plus récente</option>
                  <option value="created-asc">Création : plus ancienne</option>
                  <option value="performed-desc">Réalisation : plus récente</option>
                  <option value="performed-asc">Réalisation : plus ancienne</option>
                  <option value="name">Ordre alphabétique</option>
                </select>
              </div>
              {visibleAvailableSessions.map(session => {
                const exerciseCount = session.session_exercises?.[0]?.count || 0
                const isAdapted = session.name.startsWith('Séance adaptée')
                const estimatedDuration = formatEstimatedDuration(session.estimated_seconds || exerciseCount * 60)
                return <div key={session.id} className="card p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap gap-1.5 mb-1">
                      {isAdapted && <span className="rounded-full bg-[#f03654]/10 border border-[#f03654]/25 px-2 py-0.5 text-[10px] font-bold text-[#d92844] dark:text-[#f46279]"><BookOpen size={10} className="inline mr-1" />Séance adaptée</span>}
                      {session.planned_day && <span className="rounded-full bg-[#ffcf00]/15 border border-[#ffcf00]/30 px-2 py-0.5 text-[10px] font-bold text-[#8a7000] dark:text-[#ffcf00]">{session.planned_day}</span>}
                      {session.categories?.map(category => <span key={category} className="rounded-full px-2 py-0.5 text-[10px] font-bold border" style={{ borderColor: session.accent_color || '#ffcf00', color: session.accent_color || '#b89500', backgroundColor: `${session.accent_color || '#ffcf00'}18` }}>{category}</span>)}
                    </div>
                    <h4 className="font-bold text-[#25222d] dark:text-white text-sm truncate">{session.name}</h4>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-gray-500 dark:text-gray-400">
                      <span className="inline-flex items-center gap-1"><CalendarDays size={13} />Créée le {formatInfoDate(session.created_at)}</span>
                      {session.last_performed_at && <span className="inline-flex items-center gap-1"><History size={13} />Faite le {formatInfoDate(session.last_performed_at)}</span>}
                      <span className="inline-flex items-center gap-1"><Clock size={13} />{estimatedDuration}</span>
                      <span className="inline-flex items-center gap-1"><Dumbbell size={13} />{exerciseCount} ex.</span>
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <Link to={`/session/${session.id}`} title="Voir les détails" className="w-9 h-9 rounded-xl border border-[#e6e1d8] dark:border-white/10 bg-[#f5f2ec] dark:bg-white/[0.05] text-[#56515f] dark:text-gray-300 flex items-center justify-center"><ChevronRight size={17} /></Link>
                    <Link to={`/run/${session.id}`} title="Démarrer" className="w-9 h-9 rounded-xl bg-[#ffcf00] hover:bg-[#ffd924] text-[#141319] flex items-center justify-center shadow-sm"><Play size={15} className="fill-current ml-0.5" /></Link>
                  </div>
                </div>
              })}
              {availableSessions.length > 5 && <button type="button" onClick={() => setShowAllSessions(current => !current)} className="w-full btn-secondary text-sm">{showAllSessions ? 'Réduire la liste' : `Voir les ${availableSessions.length - 5} autres séances`}</button>}
            </div>
          )}
        </section>

      </main>

      <NameSetupModal
        isOpen={showNameModal}
        onClose={() => setShowNameModal(false)}
        onComplete={handleNameComplete}
      />
    </div>
  )
}
