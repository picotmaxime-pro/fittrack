// Netlify Database Client Adapter
// Sessions HTTP-only, renewal par rotation et aucun jeton dans le stockage local.

export interface User {
  id: string
  email?: string
}

export interface Session {
  access_token?: string
  user: User
}

export type AuthChangeEvent = 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED' | 'USER_UPDATED'
type AuthStateListener = (event: AuthChangeEvent, session: Session | null) => void
type ApiResult = { data: any; error: any }

const LEGACY_TOKEN_KEY = 'fittrack_auth_token'
const LEGACY_USER_KEY = 'fittrack_auth_user'
const PENDING_SIGNOUT_KEY = 'fittrack_pending_signout'
const CSRF_COOKIE = 'fittrack_csrf'
const NOTIFICATION_PREFERENCE_KEY = 'fittrack_rest_notifications_enabled'

const listeners: Set<AuthStateListener> = new Set()

function notifyAuthChange(event: AuthChangeEvent, session: Session | null) {
  listeners.forEach((listener) => {
    try {
      listener(event, session)
    } catch (error) {
      console.error('Error in auth listener:', error)
    }
  })
}

function removeLegacyAuth() {
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY)
    localStorage.removeItem(LEGACY_USER_KEY)
  } catch {
    // Le stockage peut être indisponible en navigation privée.
  }
}

function clearUserData() {
  removeLegacyAuth()
  try {
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index)
      if (
        key?.startsWith('fittrack_') &&
        key !== PENDING_SIGNOUT_KEY &&
        key !== NOTIFICATION_PREFERENCE_KEY
      ) {
        localStorage.removeItem(key)
      }
    }
  } catch {
    // La déconnexion locale reste possible même si le stockage est bloqué.
  }
}

function getCsrfToken(): string | null {
  try {
    const part = document.cookie.split(';').find((item) => item.trim().startsWith(`${CSRF_COOKIE}=`))
    if (!part) return null
    return decodeURIComponent(part.slice(part.indexOf('=') + 1).trim())
  } catch {
    return null
  }
}

let csrfPromise: Promise<void> | null = null

async function ensureCsrfToken(): Promise<void> {
  if (getCsrfToken()) return
  if (!csrfPromise) {
    csrfPromise = fetch('/api/auth/csrf', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Impossible d’initialiser la protection de session.')
        if (!getCsrfToken()) throw new Error('Protection de session indisponible.')
      })
      .finally(() => {
        csrfPromise = null
      })
  }
  return csrfPromise
}

async function refreshAuthSession(): Promise<boolean> {
  try {
    await ensureCsrfToken()
    const headers = new Headers({ 'Content-Type': 'application/json' })
    const csrfToken = getCsrfToken()
    if (csrfToken) headers.set('X-CSRF-Token', csrfToken)
    const response = await fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers,
    })
    if (!response.ok) return false
    const body = await response.json()
    const user = body.data?.user as User | undefined
    if (!user?.id) return false
    notifyAuthChange('TOKEN_REFRESHED', { user })
    return true
  } catch {
    return false
  }
}

export async function apiFetch(path: string, options: RequestInit = {}, retry = true): Promise<ApiResult> {
  try {
    const method = (options.method || 'GET').toUpperCase()
    const headers = new Headers(options.headers as HeadersInit)
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json')
    }
    headers.set('Accept', 'application/json')

    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      await ensureCsrfToken()
      const csrfToken = getCsrfToken()
      if (!csrfToken) throw new Error('Protection de session indisponible.')
      headers.set('X-CSRF-Token', csrfToken)
    }

    const response = await fetch(path, {
      ...options,
      method,
      headers,
      credentials: 'include',
    })

    const contentType = response.headers.get('content-type')
    const body: any = contentType?.includes('application/json')
      ? await response.json()
      : { message: await response.text() }

    const canRefresh = response.status === 401 && retry && ![
      '/api/auth/signin',
      '/api/auth/signout',
      '/api/auth/refresh',
      '/api/auth/verify-email',
      '/api/auth/confirm-reset-password',
    ].includes(path)

    if (canRefresh) {
      const refreshed = await refreshAuthSession()
      if (refreshed) return apiFetch(path, options, false)
      clearUserData()
      notifyAuthChange('SIGNED_OUT', null)
    }

    if (!response.ok) {
      const error: any = new Error(body?.error || body?.message || `Erreur serveur (${response.status})`)
      error.status = response.status
      if (response.status === 404) error.code = 'PGRST116'
      return { data: null, error }
    }

    return { data: body?.data !== undefined ? body.data : body, error: null }
  } catch (error: any) {
    return { data: null, error }
  }
}

export type QueryResultData = any

export class QueryBuilder implements PromiseLike<{ data: QueryResultData; error: any }> {
  private tableName: string
  private action: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private selectFields = '*'
  private conditions: Record<string, any> = {}
  private inConditions: Record<string, any[]> = {}
  private notNullConditions = new Set<string>()
  private payload: any = null
  private isSingle = false
  private limitCount?: number
  private orderField?: string
  private orderAsc = true

  constructor(tableName: string) {
    this.tableName = tableName
  }

  select(fields = '*') {
    this.selectFields = fields
    return this
  }

  insert(data: any) {
    this.action = 'insert'
    this.payload = data
    return this
  }

  update(data: any) {
    this.action = 'update'
    this.payload = data
    return this
  }

  delete() {
    this.action = 'delete'
    return this
  }

  eq(column: string, value: any) {
    this.conditions[column] = value
    return this
  }

  in(column: string, values: any[]) {
    this.inConditions[column] = values
    return this
  }

  not(column: string, operator: string, value: any) {
    if (operator === 'is' && value === null) {
      this.notNullConditions.add(column)
    }
    return this
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orderField = column
    this.orderAsc = options?.ascending !== false
    return this
  }

  limit(count: number) {
    this.limitCount = count
    return this
  }

  single() {
    this.isSingle = true
    return this
  }

  private async execute(): Promise<{ data: any; error: any }> {
    try {
      let result: { data: any; error: any } = { data: null, error: null }

      // 1. Table: profiles
      if (this.tableName === 'profiles') {
        if (this.action === 'select') {
          result = await apiFetch('/api/profile')
        } else if (this.action === 'insert' || this.action === 'update') {
          result = await apiFetch('/api/profile', {
            method: 'PUT',
            body: JSON.stringify(this.payload),
          })
        }
      }

      // 2. Table: sessions
      else if (this.tableName === 'sessions') {
        if (this.action === 'select') {
          if (this.conditions.id) {
            result = await apiFetch(`/api/sessions/${this.conditions.id}`)
          } else if (this.selectFields.includes('sets')) {
            const exp = await apiFetch('/api/export')
            if (exp.error) return exp
            result = { data: exp.data?.sessions || [], error: null }
          } else {
            const params = new URLSearchParams()
            if (this.limitCount) params.set('limit', String(this.limitCount))
            if (this.notNullConditions.has('last_performed_at')) params.set('performed', 'true')
            const queryParams = params.toString() ? `?${params.toString()}` : ''
            result = await apiFetch(`/api/sessions${queryParams}`)
          }
        } else if (this.action === 'insert') {
          result = await apiFetch('/api/sessions', {
            method: 'POST',
            body: JSON.stringify(this.payload),
          })
        } else if (this.action === 'delete') {
          if (this.inConditions.id && this.inConditions.id.length > 0) {
            result = await apiFetch(`/api/sessions?ids=${this.inConditions.id.join(',')}`, {
              method: 'DELETE',
            })
          } else {
            const sessionId = this.conditions.id
            if (!sessionId) {
              return { data: null, error: new Error('ID de séance requis pour la suppression') }
            }
            result = await apiFetch(`/api/sessions/${sessionId}`, {
              method: 'DELETE',
            })
          }
        } else if (this.action === 'update') {
          const sessionId = this.conditions.id
          if (!sessionId) {
            return { data: null, error: new Error('ID de séance requis pour la mise à jour') }
          }
          result = await apiFetch(`/api/sessions/${sessionId}`, {
            method: 'PUT',
            body: JSON.stringify(this.payload),
          })
        }
      }

      // 3. Table: session_exercises
      else if (this.tableName === 'session_exercises') {
        if (this.action === 'insert') {
          result = await apiFetch('/api/session-exercises', {
            method: 'POST',
            body: JSON.stringify(this.payload),
          })
        }
      }

      // 4. Table: sets
      else if (this.tableName === 'sets') {
        if (this.action === 'insert') {
          result = await apiFetch('/api/sets', {
            method: 'POST',
            body: JSON.stringify(this.payload),
          })
        }
      }

      // 5. Instances de séance (exécutions réelles, distinctes des modèles)
      else if (this.tableName === 'workout_instances') {
        if (this.action === 'select') {
          if (this.conditions.id) {
            result = await apiFetch(`/api/workout-instances/${this.conditions.id}`)
          } else {
            const params = new URLSearchParams()
            if (this.conditions.status) params.set('status', this.conditions.status)
            if (this.conditions.session_id) params.set('session_id', this.conditions.session_id)
            if (this.conditions.active === true) params.set('active', 'true')
            if (this.limitCount) params.set('limit', String(this.limitCount))
            const query = params.toString()
            result = await apiFetch(`/api/workout-instances${query ? `?${query}` : ''}`)
          }
        } else if (this.action === 'insert') {
          result = await apiFetch('/api/workout-instances', {
            method: 'POST',
            body: JSON.stringify(this.payload),
          })
        } else if (this.action === 'update') {
          const instanceId = this.conditions.id
          if (!instanceId) return { data: null, error: new Error('ID d’instance requis pour la mise à jour') }
          result = await apiFetch(`/api/workout-instances/${instanceId}`, {
            method: 'PATCH',
            body: JSON.stringify(this.payload),
          })
        }
      }

      // 6. Séries d'une instance de séance
      else if (this.tableName === 'workout_instance_sets') {
        if (this.action === 'insert') {
          result = await apiFetch('/api/workout-instance-sets', {
            method: 'POST',
            body: JSON.stringify(this.payload),
          })
        }
      }

      else {
        return { data: null, error: new Error(`Opération non supportée sur ${this.tableName}`) }
      }

      if (result.error) return result

      // Post-processing for order
      if (this.orderField && Array.isArray(result.data)) {
        result.data.sort((a: any, b: any) => {
          const fieldA = a[this.orderField!]
          const fieldB = b[this.orderField!]
          if (fieldA < fieldB) return this.orderAsc ? -1 : 1
          if (fieldA > fieldB) return this.orderAsc ? 1 : -1
          return 0
        })
      }

      // Post-processing for single()
      if (this.isSingle && Array.isArray(result.data)) {
        if (result.data.length === 0) {
          const err: any = new Error('Ligne introuvable')
          err.code = 'PGRST116'
          return { data: null, error: err }
        }
        return { data: result.data[0], error: null }
      }

      return result
    } catch (err: any) {
      return { data: null, error: err }
    }
  }

  then<TResult1 = { data: QueryResultData; error: any }, TResult2 = never>(
    onfulfilled?: ((value: { data: QueryResultData; error: any }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled as any, onrejected)
  }
}

export const supabase = {
  auth: {
    async getSession(): Promise<{ data: { session: Session | null }; error: any }> {
      removeLegacyAuth()

      // Si la déconnexion a eu lieu hors ligne, on la rejoue avant de restaurer une session.
      let pendingSignout = false
      try {
        pendingSignout = localStorage.getItem(PENDING_SIGNOUT_KEY) === '1'
      } catch {
        pendingSignout = false
      }
      if (pendingSignout) {
        const result = await apiFetch('/api/auth/signout', { method: 'POST' }, false)
        if (!result.error || result.error.status === 401) {
          try { localStorage.removeItem(PENDING_SIGNOUT_KEY) } catch { /* ignore */ }
        } else {
          return { data: { session: null }, error: null }
        }
      }

      const result = await apiFetch('/api/auth/me')
      if (result.error) {
        if (result.error.status === 401) return { data: { session: null }, error: null }
        return { data: { session: null }, error: result.error }
      }
      const verifiedUser = result.data?.user as User | undefined
      if (!verifiedUser?.id) {
        clearUserData()
        notifyAuthChange('SIGNED_OUT', null)
        return { data: { session: null }, error: new Error('Session invalide') }
      }
      return { data: { session: { user: verifiedUser } }, error: null }
    },

    onAuthStateChange(callback: AuthStateListener) {
      listeners.add(callback)
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              listeners.delete(callback)
            },
          },
        },
      }
    },

    async signUp(params: {
      email: string
      password: string
      options?: { data?: { first_name?: string; last_name?: string } }
    }) {
      const result = await apiFetch('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          email: params.email,
          password: params.password,
          firstName: params.options?.data?.first_name,
          lastName: params.options?.data?.last_name,
        }),
      })
      return { data: result.data || { user: null, session: null }, error: result.error }
    },

    async signInWithPassword(params: { email: string; password: string }) {
      const result = await apiFetch('/api/auth/signin', {
        method: 'POST',
        body: JSON.stringify(params),
      })
      if (!result.error && result.data?.user) {
        removeLegacyAuth()
        try { localStorage.removeItem(PENDING_SIGNOUT_KEY) } catch { /* ignore */ }
        const session = { user: result.data.user as User }
        notifyAuthChange('SIGNED_IN', session)
      }
      return { data: result.data || { user: null, session: null }, error: result.error }
    },

    async signOut(): Promise<{ error: any }> {
      // La déconnexion locale est immédiate, même si le réseau est coupé.
      clearUserData()
      notifyAuthChange('SIGNED_OUT', null)
      try { localStorage.setItem(PENDING_SIGNOUT_KEY, '1') } catch { /* ignore */ }
      const result = await apiFetch('/api/auth/signout', { method: 'POST' }, false)
      if (!result.error || result.error.status === 401) {
        try { localStorage.removeItem(PENDING_SIGNOUT_KEY) } catch { /* ignore */ }
      }
      // Une nouvelle tentative sera automatique au prochain getSession en ligne.
      return { error: null }
    },

    async resetPasswordForEmail(email: string) {
      return apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
    },

    async resendVerification(email: string) {
      return apiFetch('/api/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
    },

    async verifyEmail(token: string) {
      const result = await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token }),
      })
      if (!result.error && result.data?.user) {
        const session = { user: result.data.user as User }
        notifyAuthChange('SIGNED_IN', session)
      }
      return result
    },

    async confirmPasswordReset(token: string, password: string) {
      const result = await apiFetch('/api/auth/confirm-reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      })
      if (!result.error && result.data?.user) {
        const session = { user: result.data.user as User }
        notifyAuthChange('SIGNED_IN', session)
      }
      return result
    },

    async deleteAccount(password: string) {
      const result = await apiFetch('/api/delete-account', {
        method: 'POST',
        body: JSON.stringify({ password }),
      })
      if (!result.error) {
        clearUserData()
        notifyAuthChange('SIGNED_OUT', null)
      }
      return result
    },

    async refreshSession(): Promise<{ data: { session: Session | null }; error: any }> {
      return this.getSession()
    },
  },

  from(tableName: string): QueryBuilder {
    return new QueryBuilder(tableName)
  },

  functions: {
    async invoke(name: string, options?: { headers?: any; body?: any }) {
      void options
      if (name === 'delete-account') {
        const res = await apiFetch('/api/delete-account', {
          method: 'POST',
          body: JSON.stringify(options?.body || {}),
        })
        return { data: res.data || { success: true }, error: res.error }
      }
      return { data: null, error: new Error(`Fonction inconnue: ${name}`) }
    },
  },
}

export type Database = any


export function createSessionWithExercises(payload: {
  name: string
  date: string
  planned_day?: string | null
  categories?: string[]
  accent_color?: string | null
  exercises: Array<{
    exercise_name: string
    target_sets: number
    target_reps: number
    weight?: number | null
    rest_seconds: number
    order_index: number
  }>
}): Promise<ApiResult> {
  return apiFetch('/api/sessions/with-exercises', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
