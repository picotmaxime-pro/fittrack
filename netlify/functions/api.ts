import type { Config } from '@netlify/functions'
import {
  jsonResponse,
  errorResponse,
  getDb,
  hashPassword,
  verifyPassword,
  getAuthUser,
  generateSecureToken,
  hashSecureToken,
  normalizeEmail,
  isValidEmail,
  readJson,
  parseLimit,
  checkRateLimit,
  rateLimitHeaders,
  getCorsHeaders,
  hasValidCsrf,
  csrfResponse,
  getCookie,
  REFRESH_COOKIE,
  SESSION_COOKIE,
  clearCookie,
  issueAuthSession,
  refreshAuthSession,
  revokeUserSessions,
  getSignoutUser,
  getAppUrl,
  sendEmail,
  emailVerificationTemplate,
  passwordResetTemplate,
} from './server-utils'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const WORKOUT_STATUSES = new Set(['active', 'paused', 'completed', 'abandoned'])

function inputError(message: string, status = 400): never {
  const error: any = new Error(message)
  error.status = status
  throw error
}

function optionalText(value: unknown, maximumLength: number): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') inputError('Texte invalide.')
  const cleaned = value.trim()
  if (cleaned.length > maximumLength) inputError(`Texte trop long (maximum ${maximumLength} caractères).`)
  return cleaned || null
}

function integerInput(value: unknown, fallback: number | null, minimum: number, maximum: number): number | null {
  if (value === undefined || value === null) return fallback
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    inputError(`Valeur numérique invalide (entre ${minimum} et ${maximum}).`)
  }
  return parsed
}

function dateInput(value: unknown, fallback: string | null): string | null {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) inputError('Date invalide.')
  return new Date(value).toISOString()
}

function jsonObjectInput(value: unknown, fallback: Record<string, any> = {}): Record<string, any> {
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'object' || Array.isArray(value)) inputError('Objet JSON attendu.')
  return value as Record<string, any>
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) })
  }

  const url = new URL(req.url)
  const pathname = url.pathname

  try {
    if (!hasValidCsrf(req)) {
      return errorResponse('Requête cross-site refusée.', 403)
    }

    const globalLimit = checkRateLimit(req, 'global', 120, 60_000)
    if (!globalLimit.allowed) {
      return errorResponse('Trop de requêtes. Réessayez plus tard.', 429, rateLimitHeaders(globalLimit.retryAfter))
    }

    const sql = getDb()
    const verificationResponse = () => jsonResponse({
      data: {
        session: null,
        requiresEmailVerification: true,
        message: 'Si un compte non vérifié existe avec cette adresse, consultez votre boîte mail ou utilisez le renvoi de vérification.',
      },
      error: null,
    })
    const resetResponse = () => jsonResponse({
      data: { message: 'Si un compte existe avec cette adresse, consultez votre boîte mail ou réessayez plus tard.' },
      error: null,
    })
    const authRateLimit = (additionalKey = '') => {
      const result = checkRateLimit(req, 'auth', 10, 15 * 60_000, additionalKey)
      if (!result.allowed) {
        return errorResponse('Trop de tentatives. Réessayez dans quelques minutes.', 429, rateLimitHeaders(result.retryAfter))
      }
      return null
    }
    const emailRateLimit = (email: string) => {
      const result = checkRateLimit(req, 'email', 5, 60 * 60_000, email)
      if (!result.allowed) {
        return errorResponse('Trop de messages demandés. Réessayez plus tard.', 429, rateLimitHeaders(result.retryAfter))
      }
      return null
    }
    const clearSessionCookies = () => {
      const headers = new Headers()
      headers.append('Set-Cookie', clearCookie(req, SESSION_COOKIE))
      headers.append('Set-Cookie', clearCookie(req, REFRESH_COOKIE))
      return headers
    }

    // Jeton anti-CSRF à usage double.submit, lisible par le frontend mais non HttpOnly.
    if (pathname === '/api/auth/csrf' && req.method === 'GET') {
      return csrfResponse(req)
    }

    // 1. Inscription atomique : utilisateur, profil et premier jeton de vérification.
    if (pathname === '/api/auth/signup' && req.method === 'POST') {
      const limited = authRateLimit()
      if (limited) return limited
      const body = await readJson(req)
      const email = normalizeEmail(body.email)
      const password = typeof body.password === 'string' ? body.password : ''
      const firstName = typeof body.firstName === 'string' ? body.firstName.trim().slice(0, 100) : null
      const lastName = typeof body.lastName === 'string' ? body.lastName.trim().slice(0, 100) : null
      if (!isValidEmail(email) || !password) {
        return errorResponse('Email et mot de passe requis.')
      }
      if (password.length < 8 || password.length > 128) {
        return errorResponse('Le mot de passe doit contenir entre 8 et 128 caractères.')
      }
      const emailLimited = emailRateLimit(email)
      if (emailLimited) return emailLimited

      const existing = await sql`SELECT id FROM users WHERE email = ${email}`
      if (existing.length > 0) return verificationResponse()

      const hash = hashPassword(password)
      const verificationToken = generateSecureToken()
      const verificationHash = hashSecureToken(verificationToken)
      const [newUser] = await sql`
        WITH new_user AS (
          INSERT INTO users (email, password_hash, email_verified)
          VALUES (${email}, ${hash}, FALSE)
          RETURNING id, email, auth_version
        ), new_profile AS (
          INSERT INTO profiles (id, email, first_name, last_name)
          SELECT id, email, ${firstName}, ${lastName} FROM new_user
          ON CONFLICT (id) DO UPDATE SET
            first_name = COALESCE(EXCLUDED.first_name, profiles.first_name),
            last_name = COALESCE(EXCLUDED.last_name, profiles.last_name)
          RETURNING id
        ), verification AS (
          INSERT INTO email_verifications (user_id, email, token_hash, auth_version, expires_at)
          SELECT id, email, ${verificationHash}, auth_version, NOW() + INTERVAL '24 hours'
          FROM new_user
          RETURNING id
        )
        SELECT id, email, auth_version FROM new_user
      `
      if (!newUser) return errorResponse('Inscription impossible.', 500)

      const appUrl = getAppUrl(req)
      const verifyUrl = `${appUrl}/verify-email`
      const emailResult = await sendEmail({
        to: email,
        subject: 'FitTrack — Confirmez votre adresse email',
        html: emailVerificationTemplate(
          verifyUrl,
          verificationToken,
          `${verifyUrl}?token=${encodeURIComponent(verificationToken)}`,
        ),
      })
      if (!emailResult.ok) {
        console.error('Envoi du email de vérification impossible')
      }
      return verificationResponse()
    }

    // 2. Connexion : le JWT reste dans un cookie HttpOnly, jamais dans localStorage.
    if (pathname === '/api/auth/signin' && req.method === 'POST') {
      const limited = authRateLimit()
      if (limited) return limited
      const body = await readJson(req)
      const email = normalizeEmail(body.email)
      const password = typeof body.password === 'string' ? body.password : ''
      if (!isValidEmail(email) || !password) {
        return errorResponse('Email et mot de passe requis.')
      }

      const users = await sql`SELECT id, email, password_hash, email_verified, auth_version FROM users WHERE email = ${email}`
      if (users.length === 0 || !verifyPassword(password, users[0].password_hash)) {
        return errorResponse('Identifiants invalides (email ou mot de passe incorrect).')
      }
      const user = users[0]
      if (!user.email_verified) {
        return errorResponse('Votre adresse email n’a pas encore été vérifiée. Consultez votre boîte mail.', 403)
      }

      const session = await issueAuthSession(req, user, sql, getCookie(req, REFRESH_COOKIE))
      if (!session) return errorResponse('Session impossible à créer.', 500)
      return jsonResponse({
        data: { user: session.user, session: { user: session.user } },
        error: null,
      }, 200, session.headers)
    }

    // 3. Rotation du refresh token : ancienne valeur consommée et nouvelle insérée dans une seule requête.
    if (pathname === '/api/auth/refresh' && req.method === 'POST') {
      const limited = authRateLimit(getCookie(req, REFRESH_COOKIE) ? hashSecureToken(getCookie(req, REFRESH_COOKIE)!).slice(0, 16) : '')
      if (limited) return limited
      const session = await refreshAuthSession(req, sql)
      if (!session) {
        return jsonResponse({ data: { session: null }, error: 'Session expirée' }, 401, clearSessionCookies())
      }
      return jsonResponse({
        data: { user: session.user, session: { user: session.user } },
        error: null,
      }, 200, session.headers)
    }

    // 4. Déconnexion idempotente et révocation groupée.
    if (pathname === '/api/auth/signout' && req.method === 'POST') {
      const user = await getSignoutUser(req, sql)
      if (user) await revokeUserSessions(sql, user.id)
      return jsonResponse({ data: { success: true }, error: null }, 200, clearSessionCookies())
    }

    // 5. Utilisateur courant.
    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)
      return jsonResponse({ data: { user: { id: user.id, email: user.email } }, error: null })
    }

    // 6. Vérification d’email par code ou lien sécurisé, jeton dans le corps POST.
    if (pathname === '/api/auth/verify-email' && req.method === 'POST') {
      const limited = authRateLimit()
      if (limited) return limited
      const body = await readJson(req)
      const token = typeof body.token === 'string' ? body.token.trim() : ''
      if (!/^[a-f0-9]{64}$/i.test(token)) return errorResponse('Code de vérification invalide.')
      const tokenHash = hashSecureToken(token)

      const rows = await sql`
        WITH target AS (
          SELECT ev.id, ev.user_id
          FROM email_verifications ev
          JOIN users u ON u.id = ev.user_id
          WHERE ev.token_hash = ${tokenHash}
            AND ev.used = FALSE
            AND ev.expires_at > NOW()
            AND ev.auth_version = u.auth_version
        ), revoked AS (
          UPDATE email_verifications ev
          SET used = TRUE
          WHERE ev.user_id = (SELECT user_id FROM target) AND ev.used = FALSE
          RETURNING ev.id
        ), updated_user AS (
          UPDATE users u
          SET email_verified = TRUE, updated_at = NOW()
          WHERE u.id = (SELECT user_id FROM target)
          RETURNING u.id, u.email, u.auth_version
        )
        SELECT id, email, auth_version FROM updated_user
      `
      if (rows.length === 0) {
        return errorResponse('Code de vérification invalide ou expiré. Demandez un nouveau code.', 400)
      }

      const session = await issueAuthSession(req, rows[0], sql, getCookie(req, REFRESH_COOKIE))
      if (!session) return errorResponse('Session impossible à créer.', 500)
      return jsonResponse({
        data: {
          user: session.user,
          session: { user: session.user },
          message: 'Email vérifié avec succès !',
        },
        error: null,
      }, 200, session.headers)
    }

    // 7. Renvoi du code de vérification : rotation atomique des anciens codes.
    if (pathname === '/api/auth/resend-verification' && req.method === 'POST') {
      const authLimited = authRateLimit()
      if (authLimited) return authLimited
      const body = await readJson(req)
      const email = normalizeEmail(body.email)
      if (!isValidEmail(email)) return errorResponse('Email requis.')
      const limited = emailRateLimit(email)
      if (limited) return limited
      const users = await sql`SELECT id, email, email_verified FROM users WHERE email = ${email}`
      if (users.length === 0 || users[0].email_verified) return verificationResponse()
      const user = users[0]
      const verificationToken = generateSecureToken()
      const verificationHash = hashSecureToken(verificationToken)
      const inserted = await sql`
        WITH old_tokens AS (
          UPDATE email_verifications SET used = TRUE
          WHERE user_id = ${user.id} AND used = FALSE
          RETURNING id
        ), inserted AS (
          INSERT INTO email_verifications (user_id, email, token_hash, auth_version, expires_at)
          SELECT id, email, ${verificationHash}, auth_version, NOW() + INTERVAL '24 hours'
          FROM users WHERE id = ${user.id} AND email_verified = FALSE
          RETURNING id
        )
        SELECT id FROM inserted
      `
      if (inserted.length === 1) {
        const appUrl = getAppUrl(req)
        const verifyUrl = `${appUrl}/verify-email`
        const emailResult = await sendEmail({
          to: email,
          subject: 'FitTrack — Nouveau code de vérification',
          html: emailVerificationTemplate(
            verifyUrl,
            verificationToken,
            `${verifyUrl}?token=${encodeURIComponent(verificationToken)}`,
          ),
        })
        if (!emailResult.ok) console.error('Envoi du email de vérification impossible')
      }
      return verificationResponse()
    }

    // 8. Demande de réinitialisation : réponse neutre et rotation atomique.
    if (pathname === '/api/auth/reset-password' && req.method === 'POST') {
      const authLimited = authRateLimit()
      if (authLimited) return authLimited
      const body = await readJson(req)
      const email = normalizeEmail(body.email)
      if (!isValidEmail(email)) return errorResponse('Email requis.')
      const limited = emailRateLimit(email)
      if (limited) return limited
      const users = await sql`SELECT id, email FROM users WHERE email = ${email}`
      if (users.length > 0) {
        const user = users[0]
        const resetToken = generateSecureToken()
        const resetHash = hashSecureToken(resetToken)
        const inserted = await sql`
          WITH old_tokens AS (
            UPDATE password_resets SET used = TRUE
            WHERE user_id = ${user.id} AND used = FALSE
            RETURNING id
          ), inserted AS (
            INSERT INTO password_resets (user_id, email, token_hash, auth_version, expires_at)
            SELECT id, email, ${resetHash}, auth_version, NOW() + INTERVAL '1 hour'
            FROM users WHERE id = ${user.id}
            RETURNING id
          )
          SELECT id FROM inserted
        `
        if (inserted.length === 1) {
          const appUrl = getAppUrl(req)
          const resetUrl = `${appUrl}/reset-password`
          const emailResult = await sendEmail({
            to: email,
            subject: 'FitTrack — Réinitialisation de votre mot de passe',
            html: passwordResetTemplate(
              resetUrl,
              resetToken,
              `${resetUrl}?token=${encodeURIComponent(resetToken)}`,
            ),
          })
          if (!emailResult.ok) console.error('Envoi du email de réinitialisation impossible')
        }
      }
      return resetResponse()
    }

    // 9. Confirmation atomique : code consommé, sessions et autres codes révoqués, mot de passe changé.
    if (pathname === '/api/auth/confirm-reset-password' && req.method === 'POST') {
      const limited = authRateLimit()
      if (limited) return limited
      const body = await readJson(req)
      const token = typeof body.token === 'string' ? body.token.trim() : ''
      const password = typeof body.password === 'string' ? body.password : ''
      if (!/^[a-f0-9]{64}$/i.test(token) || !password) {
        return errorResponse('Code et mot de passe requis.')
      }
      if (password.length < 8 || password.length > 128) {
        return errorResponse('Le mot de passe doit contenir entre 8 et 128 caractères.')
      }
      const newHash = hashPassword(password)
      const rows = await sql`
        WITH target AS (
          SELECT pr.id, pr.user_id
          FROM password_resets pr
          JOIN users u ON u.id = pr.user_id
          WHERE pr.token_hash = ${hashSecureToken(token)}
            AND pr.used = FALSE
            AND pr.expires_at > NOW()
            AND pr.auth_version = u.auth_version
        ), revoked_resets AS (
          UPDATE password_resets pr SET used = TRUE
          WHERE pr.user_id = (SELECT user_id FROM target) AND pr.used = FALSE
          RETURNING pr.id
        ), revoked_verifications AS (
          UPDATE email_verifications ev SET used = TRUE
          WHERE ev.user_id = (SELECT user_id FROM target) AND ev.used = FALSE
          RETURNING ev.id
        ), revoked_refresh AS (
          UPDATE auth_refresh_tokens rt SET used = TRUE
          WHERE rt.user_id = (SELECT user_id FROM target) AND rt.used = FALSE
          RETURNING rt.id
        ), updated_user AS (
          UPDATE users u
          SET password_hash = ${newHash}, email_verified = TRUE,
              auth_version = auth_version + 1, updated_at = NOW()
          WHERE u.id = (SELECT user_id FROM target)
          RETURNING u.id, u.email, u.auth_version
        )
        SELECT id, email, auth_version FROM updated_user
      `
      if (rows.length === 0) {
        return errorResponse('Code de réinitialisation invalide ou expiré. Veuillez en demander un nouveau.', 400)
      }
      const session = await issueAuthSession(req, rows[0], sql, getCookie(req, REFRESH_COOKIE))
      if (!session) return errorResponse('Session impossible à créer.', 500)
      return jsonResponse({
        data: {
          user: session.user,
          session: { user: session.user },
          message: 'Mot de passe réinitialisé avec succès !',
        },
        error: null,
      }, 200, session.headers)
    }

    // 5. Profil utilisateur
    if (pathname === '/api/profile') {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)

      if (req.method === 'GET') {
        let profiles = await sql`SELECT * FROM profiles WHERE id = ${user.id}`
        if (profiles.length === 0) {
          profiles = await sql`
            INSERT INTO profiles (id, email)
            VALUES (${user.id}, ${user.email})
            RETURNING *
          `
        }
        return jsonResponse({ data: profiles[0], error: null })
      }

      if (req.method === 'POST' || req.method === 'PUT') {
        const body = await readJson(req)
        const firstName = optionalText(body.first_name, 100)
        const lastName = optionalText(body.last_name, 100)
        const goals = optionalText(body.goals, 500)
        const preferences = body.preferences === undefined || body.preferences === null
          ? null
          : JSON.stringify(jsonObjectInput(body.preferences))
        if (preferences && preferences.length > 4000) return errorResponse('Préférences trop volumineuses.', 413)
        const updated = await sql`
          INSERT INTO profiles (id, email, first_name, last_name, goals, preferences, updated_at)
          VALUES (
            ${user.id},
            ${user.email},
            ${firstName},
            ${lastName},
            ${goals},
            COALESCE(${preferences}::jsonb, '{}'::jsonb),
            NOW()
          )
          ON CONFLICT (id) DO UPDATE SET
            first_name = COALESCE(EXCLUDED.first_name, profiles.first_name),
            last_name = COALESCE(EXCLUDED.last_name, profiles.last_name),
            goals = COALESCE(EXCLUDED.goals, profiles.goals),
            preferences = CASE
              WHEN ${preferences !== null} THEN EXCLUDED.preferences
              ELSE profiles.preferences
            END,
            updated_at = NOW()
          RETURNING *
        `
        return jsonResponse({ data: updated[0], error: null })
      }
    }

    // 6. Séances
    if (pathname === '/api/sessions') {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)

      if (req.method === 'GET') {
        const limitParam = url.searchParams.get('limit')
        const limit = parseLimit(limitParam)
        const performedOnly = url.searchParams.get('performed') === 'true'

        const rows = performedOnly
          ? await sql`
              SELECT s.*,
                (SELECT COUNT(*)::int FROM session_exercises se WHERE se.session_id = s.id) as exercise_count,
                COALESCE((SELECT SUM((se.target_sets * 60) + (GREATEST(se.target_sets - 1, 0) * se.rest_seconds))::int FROM session_exercises se WHERE se.session_id = s.id), 0) as estimated_seconds
              FROM sessions s
              WHERE s.user_id = ${user.id}
                AND s.last_performed_at IS NOT NULL
              ORDER BY s.last_performed_at DESC
              LIMIT ${limit}
            `
          : await sql`
              SELECT s.*,
                (SELECT COUNT(*)::int FROM session_exercises se WHERE se.session_id = s.id) as exercise_count,
                COALESCE((SELECT SUM((se.target_sets * 60) + (GREATEST(se.target_sets - 1, 0) * se.rest_seconds))::int FROM session_exercises se WHERE se.session_id = s.id), 0) as estimated_seconds
              FROM sessions s
              WHERE s.user_id = ${user.id}
              ORDER BY s.created_at DESC
              LIMIT ${limit}
            `

        const sessions = rows.map((r: any) => ({
          ...r,
          session_exercises: [{ count: r.exercise_count || 0 }],
        }))

        return jsonResponse({ data: sessions, error: null })
      }

      if (req.method === 'POST') {
        const body = await readJson(req)
        const name = optionalText(body.name, 120) || 'Nouvelle séance'
        const date = dateInput(body.date, new Date().toISOString())!
        const plannedDay = optionalText(body.planned_day, 30)
        const categories = Array.isArray(body.categories)
          ? body.categories.filter((value: any) => typeof value === 'string').slice(0, 20).map((value: string) => value.slice(0, 60))
          : []
        const accentColor = typeof body.accent_color === 'string' && /^#[0-9a-f]{6}$/i.test(body.accent_color)
          ? body.accent_color
          : null
        const [created] = await sql`
          INSERT INTO sessions (user_id, name, date, planned_day, categories, accent_color)
          VALUES (
            ${user.id}, ${name}, ${date}, ${plannedDay}, ${JSON.stringify(categories)}::jsonb, ${accentColor}
          )
          RETURNING *
        `
        return jsonResponse({ data: created, error: null }, 201)
      }

      if (req.method === 'DELETE') {
        const idsParam = url.searchParams.get('ids')
        if (idsParam) {
          const ids = idsParam.split(',').filter(Boolean)
          const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
          if (ids.length > 100 || ids.some((id) => !uuidPattern.test(id))) {
            return errorResponse('Liste de séances invalide.', 400)
          }
          if (ids.length > 0) {
            await sql`DELETE FROM sessions WHERE id = ANY(${ids}) AND user_id = ${user.id}`
          }
        }
        return jsonResponse({ data: { success: true }, error: null })
      }
    }

    // Création atomique d’une séance et de ses exercices.
    if (pathname === '/api/sessions/with-exercises' && req.method === 'POST') {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)
      const body = await readJson(req)
      const fail = (message: string, status = 400): never => {
        const error: any = new Error(message)
        error.status = status
        throw error
      }
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (!name || name.length > 120) fail('Le nom de la séance est invalide.')
      if (!Array.isArray(body.exercises) || body.exercises.length < 1 || body.exercises.length > 50) {
        fail('La séance doit contenir entre 1 et 50 exercices.')
      }
      const date = typeof body.date === 'string' && !Number.isNaN(Date.parse(body.date))
        ? new Date(body.date).toISOString()
        : new Date().toISOString()
      const plannedDay = typeof body.planned_day === 'string' ? body.planned_day.slice(0, 30) : null
      const categories = Array.isArray(body.categories)
        ? body.categories.filter((value: any) => typeof value === 'string').slice(0, 20).map((value: string) => value.slice(0, 60))
        : []
      const accentColor = typeof body.accent_color === 'string' && /^#[0-9a-f]{6}$/i.test(body.accent_color)
        ? body.accent_color
        : null
      const exercises = body.exercises.map((exercise: any, index: number) => {
        const exerciseName = typeof exercise?.exercise_name === 'string' ? exercise.exercise_name.trim() : ''
        if (!exerciseName || exerciseName.length > 120) fail('Le nom d’un exercice est invalide.')
        if (!Number.isInteger(exercise?.target_sets) || exercise.target_sets < 0 || exercise.target_sets > 1000) {
          fail('Le nombre de séries est invalide.')
        }
        if (!Number.isInteger(exercise?.target_reps) || exercise.target_reps < 0 || exercise.target_reps > 10000) {
          fail('Le nombre de répétitions est invalide.')
        }
        const weight = exercise?.weight === null || exercise?.weight === undefined ? null : Number(exercise.weight)
        if (weight !== null && !Number.isFinite(weight)) fail('La charge est invalide.')
        if (!Number.isInteger(exercise?.rest_seconds) || exercise.rest_seconds < 0 || exercise.rest_seconds > 86400) {
          fail('Le temps de repos est invalide.')
        }
        return {
          exercise_name: exerciseName,
          target_sets: exercise.target_sets,
          target_reps: exercise.target_reps,
          weight,
          rest_seconds: exercise.rest_seconds,
          order_index: Number.isInteger(exercise?.order_index) ? exercise.order_index : index,
        }
      })

      const [created] = await sql`
        WITH new_session AS (
          INSERT INTO sessions (user_id, name, date, planned_day, categories, accent_color)
          VALUES (
            ${user.id}, ${name}, ${date}, ${plannedDay}, ${JSON.stringify(categories)}::jsonb, ${accentColor}
          )
          RETURNING *
        ), inserted_exercises AS (
          INSERT INTO session_exercises (
            session_id, user_id, exercise_name, target_sets, target_reps, weight, rest_seconds, order_index
          )
          SELECT
            new_session.id,
            new_session.user_id,
            input.item->>'exercise_name',
            (input.item->>'target_sets')::integer,
            (input.item->>'target_reps')::integer,
            (input.item->>'weight')::numeric,
            (input.item->>'rest_seconds')::integer,
            (input.item->>'order_index')::integer
          FROM new_session
          CROSS JOIN jsonb_array_elements(${JSON.stringify(exercises)}::jsonb) AS input(item)
          RETURNING *
        )
        SELECT
          (SELECT row_to_json(new_session) FROM new_session) AS session,
          (SELECT COALESCE(jsonb_agg(row_to_json(inserted_exercises) ORDER BY inserted_exercises.order_index), '[]'::jsonb)
           FROM inserted_exercises) AS exercises
      `
      if (!created) return errorResponse('Création impossible.', 500)
      return jsonResponse({
        data: { ...created.session, session_exercises: created.exercises || [] },
        error: null,
      }, 201)
    }

    // 7. Séance par ID
    const sessionMatch = pathname.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)$/)
    if (sessionMatch) {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)
      const sessionId = sessionMatch[1]
      if (!UUID_PATTERN.test(sessionId)) return errorResponse('Séance invalide.', 400)

      if (req.method === 'GET') {
        const sessions = await sql`SELECT * FROM sessions WHERE id = ${sessionId} AND user_id = ${user.id}`
        if (sessions.length === 0) return errorResponse('Séance non trouvée', 404)
        const session = sessions[0]

        const exercises = await sql`
          SELECT * FROM session_exercises
          WHERE session_id = ${sessionId}
          ORDER BY order_index ASC
        `

        const exIds = exercises.map((e: any) => e.id)
        let sets: any[] = []
        if (exIds.length > 0) {
          sets = await sql`
            SELECT * FROM sets
            WHERE user_id = ${user.id}
              AND (session_id = ${sessionId} OR session_exercise_id = ANY(${exIds}) OR exercise_id = ANY(${exIds}))
            ORDER BY set_number ASC
          `
        }

        const exercisesWithSets = exercises.map((ex: any) => ({
          ...ex,
          sets: sets.filter((s: any) => s.session_exercise_id === ex.id || s.exercise_id === ex.id),
        }))

        return jsonResponse({
          data: {
            ...session,
            session_exercises: exercisesWithSets,
          },
          error: null,
        })
      }

      if (req.method === 'DELETE') {
        await sql`DELETE FROM sessions WHERE id = ${sessionId} AND user_id = ${user.id}`
        return jsonResponse({ data: { success: true }, error: null })
      }

      if (req.method === 'PUT') {
        const body = await readJson(req)
        if (body.last_performed_at === undefined) {
          return errorResponse('Mise à jour de séance non prise en charge', 400)
        }
        const lastPerformedAt = dateInput(body.last_performed_at, new Date().toISOString())!

        const [updated] = await sql`
          UPDATE sessions
          SET last_performed_at = ${lastPerformedAt},
              updated_at = NOW()
          WHERE id = ${sessionId} AND user_id = ${user.id}
          RETURNING *
        `
        if (!updated) return errorResponse('Séance non trouvée', 404)
        return jsonResponse({ data: updated, error: null })
      }
    }

    // 8. Exercices d'une séance : insertion groupée et atomique.
    if (pathname === '/api/session-exercises' && req.method === 'POST') {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)
      const body = await readJson(req)
      const list = Array.isArray(body) ? body : [body]
      if (list.length < 1 || list.length > 100) return errorResponse('Nombre d’exercices invalide.')
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      const normalized = list.map((exercise: any, index: number) => {
        const sessionId = typeof exercise?.session_id === 'string' ? exercise.session_id : ''
        const exerciseName = typeof exercise?.exercise_name === 'string' ? exercise.exercise_name.trim() : ''
        if (!uuidPattern.test(sessionId) || !exerciseName || exerciseName.length > 120) {
          const error: any = new Error('Exercice ou séance invalide.')
          error.status = 400
          throw error
        }
        const targetSets = exercise?.target_sets ?? 0
        const targetReps = exercise?.target_reps ?? 0
        const restSeconds = exercise?.rest_seconds ?? 60
        if (!Number.isInteger(targetSets) || targetSets < 0 || targetSets > 1000 ||
            !Number.isInteger(targetReps) || targetReps < 0 || targetReps > 10000 ||
            !Number.isInteger(restSeconds) || restSeconds < 0 || restSeconds > 86400) {
          const error: any = new Error('Valeurs numériques invalides.')
          error.status = 400
          throw error
        }
        const weight = exercise?.weight === null || exercise?.weight === undefined ? null : Number(exercise.weight)
        if (weight !== null && !Number.isFinite(weight)) {
          const error: any = new Error('Charge invalide.')
          error.status = 400
          throw error
        }
        return {
          session_id: sessionId,
          exercise_name: exerciseName,
          target_sets: targetSets,
          target_reps: targetReps,
          weight,
          rest_seconds: restSeconds,
          order_index: Number.isInteger(exercise?.order_index) ? exercise.order_index : index,
        }
      })

      const [result] = await sql`
        WITH payload AS (
          SELECT item FROM jsonb_array_elements(${JSON.stringify(normalized)}::jsonb) AS input(item)
        ), valid_input AS (
          SELECT payload.item
          FROM payload
          WHERE EXISTS (
            SELECT 1 FROM sessions s
            WHERE s.id = (payload.item->>'session_id')::uuid AND s.user_id = ${user.id}
          )
        ), inserted AS (
          INSERT INTO session_exercises (
            session_id, user_id, exercise_name, target_sets, target_reps, weight, rest_seconds, order_index
          )
          SELECT
            (item->>'session_id')::uuid,
            ${user.id},
            item->>'exercise_name',
            (item->>'target_sets')::integer,
            (item->>'target_reps')::integer,
            (item->>'weight')::numeric,
            (item->>'rest_seconds')::integer,
            (item->>'order_index')::integer
          FROM valid_input
          WHERE (SELECT COUNT(*) FROM valid_input) = (SELECT COUNT(*) FROM payload)
          RETURNING *
        )
        SELECT
          (SELECT COUNT(*) FROM payload)::int AS input_count,
          (SELECT COUNT(*) FROM inserted)::int AS inserted_count,
          COALESCE((SELECT jsonb_agg(row_to_json(inserted) ORDER BY order_index) FROM inserted), '[]'::jsonb) AS rows
      `
      if (!result || result.input_count !== result.inserted_count) {
        return errorResponse('Séance non trouvée ou exercice invalide.', 404)
      }
      return jsonResponse({
        data: Array.isArray(body) ? result.rows : result.rows[0],
        error: null,
      }, 201)
    }

    // 9. Séries (sets)
    if (pathname === '/api/sets' && req.method === 'POST') {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)

      const body = await readJson(req)
      const exerciseId = body.session_exercise_id || body.exercise_id
      if (typeof exerciseId !== 'string' || !UUID_PATTERN.test(exerciseId)) {
        return errorResponse('Exercice requis ou invalide.')
      }
      const setNumber = integerInput(body.set_number, 1, 1, 10000)!
      const plannedReps = integerInput(body.planned_reps, 0, 0, 100000)!
      const completedReps = integerInput(body.completed_reps, 0, 0, 100000)!
      const completedAt = dateInput(body.completed_at, new Date().toISOString())!

      const exercises = await sql`
        SELECT se.id, se.session_id
        FROM session_exercises se
        JOIN sessions s ON s.id = se.session_id
        WHERE se.id = ${exerciseId} AND s.user_id = ${user.id}
      `
      if (exercises.length === 0) return errorResponse('Exercice non trouvé', 404)

      const sessionId = body.session_id || exercises[0].session_id
      if (typeof sessionId !== 'string' || !UUID_PATTERN.test(sessionId)) {
        return errorResponse('Séance invalide.')
      }
      if (sessionId !== exercises[0].session_id) {
        return errorResponse('La séance ne correspond pas à l’exercice.', 400)
      }

      const [created] = await sql`
        INSERT INTO sets (
          session_exercise_id, exercise_id, session_id, user_id, set_number, planned_reps, completed_reps, completed_at
        ) VALUES (
          ${exerciseId},
          ${exerciseId},
          ${sessionId},
          ${user.id},
          ${setNumber},
          ${plannedReps},
          ${completedReps},
          ${completedAt}
        )
        RETURNING *
      `

      return jsonResponse({ data: created, error: null }, 201)
    }

    // 10. Instances de séance : état synchronisé et réalisations historiques
    if (pathname === '/api/workout-instances') {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)

      if (req.method === 'GET') {
        const activeOnly = url.searchParams.get('active') === 'true'
        const status = url.searchParams.get('status')
        const sessionId = url.searchParams.get('session_id')
        if (status && !WORKOUT_STATUSES.has(status)) return errorResponse('Statut invalide.')
        if (sessionId && !UUID_PATTERN.test(sessionId)) return errorResponse('Séance invalide.')
        const limit = parseLimit(url.searchParams.get('limit'))
        const rows = activeOnly
          ? await sql`
              SELECT * FROM workout_instances
              WHERE user_id = ${user.id} AND status IN ('active', 'paused')
              ORDER BY last_updated_at DESC LIMIT 1
            `
          : sessionId
            ? await sql`
                SELECT * FROM workout_instances
                WHERE user_id = ${user.id} AND session_id = ${sessionId}
                  AND status = COALESCE(${status}, 'completed')
                ORDER BY completed_at DESC NULLS LAST, last_updated_at DESC
                LIMIT ${limit}
              `
          : status
            ? await sql`
                SELECT * FROM workout_instances
                WHERE user_id = ${user.id} AND status = ${status}
                ORDER BY completed_at DESC NULLS LAST, last_updated_at DESC
                LIMIT ${limit}
              `
            : await sql`
                SELECT * FROM workout_instances
                WHERE user_id = ${user.id}
                ORDER BY last_updated_at DESC LIMIT ${limit}
              `
        return jsonResponse({ data: activeOnly ? (rows[0] || null) : rows, error: null })
      }

      if (req.method === 'POST') {
        const body = await readJson(req)
        const sessionId = body.session_id || null
        if (sessionId !== null && (typeof sessionId !== 'string' || !UUID_PATTERN.test(sessionId))) {
          return errorResponse('Séance invalide.')
        }
        if (sessionId) {
          const ownedSessions = await sql`
            SELECT id FROM sessions WHERE id = ${sessionId} AND user_id = ${user.id}
          `
          if (ownedSessions.length === 0) return errorResponse('Séance non trouvée', 404)
        }
        const sessionName = optionalText(body.session_name, 120) || 'Séance sans nom'
        const sessionSnapshot = jsonObjectInput(body.session_snapshot)
        const completedSets = jsonObjectInput(body.completed_sets)
        const currentExerciseIndex = integerInput(body.current_exercise_index, 0, 0, 10000)!
        const currentSetIndex = integerInput(body.current_set_index, 0, 0, 100000)!
        const restEndAt = dateInput(body.rest_end_at, null)
        if (body.is_resting !== undefined && typeof body.is_resting !== 'boolean') {
          return errorResponse('État de repos invalide.')
        }

        const [instance] = await sql`
          INSERT INTO workout_instances (
            user_id, session_id, session_name, session_snapshot, status,
            current_exercise_index, current_set_index, completed_sets, is_resting, rest_end_at
          ) VALUES (
            ${user.id}, ${sessionId}, ${sessionName},
            ${JSON.stringify(sessionSnapshot)}::jsonb, 'active',
            ${currentExerciseIndex}, ${currentSetIndex},
            ${JSON.stringify(completedSets)}::jsonb, ${Boolean(body.is_resting)}, ${restEndAt}
          )
          ON CONFLICT (user_id) WHERE status IN ('active', 'paused')
          DO UPDATE SET last_updated_at = workout_instances.last_updated_at
          RETURNING *
        `
        return jsonResponse({ data: instance, error: null }, 201)
      }
    }

    const workoutInstanceMatch = pathname.match(/^\/api\/workout-instances\/([a-zA-Z0-9-]+)$/)
    if (workoutInstanceMatch) {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)
      const instanceId = workoutInstanceMatch[1]
      if (!UUID_PATTERN.test(instanceId)) return errorResponse('Instance invalide.', 400)

      if (req.method === 'GET') {
        const [instance] = await sql`
          SELECT * FROM workout_instances WHERE id = ${instanceId} AND user_id = ${user.id}
        `
        if (!instance) return errorResponse('Séance en cours non trouvée', 404)
        return jsonResponse({ data: instance, error: null })
      }

      if (req.method === 'PATCH') {
        const body = await readJson(req)
        const nextStatus = body.status === undefined || body.status === null ? null : body.status
        if (nextStatus !== null && (typeof nextStatus !== 'string' || !WORKOUT_STATUSES.has(nextStatus))) {
          return errorResponse('Statut invalide.')
        }
        const currentExerciseIndex = body.current_exercise_index === undefined
          ? null
          : integerInput(body.current_exercise_index, null, 0, 10000)
        const currentSetIndex = body.current_set_index === undefined
          ? null
          : integerInput(body.current_set_index, null, 0, 100000)
        const completedSets = body.completed_sets === undefined
          ? null
          : JSON.stringify(jsonObjectInput(body.completed_sets))
        if (body.is_resting !== undefined && typeof body.is_resting !== 'boolean') {
          return errorResponse('État de repos invalide.')
        }
        const isResting = body.is_resting === undefined ? null : body.is_resting
        const restEndAtProvided = body.rest_end_at !== undefined
        const restEndAt = dateInput(body.rest_end_at, null)

        const [updated] = await sql`
          WITH updated_instance AS (
            UPDATE workout_instances
            SET current_exercise_index = COALESCE(${currentExerciseIndex}, current_exercise_index),
                current_set_index = COALESCE(${currentSetIndex}, current_set_index),
                completed_sets = COALESCE(${completedSets}::jsonb, completed_sets),
                is_resting = COALESCE(${isResting}, is_resting),
                rest_end_at = CASE WHEN ${restEndAtProvided} THEN ${restEndAt} ELSE rest_end_at END,
                status = COALESCE(${nextStatus}, status),
                completed_at = CASE
                  WHEN ${nextStatus} = 'completed' THEN COALESCE(completed_at, NOW())
                  ELSE completed_at
                END,
                last_updated_at = NOW()
            WHERE id = ${instanceId} AND user_id = ${user.id}
              AND (
                ${nextStatus} IS NULL OR status = ${nextStatus} OR
                (status = 'active' AND ${nextStatus} IN ('paused', 'completed', 'abandoned')) OR
                (status = 'paused' AND ${nextStatus} IN ('active', 'completed', 'abandoned'))
              )
            RETURNING *
          ), updated_session AS (
            UPDATE sessions s
            SET last_performed_at = updated_instance.completed_at, updated_at = NOW()
            FROM updated_instance
            WHERE updated_instance.status = 'completed'
              AND s.id = updated_instance.session_id
              AND s.user_id = ${user.id}
            RETURNING s.id
          )
          SELECT * FROM updated_instance
        `
        if (!updated) return errorResponse('Séance en cours non trouvée ou transition invalide', 404)
        return jsonResponse({ data: updated, error: null })
      }
    }

    if (pathname === '/api/workout-instance-sets' && req.method === 'POST') {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)
      const body = await readJson(req)
      const workoutInstanceId = body.workout_instance_id
      const sessionExerciseId = body.session_exercise_id
      if (typeof workoutInstanceId !== 'string' || !UUID_PATTERN.test(workoutInstanceId) ||
          typeof sessionExerciseId !== 'string' || !UUID_PATTERN.test(sessionExerciseId)) {
        return errorResponse('Instance ou exercice requis.')
      }
      const setNumber = integerInput(body.set_number, 1, 1, 10000)!
      const plannedReps = integerInput(body.planned_reps, 0, 0, 100000)!
      const completedReps = integerInput(body.completed_reps, 0, 0, 100000)!
      const completedAt = dateInput(body.completed_at, new Date().toISOString())!

      const [instance] = await sql`
        SELECT id, session_id FROM workout_instances WHERE id = ${workoutInstanceId} AND user_id = ${user.id}
      `
      if (!instance) return errorResponse('Séance en cours non trouvée', 404)

      const exercises = await sql`
        SELECT se.id, se.session_id
        FROM session_exercises se
        JOIN sessions s ON s.id = se.session_id
        WHERE se.id = ${sessionExerciseId} AND s.user_id = ${user.id}
      `
      if (exercises.length === 0) return errorResponse('Exercice non trouvé', 404)
      if (instance.session_id && exercises[0].session_id !== instance.session_id) {
        return errorResponse('L’exercice ne correspond pas à la séance en cours.', 400)
      }

      const [created] = await sql`
        INSERT INTO workout_instance_sets (
          workout_instance_id, session_exercise_id, set_number, planned_reps, completed_reps, completed_at
        ) VALUES (
          ${workoutInstanceId}, ${sessionExerciseId}, ${setNumber},
          ${plannedReps}, ${completedReps}, ${completedAt}
        )
        ON CONFLICT (workout_instance_id, session_exercise_id, set_number)
        DO UPDATE SET completed_reps = EXCLUDED.completed_reps, completed_at = EXCLUDED.completed_at
        RETURNING *
      `
      return jsonResponse({ data: created, error: null }, 201)
    }

    // 11. Suppression de compte avec réauthentification par mot de passe.
    if ((pathname === '/api/delete-account' || pathname === '/api/auth/delete-account') && req.method === 'POST') {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)
      const body = await readJson(req)
      const password = typeof body.password === 'string' ? body.password : ''
      if (!password) return errorResponse('Mot de passe actuel requis.', 400)
      const users = await sql`SELECT password_hash FROM users WHERE id = ${user.id}`
      if (users.length !== 1 || !verifyPassword(password, users[0].password_hash)) {
        return errorResponse('Mot de passe incorrect. La suppression a été annulée.', 403)
      }
      const deleted = await sql`DELETE FROM users WHERE id = ${user.id} RETURNING id`
      if (deleted.length !== 1) return errorResponse('Compte introuvable.', 404)
      return jsonResponse({
        data: { success: true, message: 'Compte supprimé avec succès' },
        success: true,
        error: null,
      }, 200, clearSessionCookies())
    }

    // 12. Export de données paginé et borné.
    if (pathname === '/api/export' && req.method === 'GET') {
      const user = await getAuthUser(req, sql)
      if (!user) return errorResponse('Non authentifié', 401)
      const exportLimit = parseLimit(url.searchParams.get('limit'), 100, 100)
      const parsedOffset = Number.parseInt(url.searchParams.get('offset') || '0', 10)
      const offset = Number.isFinite(parsedOffset) ? Math.max(0, Math.min(parsedOffset, 100000)) : 0

      const [profile] = await sql`SELECT * FROM profiles WHERE id = ${user.id}`
      const sessions = await sql`
        SELECT * FROM sessions WHERE user_id = ${user.id}
        ORDER BY created_at DESC LIMIT ${exportLimit + 1} OFFSET ${offset}
      `
      const hasMore = sessions.length > exportLimit
      const selectedSessions = sessions.slice(0, exportLimit)
      const sessionIds = selectedSessions.map((session: any) => session.id)
      const exerciseLimit = 5000
      const setLimit = 10000

      let exercises: any[] = []
      let sets: any[] = []
      if (sessionIds.length > 0) {
        exercises = await sql`
          SELECT * FROM session_exercises
          WHERE session_id = ANY(${sessionIds}) ORDER BY order_index ASC LIMIT ${exerciseLimit}
        `
        const exIds = exercises.map((exercise: any) => exercise.id)
        if (exIds.length > 0) {
          sets = await sql`
            SELECT * FROM sets
            WHERE user_id = ${user.id}
              AND (session_exercise_id = ANY(${exIds}) OR exercise_id = ANY(${exIds}))
            LIMIT ${setLimit}
          `
        }
      }

      const fullSessions = selectedSessions.map((session: any) => ({
        ...session,
        session_exercises: exercises
          .filter((exercise: any) => exercise.session_id === session.id)
          .map((exercise: any) => ({
            ...exercise,
            sets: sets.filter((set: any) => set.session_exercise_id === exercise.id || set.exercise_id === exercise.id),
          })),
      }))

      return jsonResponse({
        data: {
          profile: profile || null,
          sessions: fullSessions,
          pagination: {
            limit: exportLimit,
            offset,
            hasMore,
            exercisesTruncated: exercises.length === exerciseLimit,
            setsTruncated: sets.length === setLimit,
          },
        },
        error: null,
      })
    }

    return errorResponse(`Route inconnue: ${pathname}`, 404)
  } catch (error: any) {
    const status = Number.isInteger(error?.status) ? error.status : 500
    if (status >= 500) console.error('API Error (statut 500)')
    return errorResponse(status === 500 ? 'Erreur interne du serveur' : error.message, status)
  }
}

export const config: Config = {
  path: '/api/*',
}
