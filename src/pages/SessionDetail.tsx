import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, Copy, ExternalLink, Play, Trash2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'

interface SessionExercise {
  id: string
  exercise_name: string
  target_sets: number
  target_reps: number
  weight: number | null
  rest_seconds: number
  order_index: number
}

interface Session {
  id: string
  name: string
  date: string
  created_at: string
  planned_day?: string | null
  categories?: string[]
  accent_color?: string | null
  session_exercises: SessionExercise[]
}

interface WorkoutInstance {
  id: string
  completed_at: string
  started_at: string
}

function youtubeSearchUrl(query: string) {
  const q = encodeURIComponent(`${query} exercice`)
  return `https://www.youtube.com/results?search_query=${q}`
}

export default function SessionDetail() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState(false)
  const [completedWorkouts, setCompletedWorkouts] = useState<WorkoutInstance[]>([])

  useEffect(() => {
    if (id && user) {
      loadSession()
    }
  }, [id, user])

  const loadSession = async () => {
    if (!id || !user) return

    try {
      const { data, error } = await supabase
        .from('sessions')
        .select(`
          *,
          session_exercises (*)
        `)
        .eq('id', id)
        .eq('user_id', user.id)
        .single()

      if (error) throw error

      // Sort exercises by order_index
      data.session_exercises.sort((a: SessionExercise, b: SessionExercise) => 
        a.order_index - b.order_index
      )

      setSession(data)

      const { data: workouts, error: workoutsError } = await supabase
        .from('workout_instances')
        .select('*')
        .eq('session_id', id)
        .eq('status', 'completed')

      if (workoutsError) throw workoutsError
      setCompletedWorkouts(workouts || [])
    } catch (error) {
      console.error('Error loading session:', error)
      navigate('/')
    } finally {
      setLoading(false)
    }
  }

  const duplicateSession = async () => {
    if (!session || !user) return

    try {
      // Create new session
      const { data: newSession, error: sessionError } = await supabase
        .from('sessions')
        .insert({
          user_id: user.id,
          name: `${session.name} (copie)`,
          date: new Date().toISOString(),
          planned_day: session.planned_day,
          categories: session.categories || [],
          accent_color: session.accent_color,
        })
        .select()
        .single()

      if (sessionError) throw sessionError

      // Create session exercises
      const sessionExercises = session.session_exercises.map(exercise => ({
        session_id: newSession.id,
        exercise_name: exercise.exercise_name,
        target_sets: exercise.target_sets,
        target_reps: exercise.target_reps,
        weight: exercise.weight,
        rest_seconds: exercise.rest_seconds,
        order_index: exercise.order_index
      }))

      const { error: exercisesError } = await supabase
        .from('session_exercises')
        .insert(sessionExercises)

      if (exercisesError) throw exercisesError

      navigate(`/session/${newSession.id}`)
    } catch (error) {
      console.error('Error duplicating session:', error)
      alert('Erreur lors de la duplication')
    }
  }

  const deleteSession = async () => {
    if (!session || !user || !confirm('Êtes-vous sûr de vouloir supprimer cette séance ?')) return

    setDeleting(true)
    try {
      const { error } = await supabase
        .from('sessions')
        .delete()
        .eq('id', session.id)
        .eq('user_id', user.id)

      if (error) throw error
      navigate('/')
    } catch (error) {
      console.error('Error deleting session:', error)
      alert('Erreur lors de la suppression')
    } finally {
      setDeleting(false)
    }
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    })
  }

  const formatTime = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const formatRestTime = (seconds: number) => {
    if (seconds < 60) return `${seconds}s`
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = seconds % 60
    return remainingSeconds > 0 ? `${minutes}m ${remainingSeconds}s` : `${minutes}m`
  }

  const formatShortDate = (value: string) => new Date(value).toLocaleDateString('fr-FR', {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })

  const completedThisWeek = completedWorkouts.filter(workout => {
    const date = new Date(workout.completed_at)
    const now = new Date()
    const day = now.getDay() || 7
    const monday = new Date(now)
    monday.setHours(0, 0, 0, 0)
    monday.setDate(now.getDate() - day + 1)
    return date >= monday
  }).length

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#ffcf00]/30 border-t-[#ffcf00] animate-spin" />
      </div>
    )
  }

  if (!session) {
    return (
      <div className="max-w-md mx-auto p-4 text-center">
        <p className="text-gray-500 dark:text-gray-400">Séance non trouvée</p>
      </div>
    )
  }

  return (
    <div className="max-w-md mx-auto p-4">
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={() => navigate(-1)}
          className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
        >
          <ArrowLeft size={24} />
        </button>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white text-center flex-1">
          {session.name}
        </h1>
        <div className="w-10" />
      </div>

      <div className="mb-6">
        {(session.planned_day || session.categories?.length) && <div className="flex flex-wrap justify-center gap-2 mb-4">
          {session.planned_day && <span className="rounded-full px-3 py-1 text-xs font-bold bg-[#ffcf00]/15 text-[#8a7000] dark:text-[#ffcf00] border border-[#ffcf00]/30">Prévue : {session.planned_day}</span>}
          {session.categories?.map(category => <span key={category} className="rounded-full px-3 py-1 text-xs font-bold border" style={{ borderColor: session.accent_color || '#ffcf00', color: session.accent_color || '#b89500' }}>{category}</span>)}
        </div>}
        <div className="text-center text-gray-600 dark:text-gray-400 mb-4">
          <p>{formatDate(session.date)}</p>
          <p className="text-sm">Créée le {formatDate(session.created_at)} à {formatTime(session.created_at)}</p>
        </div>

        <div className="card mb-4 p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-[#c49f00] dark:text-[#ffcf00]">Suivi de la séance</p>
              <p className="text-sm text-[#25222d] dark:text-white mt-1"><strong>{completedWorkouts.length}</strong> réalisation{completedWorkouts.length !== 1 ? 's' : ''} terminée{completedWorkouts.length !== 1 ? 's' : ''}</p>
            </div>
            <div className="text-right text-xs text-gray-500 dark:text-gray-400"><strong className="block text-[#25222d] dark:text-white text-sm">{completedThisWeek}</strong> cette semaine</div>
          </div>
          {completedWorkouts.length > 0 && <div className="mt-3 pt-3 border-t border-[#e6e1d8] dark:border-white/10">
            <p className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">Dernières réalisations</p>
            <div className="space-y-1">{completedWorkouts.slice(0, 3).map(workout => <p key={workout.id} className="text-xs text-[#56515f] dark:text-gray-300">{formatShortDate(workout.completed_at)}</p>)}</div>
          </div>}
        </div>

        <div className="flex space-x-2">
          <Link
            to={`/run/${session.id}`}
            className="flex-1 btn-primary flex items-center justify-center space-x-2"
          >
            <Play size={20} className="fill-current" />
            <span>Commencer</span>
          </Link>
          <button
            onClick={duplicateSession}
            className="btn-secondary flex items-center justify-center"
          >
            <Copy size={20} />
          </button>
          <button
            onClick={deleteSession}
            disabled={deleting}
            className="btn-secondary text-[#f03654] hover:bg-[#f03654]/15 flex items-center justify-center disabled:opacity-50"
          >
            <Trash2 size={20} />
          </button>
        </div>
      </div>

      <div>
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
          Exercices ({session.session_exercises.length})
        </h2>

        <div className="space-y-3">
          {session.session_exercises.map((exercise, index) => (
            <div
              key={exercise.id}
              className="bg-white dark:bg-[#363544] rounded-2xl p-4 border border-gray-200 dark:border-white/10 shadow-sm"
            >
              <div className="flex items-start justify-between mb-2">
                <h3 className="font-bold text-gray-900 dark:text-white">
                  {exercise.exercise_name}
                </h3>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  #{index + 1}
                </span>
              </div>

              <button
                type="button"
                onClick={() => window.open(youtubeSearchUrl(exercise.exercise_name), '_blank', 'noopener,noreferrer')}
                className="w-full mb-3 flex items-center justify-between rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/60 dark:bg-black/20 px-3 py-2 hover:bg-gray-100 dark:hover:bg-black/30 transition-colors"
                aria-label="Ouvrir la démonstration YouTube"
              >
                <div className="flex items-center space-x-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#f03654]/15 border border-[#f03654]/30 text-[#f03654] flex items-center justify-center shrink-0">
                    <Play size={16} className="fill-current ml-0.5" />
                  </div>
                  <div className="min-w-0 text-left">
                    <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate">Démonstration</div>
                    <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">YouTube</div>
                  </div>
                </div>
                <ExternalLink size={14} className="text-gray-400 shrink-0" />
              </button>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-gray-500 dark:text-gray-400">Séries:</span>
                  <span className="ml-2 font-medium">{exercise.target_sets}</span>
                </div>
                <div>
                  <span className="text-gray-500 dark:text-gray-400">Répétitions:</span>
                  <span className="ml-2 font-medium">{exercise.target_reps}</span>
                </div>
                {exercise.weight && (
                  <div>
                    <span className="text-gray-500 dark:text-gray-400">Poids:</span>
                    <span className="ml-2 font-medium">{exercise.weight} kg</span>
                  </div>
                )}
                <div>
                  <span className="text-gray-500 dark:text-gray-400">Repos:</span>
                  <span className="ml-2 font-medium">{formatRestTime(exercise.rest_seconds)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
