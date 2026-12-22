import { useEffect, useRef, useState } from 'react'
import { areRestNotificationsEnabled } from '../lib/notificationPreferences'

interface RestTimerProps {
  initialTime: number
  onComplete: () => void
  onSkip: () => void
}

export default function RestTimer({ initialTime, onComplete, onSkip }: RestTimerProps) {
  // A malformed value from an old session must not leave the timer in an
  // impossible state (for example, displaying NaN or never completing).
  const totalTime = Number.isFinite(initialTime) ? Math.max(0, Math.floor(initialTime)) : 0
  const [timeLeft, setTimeLeft] = useState(totalTime)
  const hasCompleted = useRef(false)
  const onCompleteRef = useRef(onComplete)

  onCompleteRef.current = onComplete

  const notifyRestComplete = () => {
    // Safari on iOS can expose the Notifications API while rejecting the
    // constructor in this context. Browser feedback must never prevent the
    // workout view from moving on to the next set.
    try {
      if (areRestNotificationsEnabled() && 'Notification' in window && window.Notification.permission === 'granted') {
        new window.Notification('Repos terminé !', {
          body: 'Prêt pour la série suivante'
        })
      }
    } catch (error) {
      console.warn('Notification de fin de repos indisponible:', error)
    }

    try {
      if (typeof navigator.vibrate === 'function') {
        navigator.vibrate(500)
      }
    } catch (error) {
      console.warn('Vibration de fin de repos indisponible:', error)
    }
  }

  // One timeout at a time prevents overlapping countdowns after a render.
  useEffect(() => {
    if (timeLeft > 0) {
      const timer = setTimeout(() => {
        setTimeLeft(previousTime => Math.max(0, previousTime - 1))
      }, 1000)
      return () => clearTimeout(timer)
    }

    if (timeLeft === 0 && !hasCompleted.current) {
      hasCompleted.current = true
      notifyRestComplete()
      onCompleteRef.current()
    }
  }, [timeLeft])

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const progress = totalTime === 0
    ? 1
    : Math.min(1, Math.max(0, (totalTime - timeLeft) / totalTime))

  return (
    <div className="text-center space-y-6 p-6">
      <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
        Temps de repos
      </h2>

      {/* Timer Display */}
      <div className="relative w-48 h-48 mx-auto">
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <div className="text-5xl font-black text-[#ffcf00] tracking-tight">
              {formatTime(timeLeft)}
            </div>
            <div className="text-sm text-gray-400 mt-2 font-medium">
              {timeLeft === 0 ? 'Terminé !' : 'Repos en cours'}
            </div>
          </div>
        </div>
        
        {/* Circle background */}
        <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
          <circle
            cx="50"
            cy="50"
            r="45"
            stroke="currentColor"
            strokeWidth="4"
            fill="none"
            className="text-white/10"
          />
          <circle
            cx="50"
            cy="50"
            r="45"
            stroke="currentColor"
            strokeWidth="4"
            fill="none"
            strokeDasharray={`${2 * Math.PI * 45}`}
            strokeDashoffset={`${2 * Math.PI * 45 * (1 - progress)}`}
            className="text-[#ffcf00] transition-all duration-1000"
          />
        </svg>
      </div>

      {/* Controls */}
      <div className="space-y-4">
        {/* Adjust buttons */}
        <div className="flex justify-center space-x-4">
          <button
            onClick={() => setTimeLeft(prev => Math.max(0, prev - 15))}
            className="bg-[#f03654]/15 hover:bg-[#f03654]/25 text-[#f03654] border border-[#f03654]/30 px-5 py-2.5 rounded-xl transition-colors font-bold"
          >
            -15s
          </button>
          <button
            onClick={() => setTimeLeft(prev => prev + 15)}
            className="bg-[#ffcf00]/15 hover:bg-[#ffcf00]/25 text-[#ffcf00] border border-[#ffcf00]/30 px-5 py-2.5 rounded-xl transition-colors font-bold"
          >
            +15s
          </button>
        </div>

        {/* Skip button */}
        <button
          onClick={onSkip}
          className="w-full bg-[#ffcf00] hover:bg-[#ffd924] text-[#141319] font-black py-3.5 px-6 rounded-xl transition-colors shadow-lg"
        >
          Passer le repos
        </button>
      </div>

      <div className="text-xs text-gray-500 dark:text-gray-400">
        Le chrono continue automatiquement
      </div>
    </div>
  )
}
