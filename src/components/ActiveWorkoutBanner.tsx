import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Play, X, Clock, Flame } from 'lucide-react'
import { useWorkout } from '../contexts/WorkoutContext'

export default function ActiveWorkoutBanner() {
  const { workoutState, endWorkout, isWorkoutActive, getRemainingRestTime } = useWorkout()
  const [restTime, setRestTime] = useState(0)

  // Update rest time and elapsed time every second
  useEffect(() => {
    if (!isWorkoutActive || !workoutState?.isResting) return
    const interval = setInterval(() => {
      setRestTime(getRemainingRestTime())
    }, 1000)

    return () => clearInterval(interval)
  }, [getRemainingRestTime, isWorkoutActive])

  if (!isWorkoutActive || !workoutState) {
    return null
  }

  const handleEndWorkout = () => {
    if (window.confirm('Abandonner la séance en cours ? Elle ne pourra plus être reprise, mais ne sera pas comptée dans votre historique.')) {
      void endWorkout('abandoned')
    }
  }

  return (
    <div className="relative mb-6 rounded-2xl liquid-glass border border-white/10 p-4 flex items-center justify-between gap-3 border-l-4 border-l-[#f03654] transition-all">
      <div className="flex items-center space-x-3.5 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-[#f03654] flex items-center justify-center shrink-0 text-white shadow-md font-bold">
          <Flame size={20} />
        </div>

        <div className="min-w-0">
          <div className="flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-[#f03654] animate-pulse" />
            <span className="text-[11px] font-black uppercase tracking-wider text-[#f03654]">
              Séance en cours
            </span>
          </div>
          <h4 className="font-bold text-white text-sm sm:text-base truncate">
            {workoutState.sessionName}
          </h4>
          {workoutState.isResting && restTime > 0 && (
            <div className="flex items-center space-x-2 text-xs text-gray-400 mt-0.5">
              <span className="inline-flex items-center space-x-1 text-[#ffcf00] font-semibold bg-[#ffcf00]/15 px-2 py-0.5 rounded-full border border-[#ffcf00]/25">
                <Clock size={12} />
                <span>Repos: {Math.floor(restTime / 60)}:{(restTime % 60).toString().padStart(2, '0')}</span>
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center space-x-2 shrink-0">
        <Link
          to={`/run/${workoutState.sessionId}`}
          className="btn-primary py-2 px-3.5 text-xs sm:text-sm font-bold flex items-center space-x-1.5 rounded-xl"
        >
          <Play size={14} className="fill-current" />
          <span>Reprendre</span>
        </Link>
        <button
          onClick={handleEndWorkout}
          title="Terminer la séance"
          className="p-2 text-gray-400 hover:text-[#25222d] hover:bg-[#f5f2ec] dark:hover:text-white dark:hover:bg-white/10 rounded-xl transition-colors"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  )
}
