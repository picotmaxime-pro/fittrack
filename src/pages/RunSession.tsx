import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, Clock, ExternalLink, Play } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useWorkout } from '../contexts/WorkoutContext'
import { supabase, createSessionWithExercises } from '../lib/supabase'
import { userStorageKey } from '../lib/userStorage'
import RestTimer from '../components/RestTimer'
import SetTracker from '../components/SetTracker'

const MONTHLY_LIGHT_STORAGE_KEY = 'fittrack_monthly_light_state_v1'

type MonthlyLightState = {
  userId: string
  planId: string
  weeks: number
  frequencyPerWeek: 2 | 3 | 4 | 5
  schedule: Array<{ name: string; category: string; level: string; estimatedMinutes: number }>
  currentIndex: number
  currentSessionId: string
  createdAt: string
}

function youtubeSearchUrl(query: string) {
  const q = encodeURIComponent(`${query} exercice`)
  return `https://www.youtube.com/results?search_query=${q}`
}

function getMonthlyLightState(userId: string): MonthlyLightState | null {
  try {
    const raw = localStorage.getItem(userStorageKey(MONTHLY_LIGHT_STORAGE_KEY, userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as MonthlyLightState
    if (!parsed || parsed.userId !== userId) return null
    if (!Array.isArray(parsed.schedule) || typeof parsed.currentIndex !== 'number' || typeof parsed.currentSessionId !== 'string') return null
    return parsed
  } catch {
    return null
  }
}

function setMonthlyLightState(state: MonthlyLightState) {
  localStorage.setItem(userStorageKey(MONTHLY_LIGHT_STORAGE_KEY, state.userId), JSON.stringify(state))
}

async function createSessionFromTemplate(userId: string, sessionName: string, exercises: SessionExercise[]) {
  void userId // Le serveur déduit le propriétaire du cookie de session.
  const { data: created, error } = await createSessionWithExercises({
    name: sessionName,
    date: new Date().toISOString(),
    exercises: exercises.map((exercise, index) => ({
      exercise_name: exercise.exercise_name,
      target_sets: exercise.target_sets,
      target_reps: exercise.target_reps,
      weight: exercise.weight,
      rest_seconds: exercise.rest_seconds,
      order_index: index,
    })),
  })
  if (error) throw error
  return created.id as string
}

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
  session_exercises: SessionExercise[]
}

export default function RunSession() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const { workoutState, startWorkout, updateProgress, endRest, endWorkout } = useWorkout()
  const navigate = useNavigate()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(0)
  const [currentSetIndex, setCurrentSetIndex] = useState(0)
  const [completedSets, setCompletedSets] = useState<Record<string, number[]>>({})
  const [isResting, setIsResting] = useState(false)
  const [restTimeLeft, setRestTimeLeft] = useState(0)
  const [sessionCompleted, setSessionCompleted] = useState(false)
  const [autoAdvancing, setAutoAdvancing] = useState(false)


  useEffect(() => {
    if (id && user) {
      loadSession()
    }
  }, [id, user])

  // Restore workout state if it exists
  useEffect(() => {
    if (workoutState && workoutState.sessionId === id) {
      setCurrentExerciseIndex(workoutState.currentExerciseIndex)
      setCurrentSetIndex(workoutState.currentSetIndex)
      setCompletedSets(workoutState.completedSets)
      setIsResting(workoutState.isResting)
      if (workoutState.restEndTime) {
        setRestTimeLeft(Math.max(0, Math.ceil((workoutState.restEndTime - Date.now()) / 1000)))
      }
    }
  }, [workoutState, id])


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

      data.session_exercises.sort((a: SessionExercise, b: SessionExercise) => 
        a.order_index - b.order_index
      )

      setSession(data)

      // Crée ou restaure l'instance serveur ; un second appareil retrouve la
      // même séance active au lieu d'en créer une concurrente.
      if (id && (!workoutState || workoutState.sessionId !== id)) {
        const activeWorkout = await startWorkout(id, data.name, data)
        if (activeWorkout && activeWorkout.sessionId !== id) {
          navigate(`/run/${activeWorkout.sessionId}`, { replace: true })
          return
        }
      }
    } catch (error) {
      console.error('Error loading session:', error)
      navigate('/')
    } finally {
      setLoading(false)
    }
  }

  const currentExercise = session?.session_exercises[currentExerciseIndex]
  const currentSetNumber = currentSetIndex + 1

  useEffect(() => {
    const advanceMonthlyLight = async () => {
      if (!sessionCompleted || !user || !session) return
      if (autoAdvancing) return

      const st = getMonthlyLightState(user.id)
      if (!st) return
      if (st.currentSessionId !== session.id) return

      // If there is a next session, create it and update state, then delete current.
      const nextIndex = st.currentIndex + 1
      if (nextIndex >= st.schedule.length) {
        // End of program: keep the last session in history (do not delete), but clear the light state.
        localStorage.removeItem(userStorageKey(MONTHLY_LIGHT_STORAGE_KEY, user.id))
        return
      }

      setAutoAdvancing(true)
      try {
        // Reuse the exercise structure from the current loaded session as a safe fallback.
        // This ensures we never block the user due to a missing template match.
        const nextName = `Programme (mois) • ${st.planId} • S${Math.floor(nextIndex / st.frequencyPerWeek) + 1}-${(nextIndex % st.frequencyPerWeek) + 1}`
        const nextSessionId = await createSessionFromTemplate(user.id, nextName, session.session_exercises)

        setMonthlyLightState({
          ...st,
          currentIndex: nextIndex,
          currentSessionId: nextSessionId,
        })

        // Keep this executed session so it remains in the user's history.
        navigate(`/session/${nextSessionId}`)
      } catch (e) {
        console.error('Monthly light auto-advance failed:', e)
      } finally {
        setAutoAdvancing(false)
      }
    }

    advanceMonthlyLight()
  }, [autoAdvancing, navigate, session, sessionCompleted, user])

  const handleSetComplete = async (reps: number) => {
    if (!session || !user) return

    const currentExercise = session.session_exercises[currentExerciseIndex]
    if (!currentExercise) return

    try {
      if (!workoutState?.instanceId) {
        throw new Error('La séance active n’est pas encore synchronisée.')
      }

      const { error: setError } = await supabase.from('workout_instance_sets').insert({
        workout_instance_id: workoutState.instanceId,
        session_exercise_id: currentExercise.id,
        set_number: currentSetNumber,
        planned_reps: currentExercise.target_reps,
        completed_reps: reps,
        completed_at: new Date().toISOString()
      })
      if (setError) throw setError
    } catch (error) {
      console.error('Error saving set:', error)
      alert('La série n’a pas été enregistrée. Vérifiez votre connexion puis réessayez.')
      return
    }

    // Update local state
    const exerciseKey = `${currentExerciseIndex}-${currentExercise.id}`
    const updatedCompletedSets = {
      ...completedSets,
      [exerciseKey]: [...(completedSets[exerciseKey] || []), reps]
    }
    setCompletedSets(updatedCompletedSets)

    // Move to next set or exercise
    if (currentSetIndex + 1 < currentExercise.target_sets) {
      const newSetIndex = currentSetIndex + 1
      setCurrentSetIndex(newSetIndex)
      setIsResting(true)
      setRestTimeLeft(currentExercise.rest_seconds)
      updateProgress(currentExerciseIndex, newSetIndex, updatedCompletedSets, currentExercise.rest_seconds)
    } else if (currentExerciseIndex + 1 < session.session_exercises.length) {
      const newExerciseIndex = currentExerciseIndex + 1
      setCurrentExerciseIndex(newExerciseIndex)
      setCurrentSetIndex(0)
      setIsResting(true)
      setRestTimeLeft(currentExercise.rest_seconds)
      updateProgress(newExerciseIndex, 0, updatedCompletedSets, currentExercise.rest_seconds)
    } else {
      if (await endWorkout('completed')) {
        setSessionCompleted(true)
      } else {
        alert('La fin de séance n’a pas été confirmée par le serveur. Réessayez dans un instant.')
      }
    }
  }

  const isSetCompletedCheck = (exerciseIndex: number, setIndex: number) => {
    const exerciseKey = `${exerciseIndex}-${session?.session_exercises[exerciseIndex]?.id}`
    const sets = completedSets[exerciseKey] || []
    return setIndex < sets.length
  }

  const handleRestComplete = () => {
    setIsResting(false)
    setRestTimeLeft(0)
    endRest()
  }

  const skipRest = () => {
    setIsResting(false)
    setRestTimeLeft(0)
    endRest()
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  if (!session || !currentExercise) {
    return (
      <div className="max-w-md mx-auto p-4 text-center">
        <p className="text-gray-500 dark:text-gray-400">Séance non trouvée</p>
      </div>
    )
  }

  if (sessionCompleted) {
    return (
      <div className="max-w-md mx-auto p-4 text-center animate-fade-in">
        <div className="py-8">
          <div className="w-20 h-20 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
            <Check className="h-10 w-10 text-green-600 dark:text-green-400" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-4">
            Séance terminée ! 🎉
          </h1>
          <p className="text-gray-600 dark:text-gray-400 mb-8">
            Félicitations, vous avez terminé votre séance "{session.name}"
          </p>
          <button
            onClick={() => {
              navigate('/')
            }}
            className="btn-primary"
          >
            Retour à l'accueil
          </button>
        </div>
      </div>
    )
  }

  const handleQuitSession = () => {
    if (window.confirm('Êtes-vous sûr de vouloir quitter la séance ? Votre progression sera perdue.')) {
      navigate('/')
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Fixed Header */}
      <div className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 px-4 py-3 sticky top-0 z-10">
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigate(-1)}
            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-colors"
          >
            <ArrowLeft size={24} />
          </button>
          <div className="text-center">
            <h1 className="text-lg font-semibold text-gray-900 dark:text-white">
              {session.name}
            </h1>
            <div className="flex items-center justify-center space-x-2 text-sm text-gray-500 dark:text-gray-400">
              <span>Exercice {currentExerciseIndex + 1}/{session.session_exercises.length}</span>
              <Clock size={14} />
            </div>
          </div>
          <button
            onClick={handleQuitSession}
            className="text-[#f03654] hover:text-[#d92844] text-sm font-bold px-3 py-2 hover:bg-[#f03654]/10 rounded-xl transition-colors"
          >
            Quitter
          </button>
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 max-w-md mx-auto p-4 animate-fade-in">

      {/* Progress Bar */}
      <div className="mb-6">
        <div className="flex justify-between text-xs text-gray-400 mb-2 font-semibold">
          <span>Progression</span>
          <span className="text-[#ffcf00] font-bold">{Math.round(((currentExerciseIndex * 100) + ((currentSetIndex / currentExercise.target_sets) * 100)) / session.session_exercises.length)}%</span>
        </div>
        <div className="w-full bg-[#e6e1d8] dark:bg-white/10 rounded-full h-2 overflow-hidden">
          <div
            className="bg-[#ffcf00] h-2 rounded-full transition-all duration-500"
            style={{
              width: `${((currentExerciseIndex * 100) + ((currentSetIndex / currentExercise.target_sets) * 100)) / session.session_exercises.length}%`
            }}
          />
        </div>
      </div>

      {/* Rest Timer */}
      {isResting ? (
        <RestTimer
          initialTime={restTimeLeft}
          onComplete={handleRestComplete}
          onSkip={skipRest}
        />
      ) : (
        /* Exercise and Set Tracker */
        <div className="space-y-6">
          <div className="text-center">
            <h2 className="text-2xl font-black text-[#25222d] dark:text-white mb-2">
              {currentExercise.exercise_name}
            </h2>
            {currentExercise.weight && (
              <p className="text-lg text-[#ffcf00] font-black">
                {currentExercise.weight} kg
              </p>
            )}
            {currentExercise.exercise_name.toLowerCase().includes('zone 2') && (
              <div className="mt-2 text-[11px] text-gray-600 dark:text-gray-300 leading-snug">
                Zone 2 = effort "facile" (tu peux parler), cardio stable.
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => window.open(youtubeSearchUrl(currentExercise.exercise_name), '_blank', 'noopener,noreferrer')}
            className="w-full card p-3 flex items-center justify-between hover:bg-white/[0.08] transition-colors"
            aria-label="Ouvrir la démonstration YouTube"
          >
            <div className="flex items-center space-x-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#f03654]/15 border border-[#f03654]/30 text-[#f03654] flex items-center justify-center shrink-0">
                <Play size={18} className="fill-current ml-0.5" />
              </div>
              <div className="text-left min-w-0">
                <div className="text-sm font-bold text-[#25222d] dark:text-white truncate">Démonstration</div>
                <div className="text-[11px] text-gray-400 truncate">YouTube • nouvel onglet</div>
              </div>
            </div>
            <ExternalLink size={16} className="text-gray-400 shrink-0" />
          </button>

          <SetTracker
            setNumber={currentSetNumber}
            targetReps={currentExercise.target_reps}
            weight={currentExercise.weight}
            onSetComplete={handleSetComplete}
            isCompleted={isSetCompletedCheck(currentExerciseIndex, currentSetIndex)}
          />

          {/* Sets Overview */}
          <div className="card">
            <h3 className="font-bold text-[#25222d] dark:text-white mb-3">
              Séries ({currentSetNumber}/{currentExercise.target_sets})
            </h3>
            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: currentExercise.target_sets }, (_, i) => {
                const isCompleted = isSetCompletedCheck(currentExerciseIndex, i)
                const isCurrent = i === currentSetIndex
                const exerciseKey = `${currentExerciseIndex}-${currentExercise.id}`
                const reps = completedSets[exerciseKey]?.[i]

                return (
                  <div
                    key={i}
                    className={`h-12 rounded-xl flex items-center justify-center text-sm font-bold transition-all ${
                      isCompleted
                        ? 'bg-[#ffcf00]/20 text-[#ffcf00] border border-[#ffcf00]/30'
                        : isCurrent
                        ? 'bg-[#ffcf00] text-[#141319] shadow-md ring-2 ring-[#ffcf00]'
                        : 'bg-[#f5f2ec] text-gray-500 border border-[#e6e1d8] dark:bg-white/[0.04] dark:text-gray-400 dark:border-white/[0.08]'
                    }`}
                  >
                    {isCompleted ? reps : i + 1}
                  </div>
                )
              })}
            </div>
          </div>

          <div className="text-center text-sm text-gray-500 dark:text-gray-400">
            Repos prévu: {Math.floor(currentExercise.rest_seconds / 60)}m {currentExercise.rest_seconds % 60}s
          </div>
        </div>
      )}

      </div>
    </div>
  )
}
