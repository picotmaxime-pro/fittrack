import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react'
import { useAuth } from './AuthContext'
import { supabase } from '../lib/supabase'
import { userStorageKey } from '../lib/userStorage'

interface WorkoutState {
  instanceId: string
  sessionId: string
  isActive: boolean
  sessionName: string
  currentExerciseIndex: number
  currentSetIndex: number
  completedSets: Record<string, number[]>
  startTime: number
  isResting: boolean
  restEndTime: number | null
}

type WorkoutEndStatus = 'completed' | 'abandoned'

interface WorkoutContextType {
  workoutState: WorkoutState | null
  startWorkout: (sessionId: string, sessionName: string, snapshot?: unknown) => Promise<WorkoutState | null>
  endWorkout: (status?: WorkoutEndStatus) => Promise<boolean>
  updateProgress: (exerciseIndex: number, setIndex: number, completedSets: Record<string, number[]>, restDuration?: number) => void
  startRest: (durationSeconds: number) => void
  endRest: () => void
  getRemainingRestTime: () => number
  isWorkoutActive: boolean
}

const WorkoutContext = createContext<WorkoutContextType | undefined>(undefined)
const STORAGE_KEY = 'fittrack_active_workout'

function toWorkoutState(instance: any): WorkoutState {
  return {
    instanceId: instance.id,
    sessionId: instance.session_id,
    isActive: instance.status === 'active' || instance.status === 'paused',
    sessionName: instance.session_name,
    currentExerciseIndex: instance.current_exercise_index || 0,
    currentSetIndex: instance.current_set_index || 0,
    completedSets: instance.completed_sets || {},
    startTime: new Date(instance.started_at).getTime(),
    isResting: Boolean(instance.is_resting),
    restEndTime: instance.rest_end_at ? new Date(instance.rest_end_at).getTime() : null,
  }
}

export function WorkoutProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [workoutState, setWorkoutState] = useState<WorkoutState | null>(null)
  const storageKey = user ? userStorageKey(STORAGE_KEY, user.id) : null

  const syncState = useCallback(async (state: WorkoutState, status?: WorkoutEndStatus) => {
    const { error } = await supabase
      .from('workout_instances')
      .update({
        current_exercise_index: state.currentExerciseIndex,
        current_set_index: state.currentSetIndex,
        completed_sets: state.completedSets,
        is_resting: state.isResting,
        rest_end_at: state.restEndTime ? new Date(state.restEndTime).toISOString() : null,
        ...(status ? { status } : {}),
      })
      .eq('id', state.instanceId)

    if (error) {
      console.warn('Unable to synchronize active workout:', error)
      return false
    }
    return true
  }, [])

  useEffect(() => {
    let cancelled = false

    const restoreWorkout = async () => {
      if (!user) {
        setWorkoutState(null)
        return
      }

      const { data, error } = await supabase
        .from('workout_instances')
        .select('*')
        .eq('active', true)

      if (!error) {
        if (!cancelled) setWorkoutState(data ? toWorkoutState(data) : null)
        return
      }

      // Le cache local complète le mode hors ligne ; le serveur reste la source
      // de vérité pour retrouver une séance sur un autre appareil.
      try {
        const raw = storageKey ? localStorage.getItem(storageKey) : null
        const cached = raw ? JSON.parse(raw) as WorkoutState & { userId?: string } : null
        if (!cancelled && cached?.userId === user.id) setWorkoutState(cached)
      } catch (cacheError) {
        console.warn('Unable to restore local workout cache:', cacheError)
      }
    }

    void restoreWorkout()
    return () => { cancelled = true }
  }, [user])

  useEffect(() => {
    if (workoutState && user && storageKey) {
      localStorage.setItem(storageKey, JSON.stringify({ ...workoutState, userId: user.id }))
    } else if (storageKey) {
      localStorage.removeItem(storageKey)
    }
  }, [workoutState, user])

  const startWorkout = useCallback(async (sessionId: string, sessionName: string, snapshot: unknown = {}) => {
    if (!user) return null
    if (workoutState?.sessionId === sessionId) return workoutState

    const { data, error } = await supabase
      .from('workout_instances')
      .insert({ session_id: sessionId, session_name: sessionName, session_snapshot: snapshot })
      .select()
      .single()

    if (error || !data) {
      console.warn('Unable to create active workout:', error)
      return null
    }

    const nextState = toWorkoutState(data)
    setWorkoutState(nextState)
    return nextState
  }, [user, workoutState])

  const endWorkout = useCallback(async (status: WorkoutEndStatus = 'abandoned') => {
    if (!workoutState) return false
    if (await syncState(workoutState, status)) {
      setWorkoutState(null)
      return true
    }
    return false
  }, [syncState, workoutState])

  const updateProgress = useCallback((exerciseIndex: number, setIndex: number, completedSets: Record<string, number[]>, restDuration?: number) => {
    if (!workoutState) return
    const nextState = {
      ...workoutState,
      currentExerciseIndex: exerciseIndex,
      currentSetIndex: setIndex,
      completedSets,
      ...(restDuration !== undefined ? { isResting: true, restEndTime: Date.now() + restDuration * 1000 } : {}),
    }
    setWorkoutState(nextState)
    void syncState(nextState)
  }, [syncState, workoutState])

  const startRest = useCallback((durationSeconds: number) => {
    if (!workoutState) return
    const nextState = { ...workoutState, isResting: true, restEndTime: Date.now() + durationSeconds * 1000 }
    setWorkoutState(nextState)
    void syncState(nextState)
  }, [syncState, workoutState])

  const endRest = useCallback(() => {
    if (!workoutState) return
    const nextState = { ...workoutState, isResting: false, restEndTime: null }
    setWorkoutState(nextState)
    void syncState(nextState)
  }, [syncState, workoutState])

  const getRemainingRestTime = useCallback(() => {
    if (!workoutState?.isResting || !workoutState.restEndTime) return 0
    return Math.max(0, Math.ceil((workoutState.restEndTime - Date.now()) / 1000))
  }, [workoutState])

  return (
    <WorkoutContext.Provider value={{
      workoutState,
      startWorkout,
      endWorkout,
      updateProgress,
      startRest,
      endRest,
      getRemainingRestTime,
      isWorkoutActive: Boolean(workoutState?.isActive),
    }}>
      {children}
    </WorkoutContext.Provider>
  )
}

export function useWorkout() {
  const context = useContext(WorkoutContext)
  if (context === undefined) throw new Error('useWorkout must be used within a WorkoutProvider')
  return context
}
