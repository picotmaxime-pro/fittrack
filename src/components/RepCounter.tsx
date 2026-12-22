import { Minus, Plus } from 'lucide-react'

interface RepCounterProps {
  targetReps: number
  currentReps: number
  onRepsChange: (reps: number) => void
}

export default function RepCounter({ targetReps, currentReps, onRepsChange }: RepCounterProps) {
  const increment = () => {
    onRepsChange(currentReps + 1)
  }

  const decrement = () => {
    if (currentReps > 0) {
      onRepsChange(currentReps - 1)
    }
  }

  const progress = Math.min((currentReps / targetReps) * 100, 100)
  const isComplete = currentReps >= targetReps

  return (
    <div className="text-center space-y-6">
      <div className="mb-8">
        <div className="text-6xl font-bold text-gray-900 dark:text-white mb-2">
          {currentReps}
        </div>
        <div className="text-lg text-gray-600 dark:text-gray-400">
          / {targetReps} répétitions
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full bg-white/10 rounded-full h-3 mb-6 overflow-hidden">
        <div
          className={`h-3 rounded-full transition-all duration-300 ${
            isComplete 
              ? 'bg-[#ffcf00]' 
              : 'bg-[#ffcf00]'
          }`}
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Counter Controls */}
      <div className="flex items-center justify-center space-x-8">
        <button
          onClick={decrement}
          disabled={currentReps === 0}
          className="w-16 h-16 bg-[#f03654] hover:bg-[#d92844] disabled:bg-gray-700 text-white rounded-2xl flex items-center justify-center transition-colors disabled:opacity-50 shadow-md font-bold"
        >
          <Minus size={24} />
        </button>

        <div className="flex flex-col items-center space-y-2">
          <div className={`text-2xl font-black ${
            isComplete 
              ? 'text-[#ffcf00]' 
              : currentReps > targetReps 
                ? 'text-[#ffcf00]' 
                : 'text-gray-900 dark:text-white'
          }`}>
            {isComplete ? '✓ Terminé' : 
             currentReps > targetReps ? `+${currentReps - targetReps}` : 
             `${targetReps - currentReps} restantes`}
          </div>
        </div>

        <button
          onClick={increment}
          className="w-16 h-16 bg-[#ffcf00] hover:bg-[#ffd924] text-[#141319] font-black rounded-2xl flex items-center justify-center transition-colors shadow-md"
        >
          <Plus size={24} className="stroke-[2.5]" />
        </button>
      </div>

      {/* Quick Add Buttons */}
      <div className="flex justify-center space-x-2">
        {[1, 5, 10].map(num => (
          <button
            key={num}
            onClick={() => onRepsChange(currentReps + num)}
            className="btn-secondary text-sm px-3.5 py-1.5 font-bold"
          >
            +{num}
          </button>
        ))}
      </div>

      {currentReps > targetReps && (
        <div className="text-sm font-bold text-[#ffcf00]">
          Excellent ! Vous avez dépassé votre objectif
        </div>
      )}
    </div>
  )
}
