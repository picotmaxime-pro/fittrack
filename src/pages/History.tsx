import { useEffect, useMemo, useState } from 'react'
import { Calendar, Clock, Dumbbell, Filter, Search } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'

interface WorkoutInstance {
  id: string
  session_id: string | null
  session_name: string
  started_at: string
  completed_at: string
  session_snapshot?: { session_exercises?: unknown[], categories?: string[] }
}

function startOfWeek(date: Date) {
  const result = new Date(date)
  const day = result.getDay() || 7
  result.setHours(0, 0, 0, 0)
  result.setDate(result.getDate() - day + 1)
  return result
}

export default function History() {
  const { user } = useAuth()
  const [workouts, setWorkouts] = useState<WorkoutInstance[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [sortBy, setSortBy] = useState<'date' | 'name'>('date')

  useEffect(() => {
    if (!user) return

    const loadHistory = async () => {
      const { data, error } = await supabase
        .from('workout_instances')
        .select('*')
        .eq('status', 'completed')
        .order('completed_at', { ascending: false })

      if (error) console.error('Error loading workout history:', error)
      else setWorkouts(data || [])
      setLoading(false)
    }

    void loadHistory()
  }, [user])

  const groupedWorkouts = useMemo(() => {
    const filtered = workouts
      .filter(workout => workout.session_name.toLowerCase().includes(searchTerm.toLowerCase()))
      .sort((a, b) => sortBy === 'name'
        ? a.session_name.localeCompare(b.session_name)
        : new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime())

    return filtered.reduce<Record<string, WorkoutInstance[]>>((groups, workout) => {
      const key = startOfWeek(new Date(workout.completed_at)).toISOString()
      groups[key] = [...(groups[key] || []), workout]
      return groups
    }, {})
  }, [searchTerm, sortBy, workouts])

  const formatDateTime = (value: string) => new Date(value).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  })

  const formatWeek = (key: string) => {
    const start = new Date(key)
    const end = new Date(start)
    end.setDate(start.getDate() + 6)
    return `Semaine du ${start.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} au ${end.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`
  }

  const duration = (workout: WorkoutInstance) => {
    const seconds = Math.max(0, Math.round((new Date(workout.completed_at).getTime() - new Date(workout.started_at).getTime()) / 1000))
    const minutes = Math.round(seconds / 60)
    return minutes > 0 ? `${minutes} min` : 'moins d’une minute'
  }

  const total = Object.values(groupedWorkouts).flat().length

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center"><div className="w-8 h-8 rounded-full border-2 border-[#ffcf00]/30 border-t-[#ffcf00] animate-spin" /></div>
  }

  return (
    <div className="max-w-md mx-auto p-4">
      <div className="mb-6">
        <p className="text-xs font-black uppercase tracking-wider text-[#c49f00] dark:text-[#ffcf00]">Suivi sportif</p>
        <h1 className="text-2xl font-black text-[#25222d] dark:text-white mt-1">Historique</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Vos entraînements réellement terminés.</p>

        <div className="space-y-3 mt-5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
            <input type="text" placeholder="Rechercher une séance..." value={searchTerm} onChange={event => setSearchTerm(event.target.value)} className="input-field pl-10" />
          </div>
          <div className="flex items-center space-x-2">
            <Filter size={16} className="text-gray-500" />
            <select value={sortBy} onChange={event => setSortBy(event.target.value as 'date' | 'name')} className="input-field text-sm">
              <option value="date">Trier par date de fin</option>
              <option value="name">Trier par nom</option>
            </select>
          </div>
        </div>
      </div>

      {total === 0 ? (
        <div className="text-center py-12 card">
          <Calendar className="mx-auto h-12 w-12 text-gray-400 mb-4" />
          <p className="font-bold text-[#25222d] dark:text-white">Aucune séance terminée</p>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Terminez un entraînement pour le retrouver ici.</p>
        </div>
      ) : (
        <div className="space-y-7">
          {Object.entries(groupedWorkouts).map(([week, instances]) => (
            <section key={week}>
              <div className="flex items-center justify-between mb-3 px-1">
                <h2 className="text-xs font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">{formatWeek(week)}</h2>
                <span className="text-xs font-bold text-[#c49f00] dark:text-[#ffcf00]">{instances.length} séance{instances.length > 1 ? 's' : ''}</span>
              </div>
              {(() => {
                const categories = instances.flatMap(instance => instance.session_snapshot?.categories || [])
                  .reduce<Record<string, number>>((counts, category) => ({ ...counts, [category]: (counts[category] || 0) + 1 }), {})
                const values = Object.entries(categories)
                return values.length > 0 ? <div className="flex flex-wrap gap-1.5 mb-3 px-1">{values.map(([category, count]) => <span key={category} className="text-[11px] font-bold text-gray-500 dark:text-gray-400">{category} · {count}</span>)}</div> : null
              })()}
              <div className="space-y-3">
                {instances.map(workout => {
                  const exerciseCount = workout.session_snapshot?.session_exercises?.length || 0
                  const categories = workout.session_snapshot?.categories || []
                  return (
                    <article key={workout.id} className="card p-4 border-l-4 border-l-[#ffcf00]">
                      <h3 className="font-bold text-[#25222d] dark:text-white">{workout.session_name}</h3>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs text-gray-500 dark:text-gray-400">
                        <span className="inline-flex items-center gap-1"><Calendar size={13} />{formatDateTime(workout.completed_at)}</span>
                        <span className="inline-flex items-center gap-1"><Clock size={13} />{duration(workout)}</span>
                        {exerciseCount > 0 && <span className="inline-flex items-center gap-1"><Dumbbell size={13} />{exerciseCount} exercice{exerciseCount > 1 ? 's' : ''}</span>}
                      </div>
                      {categories.length > 0 && <div className="flex flex-wrap gap-1.5 mt-3">{categories.map(category => <span key={category} className="rounded-full bg-[#ffcf00]/15 border border-[#ffcf00]/25 px-2 py-0.5 text-[11px] font-bold text-[#8a7000] dark:text-[#ffcf00]">{category}</span>)}</div>}
                    </article>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {total > 0 && <div className="mt-8 text-center text-sm text-gray-500 dark:text-gray-400">{total} entraînement{total > 1 ? 's' : ''} terminé{total > 1 ? 's' : ''}</div>}
    </div>
  )
}
