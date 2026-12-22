import { useState, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { userStorageKey } from '../lib/userStorage'

interface WorkoutState {
  sessionId: string
  currentExerciseIndex: number
  currentSet: number
  completedSets: Record<string, number[]> // exerciseId -> [rep counts]
  isResting: boolean
  restTimeLeft: number
  startTime: number
}

const STORAGE_KEY = 'fittrack_workout_state'

export function useWorkoutState(sessionId: string) {
  const { user } = useAuth()
  const [workoutState, setWorkoutState] = useState<WorkoutState | null>(null)
  const storageKey = user ? userStorageKey(STORAGE_KEY, user.id) : null

  // Load state from localStorage on mount
  useEffect(() => {
    if (!storageKey) {
      setWorkoutState(null)
      return
    }
    const savedState = localStorage.getItem(storageKey)
    if (savedState) {
      try {
        const parsed: WorkoutState = JSON.parse(savedState)
        if (parsed.sessionId === sessionId) {
          setWorkoutState(parsed)
        }
      } catch (error) {
        console.error('Error loading workout state:', error)
      }
    }
  }, [sessionId, storageKey])

  // Save state to localStorage whenever it changes
  useEffect(() => {
    if (workoutState && storageKey) {
      localStorage.setItem(storageKey, JSON.stringify(workoutState))
    }
  }, [workoutState, storageKey])

  const initializeWorkout = () => {
    const newState: WorkoutState = {
      sessionId,
      currentExerciseIndex: 0,
      currentSet: 1,
      completedSets: {},
      isResting: false,
      restTimeLeft: 0,
      startTime: Date.now()
    }
    setWorkoutState(newState)
  }

  const completeSet = (exerciseId: string, reps: number) => {
    if (!workoutState) return

    const updatedState = {
      ...workoutState,
      completedSets: {
        ...workoutState.completedSets,
        [exerciseId]: [
          ...(workoutState.completedSets[exerciseId] || []),
          reps
        ]
      }
    }
    setWorkoutState(updatedState)
  }

  const moveToNextSet = (exerciseIndex: number, setNumber: number) => {
    if (!workoutState) return

    setWorkoutState({
      ...workoutState,
      currentExerciseIndex: exerciseIndex,
      currentSet: setNumber
    })
  }

  const startRest = (seconds: number) => {
    if (!workoutState) return

    setWorkoutState({
      ...workoutState,
      isResting: true,
      restTimeLeft: seconds
    })
  }

  const updateRestTime = (timeLeft: number) => {
    if (!workoutState) return

    setWorkoutState({
      ...workoutState,
      restTimeLeft: timeLeft
    })
  }

  const endRest = () => {
    if (!workoutState) return

    setWorkoutState({
      ...workoutState,
      isResting: false,
      restTimeLeft: 0
    })
  }

  const clearWorkoutState = () => {
    if (storageKey) localStorage.removeItem(storageKey)
    setWorkoutState(null)
  }

  const getCompletedSetsForExercise = (exerciseId: string): number[] => {
    return workoutState?.completedSets[exerciseId] || []
  }

  const isSetCompleted = (exerciseId: string, setIndex: number): boolean => {
    const completedSets = getCompletedSetsForExercise(exerciseId)
    return setIndex < completedSets.length
  }

  const getWorkoutDuration = (): number => {
    if (!workoutState) return 0
    return Math.floor((Date.now() - workoutState.startTime) / 1000)
  }

  return {
    workoutState,
    initializeWorkout,
    completeSet,
    moveToNextSet,
    startRest,
    updateRestTime,
    endRest,
    clearWorkoutState,
    getCompletedSetsForExercise,
    isSetCompleted,
    getWorkoutDuration
  }
}
