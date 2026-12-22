import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ExternalLink, Palette, Play, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase, createSessionWithExercises } from '../lib/supabase'

interface Exercise {
  id: string
  name: string
  sets: number
  reps: number
  weight: number | null
  restSeconds: number
}

type PrefillExercise = {
  id: string
  name: string
  sets: number
  reps: number
  weight: number | null
  restSeconds: number
}

type PrefillState = {
  sessionName: string
  exercises: PrefillExercise[]
}

const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const CATEGORIES = ['Full Body', 'Cardio', 'Jambes', 'Bras', 'Dos', 'Pectoraux', 'Épaules', 'Abdominaux', 'Mobilité / récupération']
const COLORS = ['#ffcf00', '#f03654', '#7c5cff', '#168f7a', '#2879d7']

export default function NewSession() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [sessionName, setSessionName] = useState('')
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [plannedDay, setPlannedDay] = useState('')
  const [categories, setCategories] = useState<string[]>([])
  const [accentColor, setAccentColor] = useState(COLORS[0])
  const [customCategory, setCustomCategory] = useState('')
  const [loading, setLoading] = useState(false)
  const colorInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const state = location.state as { prefill?: PrefillState } | null
    const prefill = state?.prefill
    if (prefill) {
      setSessionName(prefill.sessionName || '')
      setExercises(prefill.exercises || [])
      navigate(location.pathname, { replace: true })
    }
  }, [location.pathname, location.state, navigate])

  const addExercise = () => {
    const newExercise: Exercise = {
      id: crypto.randomUUID(),
      name: '',
      sets: 3,
      reps: 10,
      weight: null,
      restSeconds: 90
    }
    setExercises([...exercises, newExercise])
  }

  const updateExercise = (id: string, field: keyof Exercise, value: any) => {
    setExercises(exercises.map(ex => 
      ex.id === id ? { ...ex, [field]: value } : ex
    ))
  }

  const youtubeSearchUrl = (query: string) => {
    const q = encodeURIComponent(`${query} exercice`)
    return `https://www.youtube.com/results?search_query=${q}`
  }

  const removeExercise = (id: string) => {
    setExercises(exercises.filter(ex => ex.id !== id))
  }

  const addCustomCategory = () => {
    const category = customCategory.trim().replace(/\s+/g, ' ')
    if (!category) return

    setCategories(current => current.some(item => item.localeCompare(category, 'fr', { sensitivity: 'accent' }) === 0)
      ? current
      : [...current, category])
    setCustomCategory('')
  }

  const saveSession = async () => {
    if (!user || !sessionName.trim() || exercises.length === 0) return

    setLoading(true)
    try {
      // Ensure user profile exists first
      const { error: profileError } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', user.id)
        .single()

      if (profileError && profileError.code === 'PGRST116') {
        // Profile doesn't exist, create it
        const { error: createProfileError } = await supabase
          .from('profiles')
          .insert({
            id: user.id,
            email: user.email || ''
          })

        if (createProfileError) {
          console.error('Error creating profile:', createProfileError)
          throw createProfileError
        }
      }

      // Création atomique : aucune séance orpheline si un exercice est invalide.
      const { data: session, error: sessionError } = await createSessionWithExercises({
        name: sessionName.trim(),
        date: new Date().toISOString(),
        planned_day: plannedDay || null,
        categories,
        accent_color: accentColor,
        exercises: exercises.map((exercise, index) => ({
          exercise_name: exercise.name.trim(),
          target_sets: exercise.sets,
          target_reps: exercise.reps,
          weight: exercise.weight,
          rest_seconds: exercise.restSeconds,
          order_index: index,
        })),
      })

      if (sessionError) {
        console.error('Session error:', sessionError)
        throw sessionError
      }

      navigate(`/session/${session.id}`)
    } catch (error: any) {
      console.error('Error saving session:', error)
      alert(`Erreur lors de la sauvegarde: ${error.message || 'Erreur inconnue'}`)
    } finally {
      setLoading(false)
    }
  }

  const canSave = sessionName.trim() && exercises.length > 0 && 
                  exercises.every(ex => ex.name.trim())

  return (
    <div className="max-w-md mx-auto p-4">
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={() => navigate(-1)}
          className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
        >
          <ArrowLeft size={24} />
        </button>
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
          Nouvelle séance
        </h1>
        <button
          onClick={saveSession}
          disabled={!canSave || loading}
          className="btn-primary text-sm disabled:opacity-50"
        >
          {loading ? 'Sauvegarde...' : 'Sauvegarder'}
        </button>
      </div>

      <div className="space-y-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Nom de la séance
          </label>
          <input
            type="text"
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            placeholder="Ex: Pecs / Triceps"
            className="input-field"
          />
        </div>

        <section className="card space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#25222d] dark:text-white">Organisation</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Ces étiquettes décrivent la séance modèle, pas sa date de réalisation.</p>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-2">Jour prévu</label>
            <select value={plannedDay} onChange={event => setPlannedDay(event.target.value)} className="input-field text-sm">
              <option value="">Non programmé</option>
              {DAYS.map(day => <option key={day} value={day}>{day}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-2">Catégories</label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map(category => {
                const selected = categories.includes(category)
                return <button key={category} type="button" onClick={() => setCategories(current => selected ? current.filter(item => item !== category) : [...current, category])} className={`rounded-full px-3 py-1.5 text-xs font-bold border transition-colors ${selected ? 'bg-[#ffcf00]/20 border-[#ffcf00] text-[#8a7000] dark:text-[#ffcf00]' : 'bg-[#f5f2ec] border-[#e6e1d8] text-[#56515f] dark:bg-white/[0.05] dark:border-white/10 dark:text-gray-300'}`}>{category}</button>
              })}
            </div>
            <div className="flex gap-2 mt-3">
              <input value={customCategory} onChange={event => setCustomCategory(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addCustomCategory() } }} placeholder="Ajouter une catégorie" className="input-field py-2 text-sm" />
              <button type="button" onClick={addCustomCategory} className="btn-secondary py-2 px-3 text-sm shrink-0">Ajouter</button>
            </div>
            {categories.some(category => !CATEGORIES.includes(category)) && <div className="flex flex-wrap gap-2 mt-3">{categories.filter(category => !CATEGORIES.includes(category)).map(category => <button key={category} type="button" onClick={() => setCategories(current => current.filter(item => item !== category))} className="rounded-full bg-[#f03654]/10 border border-[#f03654]/25 px-3 py-1 text-xs font-bold text-[#d92844]">{category} ×</button>)}</div>}
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-2">Couleur de la séance</label>
            <div className="flex items-center gap-2">
              {COLORS.map(color => <button key={color} type="button" onClick={() => setAccentColor(color)} aria-label={`Choisir la couleur ${color}`} className={`w-8 h-8 rounded-full border-2 ${accentColor === color ? 'border-[#25222d] dark:border-white scale-110' : 'border-transparent'}`} style={{ backgroundColor: color }} />)}
              <button type="button" onClick={() => colorInputRef.current?.click()} aria-label="Choisir une couleur personnalisée" className={`w-8 h-8 rounded-full border-2 flex items-center justify-center bg-gradient-to-br from-[#f03654] via-[#ffcf00] to-[#2879d7] ${!COLORS.includes(accentColor) ? 'border-[#25222d] dark:border-white scale-110' : 'border-transparent'}`}><Palette size={16} className="text-white drop-shadow" /></button>
              <input ref={colorInputRef} type="color" value={accentColor} onChange={event => setAccentColor(event.target.value)} className="sr-only" tabIndex={-1} />
            </div>
          </div>
        </section>

        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-medium text-gray-900 dark:text-white">
              Exercices
            </h2>
            <button
              onClick={addExercise}
              className="btn-primary text-sm"
            >
              <Plus size={16} className="mr-1" />
              Ajouter
            </button>
          </div>

          {exercises.length === 0 ? (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400">
              Aucun exercice ajouté
            </div>
          ) : (
            <div className="space-y-4">
              {exercises.map((exercise, index) => (
                <div
                  key={exercise.id}
                  className="bg-white dark:bg-[#363544] rounded-2xl p-4 border border-gray-200 dark:border-white/10 shadow-sm"
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm font-bold text-gray-500 dark:text-gray-300">
                      Exercice {index + 1}
                    </span>
                    <button
                      onClick={() => removeExercise(exercise.id)}
                      className="p-1.5 text-[#f03654] hover:bg-[#f03654]/15 rounded-lg transition-colors"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => window.open(youtubeSearchUrl(exercise.name || ''), '_blank', 'noopener,noreferrer')}
                    disabled={!exercise.name.trim()}
                    className="w-full mb-3 flex items-center justify-between rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/60 dark:bg-black/20 px-3 py-2 hover:bg-gray-100 dark:hover:bg-black/30 transition-colors disabled:opacity-50"
                    aria-label="Ouvrir la démonstration YouTube"
                  >
                    <div className="flex items-center space-x-2 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#f03654]/15 border border-[#f03654]/30 text-[#f03654] flex items-center justify-center shrink-0">
                        <Play size={16} className="fill-current ml-0.5" />
                      </div>
                      <div className="min-w-0 text-left">
                        <div className="text-xs font-bold text-gray-800 dark:text-gray-200 truncate">Démonstration</div>
                        <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">YouTube</div>
                      </div>
                    </div>
                    <ExternalLink size={14} className="text-gray-400 shrink-0" />
                  </button>

                  <div className="space-y-3">
                    <input
                      type="text"
                      value={exercise.name}
                      onChange={(e) => updateExercise(exercise.id, 'name', e.target.value)}
                      placeholder="Nom de l'exercice"
                      className="input-field"
                    />

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">
                          Séries
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={exercise.sets}
                          onChange={(e) => updateExercise(exercise.id, 'sets', parseInt(e.target.value))}
                          className="input-field text-center"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">
                          Répétitions
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={exercise.reps}
                          onChange={(e) => updateExercise(exercise.id, 'reps', parseInt(e.target.value))}
                          className="input-field text-center"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">
                          Poids (kg)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={exercise.weight || ''}
                          onChange={(e) => updateExercise(exercise.id, 'weight', e.target.value ? parseFloat(e.target.value) : null)}
                          placeholder="0"
                          className="input-field text-center"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">
                        Temps de repos (secondes)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="15"
                        value={exercise.restSeconds}
                        onChange={(e) => updateExercise(exercise.id, 'restSeconds', parseInt(e.target.value))}
                        className="input-field"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
