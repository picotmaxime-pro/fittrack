export type MediaCandidate = {
  url: string
  type: 'image'
}

const FREE_EXERCISE_DB_BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises'
const FREE_EXERCISE_DB_DIST = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json'

type FreeExerciseDbItem = {
  id: string
  name: string
  images?: string[]
}

let indexPromise: Promise<Map<string, string[]>> | null = null
let mediaIndex: Map<string, string[]> | null = null

function normalizeName(input: string) {
  return (input || '')
    .trim()
    .toLowerCase()
    .replace(/é/g, 'e')
    .replace(/è/g, 'e')
    .replace(/ê/g, 'e')
    .replace(/à/g, 'a')
    .replace(/ç/g, 'c')
    .replace(/œ/g, 'oe')
}

async function ensureIndexLoaded() {
  if (mediaIndex) return mediaIndex
  if (indexPromise) return indexPromise

  indexPromise = (async () => {
    try {
      const res = await fetch(FREE_EXERCISE_DB_DIST)
      if (!res.ok) throw new Error(`Failed to load free-exercise-db: ${res.status}`)
      const data = (await res.json()) as FreeExerciseDbItem[]
      const idx = new Map<string, string[]>()
      for (const item of data) {
        if (!item?.name) continue
        const key = normalizeName(item.name)
        const images = Array.isArray(item.images) ? item.images : []
        if (images.length === 0) continue
        const urls = images.map((p) => `${FREE_EXERCISE_DB_BASE}/${p}`)
        if (!idx.has(key)) idx.set(key, urls)
      }
      mediaIndex = idx
      return idx
    } catch {
      const idx = new Map<string, string[]>()
      mediaIndex = idx
      return idx
    }
  })()

  return indexPromise
}

const STATIC_MEDIA_MAP: Record<string, string[]> = {
  // English IDs from free-exercise-db (best-effort). Falls back safely if missing.
  'jumping jacks': [`${FREE_EXERCISE_DB_BASE}/Jumping_Jacks/0.jpg`],
  'mountain climbers': [`${FREE_EXERCISE_DB_BASE}/Mountain_Climbers/0.jpg`],
  burpees: [`${FREE_EXERCISE_DB_BASE}/Burpee/0.jpg`],
  'dead bug': [`${FREE_EXERCISE_DB_BASE}/Dead_Bug/0.jpg`],
  'bird-dog': [`${FREE_EXERCISE_DB_BASE}/Bird_Dog/0.jpg`],
  plank: [`${FREE_EXERCISE_DB_BASE}/Plank/0.jpg`],
  crunch: [`${FREE_EXERCISE_DB_BASE}/Crunches/0.jpg`],
  dips: [`${FREE_EXERCISE_DB_BASE}/Dips/0.jpg`],
  squat: [`${FREE_EXERCISE_DB_BASE}/Squats/0.jpg`],
  'front squat': [`${FREE_EXERCISE_DB_BASE}/Front_Squats/0.jpg`],
  lunges: [`${FREE_EXERCISE_DB_BASE}/Lunges/0.jpg`],
  'hip thrust': [`${FREE_EXERCISE_DB_BASE}/Hip_Thrust/0.jpg`],
  'romanian deadlift': [`${FREE_EXERCISE_DB_BASE}/Romanian_Deadlift/0.jpg`],
  'deadlift': [`${FREE_EXERCISE_DB_BASE}/Deadlift/0.jpg`],
  'lat pulldown': [`${FREE_EXERCISE_DB_BASE}/Lat_Pulldown/0.jpg`],
  pullups: [`${FREE_EXERCISE_DB_BASE}/Pullups/0.jpg`],
  'push-up': [`${FREE_EXERCISE_DB_BASE}/Pushups/0.jpg`],
}

export function resolveExerciseMediaCandidates(exerciseName: string): MediaCandidate[] {
  const n = normalizeName(exerciseName)
  if (!n) return []

  const candidates: string[] = []

  if (n.includes('pompe')) candidates.push(...(STATIC_MEDIA_MAP['push-up'] || []))
  if (n.includes('jumping jacks')) candidates.push(...(STATIC_MEDIA_MAP['jumping jacks'] || []))
  if (n.includes('mountain')) candidates.push(...(STATIC_MEDIA_MAP['mountain climbers'] || []))
  if (n.includes('burpee')) candidates.push(...(STATIC_MEDIA_MAP.burpees || []))
  if (n.includes('dead bug')) candidates.push(...(STATIC_MEDIA_MAP['dead bug'] || []))
  if (n.includes('bird') || n.includes('bird-dog') || n.includes('birddog')) candidates.push(...(STATIC_MEDIA_MAP['bird-dog'] || []))
  if (n.includes('planche') || n.includes('plank')) candidates.push(...(STATIC_MEDIA_MAP.plank || []))
  if (n.includes('crunch')) candidates.push(...(STATIC_MEDIA_MAP.crunch || []))
  if (n.includes('dips')) candidates.push(...(STATIC_MEDIA_MAP.dips || []))
  if (n.includes('front squat')) candidates.push(...(STATIC_MEDIA_MAP['front squat'] || []))
  if (n.includes('squat')) candidates.push(...(STATIC_MEDIA_MAP.squat || []))
  if (n.includes('fente') || n.includes('lunge')) candidates.push(...(STATIC_MEDIA_MAP.lunges || []))
  if (n.includes('hip thrust')) candidates.push(...(STATIC_MEDIA_MAP['hip thrust'] || []))
  if (n.includes('roumain') || n.includes('romanian')) candidates.push(...(STATIC_MEDIA_MAP['romanian deadlift'] || []))
  if (n.includes('souleve') || n.includes('deadlift')) candidates.push(...(STATIC_MEDIA_MAP.deadlift || []))
  if (n.includes('traction') || n.includes('pullup')) candidates.push(...(STATIC_MEDIA_MAP.pullups || []))
  if (n.includes('tirage') || n.includes('pulldown')) candidates.push(...(STATIC_MEDIA_MAP['lat pulldown'] || []))

  return candidates.map((url) => ({ url, type: 'image' }))
}

export async function resolveExerciseMediaUrl(exerciseName: string): Promise<string | null> {
  const normalized = normalizeName(exerciseName)
  if (!normalized) return null

  const fast = resolveExerciseMediaCandidates(exerciseName)
  if (fast.length > 0) return fast[0].url

  const idx = await ensureIndexLoaded()
  const fromIndex = idx.get(normalized)
  if (fromIndex && fromIndex.length > 0) return fromIndex[0]
  return null
}
