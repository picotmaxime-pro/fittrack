import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Activity, ArrowLeft, CalendarPlus, ChevronRight, Dumbbell, Filter, Flame, Heart, Layers, Play, Shield, Sparkles, Target, Trash2, Zap } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase, createSessionWithExercises } from '../lib/supabase'
import { userStorageKey } from '../lib/userStorage'
import { MONTHLY_PLANS, SESSION_TEMPLATES, type MonthlyPlanTemplate, type ProgramCategory, type ProgramSessionTemplate } from '../lib/programTemplates'

type FrequencyPerWeek = 2 | 3 | 4 | 5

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

const GENERATED_IDS_STORAGE_KEY = 'fittrack_generated_session_ids'
const MONTHLY_LIGHT_STORAGE_KEY = 'fittrack_monthly_light_state_v1'

type MonthlyLightState = {
  userId: string
  planId: string
  weeks: number
  frequencyPerWeek: FrequencyPerWeek
  schedule: Array<{ name: string; category: ProgramCategory; level: ProgramSessionTemplate['level']; estimatedMinutes: number }>
  currentIndex: number
  currentSessionId: string
  createdAt: string
}

const FALLBACK_COVER = 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=1200&q=60'

function categoryToIcon(category: ProgramCategory) {
  switch (category) {
    case 'Push (Pectoraux, Épaules, Triceps)':
      return Dumbbell
    case 'Pull (Dos, Arrière d\'épaules, Biceps)':
      return Layers
    case 'Legs (Cuisses, Fessiers, Mollets)':
      return Activity
    case 'Upper Body (Haut du corps complet)':
      return Dumbbell
    case 'Lower Body (Bas du corps & Fessiers)':
      return Target
    case 'Full Body Salle (Tous les muscles)':
      return Sparkles
    case 'Force & Puissance (Big 3)':
      return Zap
    case 'Poids de Corps Débutant (Maison)':
      return Heart
    case 'Calisthenics & Poids de Corps Avancé':
      return Shield
    case 'HIIT & Brûle-Graisse Maison':
      return Flame
    case 'Haltères & Élastiques Maison':
      return Dumbbell
    case 'Abdos & Gainage Express':
      return Zap
    case 'Mobilité & Santé Posturale':
      return Heart
    default:
      return Sparkles
  }
}

function toPrefill(template: ProgramSessionTemplate): PrefillState {
  return {
    sessionName: template.name,
    exercises: template.exercises.map(ex => ({
      id: crypto.randomUUID(),
      name: ex.name,
      sets: ex.sets,
      reps: ex.reps,
      weight: ex.weight,
      restSeconds: ex.restSeconds,
    }))
  }
}

function youtubeSearchUrl(query: string) {
  const q = encodeURIComponent(`${query} exercice`) // FR-friendly
  return `https://www.youtube.com/results?search_query=${q}`
}

function formatPlanDates(weeks: number) {
  const start = new Date()
  const end = new Date(start)
  end.setDate(start.getDate() + (weeks * 7))
  const fmt = (d: Date) => d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
  return `${fmt(start)} → ${fmt(end)}`
}

function getGeneratedSessionIds(userId: string): string[] {
  try {
    const raw = localStorage.getItem(userStorageKey(GENERATED_IDS_STORAGE_KEY, userId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((x) => typeof x === 'string')
  } catch {
    return []
  }
}

function addGeneratedSessionIds(userId: string, ids: string[]) {
  const existing = getGeneratedSessionIds(userId)
  const merged = Array.from(new Set([...existing, ...ids]))
  localStorage.setItem(userStorageKey(GENERATED_IDS_STORAGE_KEY, userId), JSON.stringify(merged))
}

function clearGeneratedSessionIds(userId: string) {
  localStorage.removeItem(userStorageKey(GENERATED_IDS_STORAGE_KEY, userId))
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

function clearMonthlyLightState(userId: string) {
  localStorage.removeItem(userStorageKey(MONTHLY_LIGHT_STORAGE_KEY, userId))
}

async function ensureProfileExists(userId: string, email: string) {
  const { error: selectError } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .single()

  if (selectError && (selectError as any).code === 'PGRST116') {
    const { error: insertError } = await supabase
      .from('profiles')
      .insert({ id: userId, email })

    if (insertError) throw insertError
  }
}

async function createSessionFromTemplate(userId: string, template: ProgramSessionTemplate) {
  void userId // L’utilisateur est dérivée du cookie serveur, jamais du client.
  const { data: session, error } = await createSessionWithExercises({
    name: template.name,
    date: new Date().toISOString(),
    exercises: template.exercises.map((exercise, index) => ({
      exercise_name: exercise.name,
      target_sets: exercise.sets,
      target_reps: exercise.reps,
      weight: exercise.weight,
      rest_seconds: exercise.restSeconds,
      order_index: index,
    })),
  })
  if (error) throw error
  return session.id as string
}

function generateMonthSchedule(
  templates: ProgramSessionTemplate[],
  weeks: number,
  frequencyPerWeek: FrequencyPerWeek,
) {
  const total = weeks * frequencyPerWeek
  const schedule: ProgramSessionTemplate[] = []

  for (let i = 0; i < total; i++) {
    schedule.push(templates[i % templates.length])
  }

  return schedule
}

export default function Programs() {
  const navigate = useNavigate()
  const { user } = useAuth()

  const [activeTab, setActiveTab] = useState<'templates' | 'monthly'>('templates')
  const [categoryFilter, setCategoryFilter] = useState<ProgramCategory | 'Toutes'>('Toutes')
  const [levelFilter, setLevelFilter] = useState<'Tous' | 'Débutant' | 'Moyen' | 'Intermédiaire' | 'Expert' | 'Très avancé'>('Tous')

  const [weeks, setWeeks] = useState<4 | 8 | 12>(4)
  const [frequencyPerWeek, setFrequencyPerWeek] = useState<FrequencyPerWeek>(3)
  const [selectedPlanId, setSelectedPlanId] = useState<MonthlyPlanTemplate['id']>(MONTHLY_PLANS[0]?.id || 'ppl-hypertrophy-gym')

  const [generating, setGenerating] = useState(false)
  const [generatedCount, setGeneratedCount] = useState(0)
  const [hasGeneratedSessions, setHasGeneratedSessions] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [planCoverOk, setPlanCoverOk] = useState(true)
  const [resumeLight, setResumeLight] = useState<MonthlyLightState | null>(null)

  useEffect(() => {
    const ids = user ? getGeneratedSessionIds(user.id) : []
    setHasGeneratedSessions(ids.length > 0)

    if (user) {
      const st = getMonthlyLightState(user.id)
      setResumeLight(st)
      if (st?.currentSessionId) {
        setHasGeneratedSessions(true)
      }
    }
  }, [user])

  const categories = useMemo(() => {
    const unique = new Set<ProgramCategory>()
    SESSION_TEMPLATES.forEach(s => unique.add(s.category))
    return Array.from(unique)
  }, [])

  const categoryCards = useMemo(() => {
    return categories
      .map((category) => {
        const templates = SESSION_TEMPLATES.filter((t) => t.category === category)
        const coverImageUrl = templates.find((t) => t.coverImageUrl)?.coverImageUrl
        return {
          category,
          coverImageUrl,
          count: templates.length,
        }
      })
  }, [categories])

  const filteredTemplates = useMemo(() => {
    return SESSION_TEMPLATES.filter(t => {
      if (categoryFilter !== 'Toutes' && t.category !== categoryFilter) return false
      if (levelFilter !== 'Tous' && t.level !== levelFilter) return false
      return true
    })
  }, [categoryFilter, levelFilter])

  const selectedPlan = useMemo(() => MONTHLY_PLANS.find(p => p.id === selectedPlanId) || MONTHLY_PLANS[0], [selectedPlanId])

  useEffect(() => {
    setPlanCoverOk(true)
  }, [selectedPlanId])

  const monthSchedulePreview = useMemo(() => {
    if (!selectedPlan) return []
    return generateMonthSchedule(selectedPlan.sessions, weeks, frequencyPerWeek)
  }, [selectedPlan, weeks, frequencyPerWeek])

  const importTemplateToNewSession = (template: ProgramSessionTemplate) => {
    navigate('/session/new', { state: { prefill: toPrefill(template) } })
  }

  const createNowFromTemplate = async (template: ProgramSessionTemplate) => {
    if (!user) return

    try {
      await ensureProfileExists(user.id, user.email || '')
      const sessionId = await createSessionFromTemplate(user.id, {
        ...template,
        name: `Séance adaptée • ${template.name}`,
      })
      navigate(`/session/${sessionId}`)
    } catch (error: any) {
      console.error('Error creating session from template:', error)
      alert(`Erreur lors de la création: ${error.message || 'Erreur inconnue'}`)
    }
  }

  const generateMonth = async () => {
    if (!user || !selectedPlan) return

    setGenerating(true)
    try {
      await ensureProfileExists(user.id, user.email || '')

      const schedule = monthSchedulePreview.map((t) => ({
        name: t.name,
        category: t.category,
        level: t.level,
        estimatedMinutes: t.estimatedMinutes,
      }))

      const first = schedule[0]
      const sessionTemplate = SESSION_TEMPLATES.find(
        (s) => s.name === first.name && s.category === first.category && s.level === first.level && s.estimatedMinutes === first.estimatedMinutes
      ) || SESSION_TEMPLATES.find((s) => s.category === first.category && s.level === first.level && s.estimatedMinutes === first.estimatedMinutes) || SESSION_TEMPLATES[0]

      const sessionName = `Programme (mois) • ${selectedPlan.title} • S1-1`
      const sessionId = await createSessionFromTemplate(user.id, {
        ...sessionTemplate,
        name: sessionName,
      })

      const state: MonthlyLightState = {
        userId: user.id,
        planId: selectedPlan.id,
        weeks,
        frequencyPerWeek,
        schedule,
        currentIndex: 0,
        currentSessionId: sessionId,
        createdAt: new Date().toISOString(),
      }
      setMonthlyLightState(state)

      addGeneratedSessionIds(user.id, [sessionId])
      setGeneratedCount(1)
      setHasGeneratedSessions(true)
      navigate(`/session/${sessionId}`)
    } catch (error: any) {
      console.error('Error generating month plan:', error)
      alert(`Erreur lors de la génération: ${error.message || 'Erreur inconnue'}`)
    } finally {
      setGenerating(false)
    }
  }

  const cleanupGeneratedSessions = async () => {
    if (!user) return

    const ids = user ? getGeneratedSessionIds(user.id) : []
    if (ids.length === 0) {
      alert('Aucune séance générée à nettoyer.')
      return
    }

    if (!window.confirm(`Supprimer ${ids.length} séances générées ? Cela n\'affectera pas tes séances créées manuellement.`)) {
      return
    }

    setCleaning(true)
    try {
      const { error } = await supabase
        .from('sessions')
        .delete()
        .in('id', ids)
        .eq('user_id', user.id)

      if (error) throw error

      clearGeneratedSessionIds(user.id)
      clearMonthlyLightState(user.id)
      setHasGeneratedSessions(false)
      alert('Séances générées supprimées. Ton historique est à nouveau “naturel”.')
    } catch (error: any) {
      console.error('Error cleaning generated sessions:', error)
      alert(`Erreur lors du nettoyage: ${error.message || 'Erreur inconnue'}`)
    } finally {
      setCleaning(false)
    }
  }

  return (
    <div className="max-w-md mx-auto p-4">
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={() => navigate(-1)}
          className="p-2 hover:bg-white/10 rounded-xl transition-colors text-white"
        >
          <ArrowLeft size={24} />
        </button>
        <h1 className="text-xl font-bold text-white">Programmes</h1>
        <div className="w-10" />
      </div>

      <div className="grid grid-cols-2 gap-3 mb-6">
        <button
          onClick={() => setActiveTab('templates')}
          className={`rounded-xl py-3 font-bold border transition-colors ${
            activeTab === 'templates'
              ? 'bg-[#ffcf00] text-[#141319] border-[#ffcf00] shadow-md'
              : 'bg-[#f5f2ec] text-gray-700 border-[#e6e1d8] hover:bg-[#ece7df] dark:bg-[#363544]/60 dark:text-gray-300 dark:border-white/10 dark:hover:bg-[#363544]'
          }`}
        >
          Séances adaptées
        </button>
        <button
          onClick={() => setActiveTab('monthly')}
          className={`rounded-xl py-3 font-bold border transition-colors ${
            activeTab === 'monthly'
              ? 'bg-[#ffcf00] text-[#141319] border-[#ffcf00] shadow-md'
              : 'bg-[#f5f2ec] text-gray-700 border-[#e6e1d8] hover:bg-[#ece7df] dark:bg-[#363544]/60 dark:text-gray-300 dark:border-white/10 dark:hover:bg-[#363544]'
          }`}
        >
          Programme (mois)
        </button>
      </div>

      {activeTab === 'templates' ? (
        <>
          <div className="card mb-5">
            <div className="flex items-center space-x-2 text-gray-700 dark:text-gray-200 font-semibold mb-3">
              <Filter size={18} />
              <span>Filtres</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm text-gray-600 dark:text-gray-400 mb-1">Catégorie</label>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as any)}
                  className="input-field"
                >
                  <option value="Toutes">Toutes</option>
                  {categories.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm text-gray-600 dark:text-gray-400 mb-1">Niveau</label>
                <select
                  value={levelFilter}
                  onChange={(e) => setLevelFilter(e.target.value as any)}
                  className="input-field"
                >
                  <option value="Tous">Tous</option>
                  <option value="Débutant">Débutant</option>
                  <option value="Moyen">Moyen</option>
                  <option value="Intermédiaire">Intermédiaire</option>
                  <option value="Expert">Expert</option>
                  <option value="Très avancé">Très avancé</option>
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {categoryFilter === 'Toutes' ? (
              <div className="space-y-4">
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  Choisis d'abord une catégorie pour afficher les séances.
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {categoryCards.map((c) => {
                    const Icon = categoryToIcon(c.category)
                    return (
                      <button
                        key={c.category}
                        type="button"
                        onClick={() => setCategoryFilter(c.category)}
                        className="text-left overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm hover:shadow-md transition-shadow"
                      >
                        <div className="relative h-24">
                          <div className="absolute inset-0 bg-[#363544]" />
                          {c.coverImageUrl ? (
                            <img
                              src={c.coverImageUrl}
                              alt={c.category}
                              className="absolute inset-0 h-full w-full object-cover"
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                if (e.currentTarget.src !== FALLBACK_COVER) {
                                  e.currentTarget.src = FALLBACK_COVER
                                }
                              }}
                            />
                          ) : null}
                          <div className="absolute inset-0 bg-black/60" />
                          <div className="theme-image-content absolute inset-0 p-3 flex flex-col justify-between">
                            <div className="inline-flex items-center space-x-2 text-white">
                              <div className="p-1.5 rounded-lg bg-white/15 backdrop-blur">
                                <Icon size={16} />
                              </div>
                              <div className="font-semibold leading-tight truncate">{c.category}</div>
                            </div>
                            <div className="text-xs text-white/80">{c.count} séances</div>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : (
              filteredTemplates.map((t, idx) => {
                const Icon = categoryToIcon(t.category)
                return (
                  <div key={`${t.name}-${idx}`} className="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm">
                    <div className="relative h-32">
                      <div className="absolute inset-0 bg-[#363544]" />
                      {t.coverImageUrl ? (
                        <img
                          src={t.coverImageUrl}
                          alt={t.name}
                          className="absolute inset-0 h-full w-full object-cover"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            if (e.currentTarget.src !== FALLBACK_COVER) {
                              e.currentTarget.src = FALLBACK_COVER
                            }
                          }}
                        />
                      ) : null}
                      <div className="absolute inset-0 bg-black/60" />
                      <div className="theme-image-content absolute bottom-3 left-3 right-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <div className="p-2 rounded-xl bg-white/15 text-white backdrop-blur">
                              <Icon size={18} />
                            </div>
                            <div>
                              <h3 className="font-semibold text-white leading-tight">{t.name}</h3>
                              <p className="text-xs text-white/80">{t.category} • {t.level} • ~{t.estimatedMinutes} min</p>
                            </div>
                          </div>
                          <ChevronRight className="text-white/70" />
                        </div>
                      </div>
                    </div>

                    <div className="p-4">
                      {t.description && (
                        <p className="text-sm text-gray-600 dark:text-gray-400">{t.description}</p>
                      )}

                      <div className="mt-3">
                        <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">Exercices</p>
                        <div className="space-y-2">
                          {t.exercises.slice(0, 4).map((ex, exIdx) => (
                            <div key={`${ex.name}-${exIdx}`} className="flex items-center justify-between text-sm">
                              <div className="flex items-center justify-between w-full">
                                <span className="text-gray-800 dark:text-gray-200 truncate pr-3">{ex.name}</span>
                                <div className="flex items-center space-x-2 shrink-0">
                                  <button
                                    type="button"
                                    className="px-2 py-1 rounded-lg border border-gray-200 dark:border-gray-700 text-xs text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 inline-flex items-center space-x-1"
                                    onClick={() => window.open(youtubeSearchUrl(ex.name), '_blank', 'noopener,noreferrer')}
                                    aria-label="Ouvrir la démonstration YouTube"
                                  >
                                    <Play size={12} />
                                    <span>Démo</span>
                                  </button>
                                  <span className="text-xs text-gray-500 dark:text-gray-400">{ex.sets}×{ex.reps}</span>
                                </div>
                              </div>
                            </div>
                          ))}
                          {t.exercises.length > 4 && (
                            <div className="text-xs text-gray-500 dark:text-gray-400">+{t.exercises.length - 4} exercices</div>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 mt-4">
                        <button
                          onClick={() => importTemplateToNewSession(t)}
                          className="btn-secondary w-full"
                        >
                          Modifier avant
                        </button>
                        <button
                          onClick={() => createNowFromTemplate(t)}
                          className="btn-primary w-full"
                        >
                          Créer
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })
            )}

            {filteredTemplates.length === 0 && (
              <div className="text-center text-gray-500 dark:text-gray-400 py-8">
                Aucun template ne correspond aux filtres.
              </div>
            )}
          </div>

          <div className="text-center mt-8">
            <Link to="/session/new" className="text-primary-600 hover:text-primary-500 font-medium">
              Ou créer une séance manuellement
            </Link>
          </div>
        </>
      ) : (
        <>
          <div className="card mb-5">
            <div className="flex items-center space-x-2 text-gray-700 dark:text-gray-200 font-semibold mb-3">
              <CalendarPlus size={18} />
              <span>Générer un mois</span>
            </div>

            <div className="space-y-4">
              {user && resumeLight && resumeLight.currentSessionId && resumeLight.planId === selectedPlanId && (
                <div className="rounded-2xl border border-primary-200/70 dark:border-primary-700/40 bg-primary-50/60 dark:bg-primary-900/10 p-4">
                  <div className="text-sm font-semibold text-gray-900 dark:text-white">Programme en cours</div>
                  <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    Séance active: {resumeLight.currentIndex + 1}/{resumeLight.schedule.length}
                  </div>
                  <div className="grid grid-cols-2 gap-3 mt-3">
                    <button
                      type="button"
                      onClick={() => navigate(`/session/${resumeLight.currentSessionId}`)}
                      className="btn-primary w-full"
                    >
                      Reprendre
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearMonthlyLightState(user.id)
                        setResumeLight(null)
                        alert('Programme léger réinitialisé (aucune séance supprimée).')
                      }}
                      className="btn-secondary w-full"
                    >
                      Réinitialiser
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm text-gray-600 dark:text-gray-400 mb-1">Programme</label>
                <select
                  value={selectedPlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  className="input-field"
                >
                  {MONTHLY_PLANS.map(p => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
                {selectedPlan && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                    {selectedPlan.subtitle}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm text-gray-600 dark:text-gray-400 mb-1">Durée</label>
                  <select
                    value={weeks}
                    onChange={(e) => setWeeks(parseInt(e.target.value, 10) as any)}
                    className="input-field"
                  >
                    <option value={4}>4 semaines</option>
                    <option value={8}>8 semaines</option>
                    <option value={12}>12 semaines</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-gray-600 dark:text-gray-400 mb-1">Fréquence</label>
                  <select
                    value={frequencyPerWeek}
                    onChange={(e) => setFrequencyPerWeek(parseInt(e.target.value, 10) as any)}
                    className="input-field"
                  >
                    <option value={2}>2 / semaine</option>
                    <option value={3}>3 / semaine</option>
                    <option value={4}>4 / semaine</option>
                    <option value={5}>5 / semaine</option>
                  </select>
                </div>
              </div>

              <div className="text-xs text-gray-500 dark:text-gray-400">
                Période: {formatPlanDates(weeks)}
              </div>

              <button
                onClick={generateMonth}
                disabled={generating || !selectedPlan}
                className="btn-primary w-full disabled:opacity-50 flex items-center justify-center space-x-2"
              >
                <CalendarPlus size={18} />
                <span>
                  {generating ? 'Création...' : 'Créer la 1ère séance'}
                </span>
              </button>

              {generatedCount > 0 && (
                <div className="text-xs text-green-700 dark:text-green-300">
                  {generatedCount} séances créées et ajoutées au bouton “Nettoyer”.
                </div>
              )}

              {hasGeneratedSessions && (
                <button
                  onClick={cleanupGeneratedSessions}
                  disabled={cleaning}
                  className="w-full flex items-center justify-center space-x-2 bg-red-100 hover:bg-red-200 dark:bg-red-900/30 dark:hover:bg-red-900/50 text-red-700 dark:text-red-300 py-3 px-4 rounded-xl transition-colors disabled:opacity-50"
                >
                  <Trash2 size={18} />
                  <span>{cleaning ? 'Nettoyage...' : 'Nettoyer les séances générées'}</span>
                </button>
              )}

              <div className="text-xs text-gray-500 dark:text-gray-400">
                Mode léger imposé : une séance à la fois. Une fois terminée, la séance reste dans l’historique et la suivante est créée automatiquement.
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm">
            <div className="p-4">
              <div className="flex items-center space-x-2 text-gray-700 dark:text-gray-200 font-semibold mb-3">
                <Layers size={18} />
                <span>Ce que tu obtiens</span>
              </div>

              <div className="relative h-32 sm:h-36 rounded-xl overflow-hidden">
                <div className="absolute inset-0 bg-[#363544]" />
                {selectedPlan?.coverImageUrl && planCoverOk ? (
                  <img
                    src={selectedPlan.coverImageUrl}
                    alt={selectedPlan?.title || 'Programme'}
                    className="absolute inset-0 h-full w-full object-cover"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => setPlanCoverOk(false)}
                  />
                ) : null}
                <div className="absolute inset-0 bg-black/60" />
                <div className="theme-image-content absolute bottom-3 left-3 right-3">
                  <div className="text-white">
                    <div className="font-semibold leading-tight">{selectedPlan?.title || 'Programme'}</div>
                    <div className="text-xs text-white/80">{selectedPlan?.subtitle || ''}</div>
                  </div>
                </div>
              </div>

              {selectedPlan ? (
                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 mb-2">
                    <span>Prévisualisation</span>
                    <span>{monthSchedulePreview.length} séances</span>
                  </div>

                  <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                    <div className="max-h-64 overflow-auto">
                      <div className="divide-y divide-gray-200 dark:divide-gray-700">
                        {monthSchedulePreview.slice(0, 16).map((s, idx) => (
                          <div key={`${s.name}-${idx}`} className="px-3 py-2 flex items-center justify-between text-sm">
                            <span className="truncate pr-3 text-gray-800 dark:text-gray-200">
                              S{Math.floor(idx / frequencyPerWeek) + 1} • {s.name}
                            </span>
                            <span className="text-xs text-gray-500 dark:text-gray-400 shrink-0">{s.exercises.length} ex.</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {monthSchedulePreview.length > 16 && (
                    <div className="text-xs text-gray-500 dark:text-gray-400 mt-2">+{monthSchedulePreview.length - 16} séances</div>
                  )}
                </div>
              ) : (
                <div className="text-sm text-gray-500 dark:text-gray-400">Aucun programme disponible.</div>
              )}
            </div>
          </div>
        </>
      )}

      <div className="h-6" />
    </div>
  )
}
