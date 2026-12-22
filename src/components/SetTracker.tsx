import { useState } from 'react'
import { Check, Minus, Plus } from 'lucide-react'

interface SetTrackerProps {
  setNumber: number
  targetReps: number
  weight?: number | null
  onSetComplete: (completedReps: number) => void
  isCompleted: boolean
}

export default function SetTracker({ 
  setNumber, 
  targetReps, 
  weight, 
  onSetComplete, 
  isCompleted 
}: SetTrackerProps) {
  const [completedReps, setCompletedReps] = useState(targetReps)

  const adjustReps = (delta: number) => {
    const newReps = Math.max(0, completedReps + delta)
    setCompletedReps(newReps)
  }

  const handleComplete = () => {
    onSetComplete(completedReps)
  }

  if (isCompleted) {
    return (
      <div className="bg-green-50 dark:bg-green-900/20 border-2 border-green-200 dark:border-green-800 rounded-xl p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-green-800 dark:text-green-200">
              Série {setNumber} ✓
            </h3>
            <p className="text-green-600 dark:text-green-400">
              {completedReps} répétitions {weight && `• ${weight} kg`}
            </p>
          </div>
          <Check className="text-green-500" size={32} />
        </div>
      </div>
    )
  }

  return (
    <div className="bg-white dark:bg-[#363544]/90 border border-[#e6e1d8] dark:border-white/10 rounded-2xl p-6 shadow-xl backdrop-blur-xl">
      <div className="text-center mb-6">
        <h3 className="text-2xl font-black text-[#25222d] dark:text-white mb-2">
          Série {setNumber}
        </h3>
        {weight && (
          <p className="text-lg text-gray-600 dark:text-gray-300 mb-4">
            {weight} kg
          </p>
        )}
      </div>

      {/* Rep Counter */}
      <div className="text-center mb-8">
        <div className="text-6xl font-black text-[#ffcf00] mb-2 tracking-tight">
          {completedReps}
        </div>
        <div className="text-sm font-semibold uppercase tracking-wider text-gray-400">
          répétitions
        </div>
        <div className="text-xs text-gray-400 mt-1">
          Objectif: {targetReps}
        </div>
      </div>

      {/* Rep Adjustment */}
      <div className="flex items-center justify-center space-x-6 mb-8">
        <button
          onClick={() => adjustReps(-1)}
          disabled={completedReps === 0}
          className="w-14 h-14 bg-[#f03654] hover:bg-[#d92844] disabled:bg-gray-700 text-white rounded-2xl flex items-center justify-center transition-colors disabled:opacity-50 shadow-md font-bold"
        >
          <Minus size={24} />
        </button>

        <button
          onClick={() => adjustReps(1)}
          className="w-14 h-14 bg-[#ffcf00] hover:bg-[#ffd924] text-[#141319] font-black rounded-2xl flex items-center justify-center transition-colors shadow-md"
        >
          <Plus size={24} className="stroke-[2.5]" />
        </button>
      </div>

      {/* Complete Set Button */}
      <button
        onClick={handleComplete}
        className="w-full bg-[#ffcf00] hover:bg-[#ffd924] text-[#141319] font-black py-4 px-6 rounded-2xl transition-colors flex items-center justify-center space-x-2 shadow-lg"
      >
        <Check size={22} className="stroke-[3]" />
        <span>Valider la série</span>
      </button>

      {completedReps !== targetReps && (
        <div className="mt-4 text-center">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {completedReps > targetReps 
              ? `+${completedReps - targetReps} répétitions bonus !` 
              : `${targetReps - completedReps} répétitions de moins`
            }
          </p>
        </div>
      )}
    </div>
  )
}
