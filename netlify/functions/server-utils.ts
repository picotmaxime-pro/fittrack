import crypto from 'node:crypto'
import { neon } from '@neondatabase/serverless'

const JWT_SECRET = process.env.JWT_SECRET

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET doit être défini avec au moins 32 caractères aléatoires.')
}

const SESSION_DURATION_SECONDS = 60 * 60 * 24 // 24 heures

export const SESSION_COOKIE = 'fittrack_session'
export const REFRESH_COOKIE = 'fittrack_refresh'
export const CSRF_COOKIE = 'fittrack_csrf'

// Les réponses API restent strictement limited à une origine configurée.
// Les requêtes same-origin n'ont pas besoin d'en-tête Access-Control-Allow-Origin.
export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Headers': 'content-type, x-csrf-token, x-client-info, apikey',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  Vary: 'Origin',
}

const securityHeaders: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

function isLocalHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
}

function configuredOrigin(): string | null {
  const value = process.env.URL || process.env.DEPLOY_URL
  if (!value) return null
  try {
    return new URL(value).origin
  } catch {
    return null
  }
}

function isOriginAllowed(req: Request, origin: string): boolean {
  const localOrigins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173'])
  const configured = configuredOrigin()
  try {
    const requestUrl = new URL(req.url)
    const requestIsLocal = isLocalHostname(requestUrl.hostname)
    if (configured) {
      if (origin === configured) return true
      return requestIsLocal && localOrigins.has(origin)
    }
    return origin === requestUrl.origin || (requestIsLocal && localOrigins.has(origin))
  } catch {
    return false
  }
}

export function getCorsHeaders(req: Request): Record<string, string> {
  const headers = { ...corsHeaders, ...securityHeaders }
  const origin = req.headers.get('origin')
  if (!origin) return headers

  if (isOriginAllowed(req, origin)) headers['Access-Control-Allow-Origin'] = origin
  return headers
}

export function jsonResponse(
  data: any,
  status = 200,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers({
    ...corsHeaders,
    ...securityHeaders,
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  })
  if (extraHeaders) {
    const extra = new Headers(extraHeaders)
    const getSetCookie = (extra as any).getSetCookie?.bind(extra) as (() => string[]) | undefined
    if (getSetCookie) {
      for (const cookie of getSetCookie()) headers.append('Set-Cookie', cookie)
      extra.forEach((value, key) => {
        if (key.toLowerCase() !== 'set-cookie') headers.append(key, value)
      })
    } else {
      extra.forEach((value, key) => headers.append(key, value))
    }
  }
  return new Response(JSON.stringify(data), { status, headers })
}

export function errorResponse(
  message: string,
  status = 400,
  extraHeaders?: HeadersInit,
): Response {
  return jsonResponse({ error: message, success: false }, status, extraHeaders)
}

export function getDb() {
  const connectionString =
    process.env.NETLIFY_DB_URL ||
    process.env.NETLIFY_DATABASE_URL ||
    process.env.DATABASE_URL

  if (!connectionString) {
    throw new Error(
      'Base de données non configurée. Veuillez définir NETLIFY_DB_URL ou DATABASE_URL dans vos variables d’environnement.',
    )
  }

  return neon(connectionString)
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex')
  return `${salt}:${hash}`
}

export function verifyPassword(password: string, combinedHash: string): boolean {
  try {
    const [salt, originalHash] = combinedHash.split(':')
    if (!salt || !originalHash) return false
    const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex')
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(originalHash, 'hex'))
  } catch {
    return false
  }
}

export interface AuthUser {
  id: string
  email: string
  authVersion: number
  iat: number
}

export function signToken(payload: { id: string; email: string; authVersion: number }): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const iat = Math.floor(Date.now() / 1000)
  const exp = iat + SESSION_DURATION_SECONDS
  const body = Buffer.from(JSON.stringify({ ...payload, iat, exp })).toString('base64url')
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url')
  return `${header}.${body}.${sig}`
}

export function verifyToken(token: string): AuthUser | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const [h, b, s] = parts

    const header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8'))
    if (header.alg !== 'HS256' || header.typ !== 'JWT') return null

    const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${h}.${b}`).digest('base64url')
    const actualSignature = Buffer.from(s)
    const expectedSignature = Buffer.from(expected)
    if (
      actualSignature.length !== expectedSignature.length ||
      !crypto.timingSafeEqual(actualSignature, expectedSignature)
    ) {
      return null
    }

    const payload = JSON.parse(Buffer.from(b, 'base64url').toString('utf8'))
    if (
      typeof payload.id !== 'string' ||
      typeof payload.email !== 'string' ||
      !Number.isInteger(payload.authVersion) ||
      !Number.isFinite(payload.iat) ||
      !Number.isFinite(payload.exp)
    ) {
      return null
    }

    const now = Math.floor(Date.now() / 1000)
    if (payload.iat > now + 60 || payload.exp <= payload.iat || payload.exp <= now) {
      return null
    }

    return {
      id: payload.id,
      email: payload.email,
      authVersion: payload.authVersion,
      iat: payload.iat,
    }
  } catch {
    return null
  }
}

export function getCookie(req: Request, name: string): string | null {
  const header = req.headers.get('cookie')
  if (!header) return null
  for (const part of header.split(';')) {
    const separator = part.indexOf('=')
    if (separator < 0) continue
    if (part.slice(0, separator).trim() !== name) continue
    try {
      return decodeURIComponent(part.slice(separator + 1).trim())
    } catch {
      return null
    }
  }
  return null
}

function isSecureRequest(req: Request): boolean {
  const forwardedProtocol = req.headers.get('x-forwarded-proto')
  if (forwardedProtocol) return forwardedProtocol.split(',')[0].trim() === 'https'
  try {
    const requestUrl = new URL(req.url)
    if (isLocalHostname(requestUrl.hostname)) return requestUrl.protocol === 'https:'
    const configured = configuredOrigin()
    if (configured) return new URL(configured).protocol === 'https:'
    return requestUrl.protocol === 'https:'
  } catch {
    return false
  }
}

export function serializeCookie(
  req: Request,
  name: string,
  value: string,
  options: { httpOnly?: boolean; maxAge?: number } = {},
): string {
  const httpOnly = options.httpOnly !== false ? '; HttpOnly' : ''
  const maxAge = options.maxAge !== undefined ? `; Max-Age=${options.maxAge}` : ''
  const secure = isSecureRequest(req) ? '; Secure' : ''
  // Pas de Max-Age pour les cookies de session : ils disparaissent à la fermeture du navigateur.
  return `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Strict${httpOnly}${maxAge}${secure}`
}

export function clearCookie(req: Request, name: string, httpOnly = true): string {
  return serializeCookie(req, name, '', { httpOnly, maxAge: 0 })
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export function hasValidCsrf(req: Request): boolean {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return true

  const origin = req.headers.get('origin')
  if (origin && !isOriginAllowed(req, origin)) return false

  const cookieToken = getCookie(req, CSRF_COOKIE)
  const headerToken = req.headers.get('x-csrf-token')
  return Boolean(cookieToken && headerToken && safeEqual(cookieToken, headerToken))
}

export function csrfResponse(req: Request): Response {
  const existing = getCookie(req, CSRF_COOKIE)
  const token = existing || crypto.randomBytes(32).toString('hex')
  const headers = new Headers()
  headers.append('Set-Cookie', serializeCookie(req, CSRF_COOKIE, token, { httpOnly: false }))
  return jsonResponse({ data: { csrfToken: token }, error: null }, 200, headers)
}

export async function getAuthUser(req: Request, sql?: any): Promise<AuthUser | null> {
  const token = getCookie(req, SESSION_COOKIE)
  if (!token) return null

  const payload = verifyToken(token)
  if (!payload) return null

  const db = sql || getDb()
  const users = await db`
    SELECT id, email, auth_version
    FROM users
    WHERE id = ${payload.id} AND email = ${payload.email} AND email_verified = TRUE
  `

  if (users.length !== 1 || users[0].auth_version !== payload.authVersion) return null

  return {
    id: users[0].id,
    email: users[0].email,
    authVersion: users[0].auth_version,
    iat: payload.iat,
  }
}

export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString('hex')
}

export function hashSecureToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export async function readJson(req: Request, maxBytes = 16 * 1024): Promise<any> {
  const contentLength = Number(req.headers.get('content-length') || 0)
  if (contentLength > maxBytes) {
    const error: any = new Error('Corps de requête trop volumineux.')
    error.status = 413
    throw error
  }
  const text = await req.text()
  if (new TextEncoder().encode(text).length > maxBytes) {
    const error: any = new Error('Corps de requête trop volumineux.')
    error.status = 413
    throw error
  }
  try {
    const value = JSON.parse(text)
    if (!value || typeof value !== 'object') {
      const error: any = new Error('JSON requis.')
      error.status = 400
      throw error
    }
    if (Array.isArray(value) && value.length > 100) {
      const error: any = new Error('Tableau trop volumineux.')
      error.status = 413
      throw error
    }
    return value
  } catch (error: any) {
    if (error.status) throw error
    const parseError: any = new Error('JSON invalide.')
    parseError.status = 400
    throw parseError
  }
}

export function parseLimit(value: string | null, fallback = 100, maximum = 100): number {
  if (!value) return fallback
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(1, Math.min(parsed, maximum))
}

// Limite en mémoire, volontairement simple et sans donnée sensible conservée.
// Netlify peut utiliser plusieurs instances : cette protection applicative complète
// les protections réseau de la plateforme, sans prétendre à une limite globale distribuée.
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>()

export function checkRateLimit(
  req: Request,
  scope: string,
  limit: number,
  windowMs: number,
  additionalKey = '',
): { allowed: boolean; retryAfter: number } {
  const now = Date.now()
  const forwarded = req.headers.get('x-forwarded-for')
  const ip = forwarded?.split(',')[0]?.trim() || 'unknown'
  // Ne jamais conserver d’adresse e-mail ou de jeton en clair dans la mémoire du limiter.
  const normalizedAdditionalKey = additionalKey
    ? crypto.createHash('sha256').update(additionalKey).digest('hex').slice(0, 16)
    : ''
  const key = `${scope}:${ip}:${normalizedAdditionalKey}`
  const existing = rateLimitBuckets.get(key)
  const bucket = !existing || existing.resetAt <= now
    ? { count: 0, resetAt: now + windowMs }
    : existing

  bucket.count += 1
  rateLimitBuckets.set(key, bucket)

  // Nettoyage borné pour éviter une croissance indefinie dans une instance longue.
  if (rateLimitBuckets.size > 5000) {
    for (const [candidate, value] of rateLimitBuckets) {
      if (value.resetAt <= now) rateLimitBuckets.delete(candidate)
    }
  }

  const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
  return { allowed: bucket.count <= limit, retryAfter }
}

export function rateLimitHeaders(retryAfter: number): Record<string, string> {
  return { 'Retry-After': String(retryAfter) }
}

export function getAppUrl(req: Request): string {
  const configured = process.env.URL || process.env.DEPLOY_URL
  if (configured) {
    try {
      const parsed = new URL(configured)
      if (parsed.protocol !== 'https:' && !isLocalHostname(parsed.hostname)) {
        throw new Error('URL de production invalide')
      }
      return parsed.origin
    } catch {
      throw new Error('URL ou DEPLOY_URL doit contenir une URL HTTPS valide.')
    }
  }

  // Le repli sur l'origine de la requête est limité au développement local.
  try {
    const requestUrl = new URL(req.url)
    if (isLocalHostname(requestUrl.hostname)) return requestUrl.origin
  } catch {
    // Erreur générique ci-dessous.
  }
  throw new Error('URL de production non configurée.')
}

// ─── Sessions : cookie HttpOnly + rotation atomique du refresh token ────────

export async function issueAuthSession(
  req: Request,
  user: { id: string; email: string; auth_version: number },
  sql: any,
  oldRefreshToken: string | null,
  requireValidRefresh = false,
): Promise<{ headers: Headers; user: { id: string; email: string } } | null> {
  const newRefreshToken = generateSecureToken()
  const newHash = hashSecureToken(newRefreshToken)
  const oldHash = oldRefreshToken ? hashSecureToken(oldRefreshToken) : null
  let inserted: any[]

  if (oldHash) {
    if (requireValidRefresh) {
      inserted = await sql`
        WITH consumed AS (
          UPDATE auth_refresh_tokens
          SET used = TRUE
          WHERE token_hash = ${oldHash}
            AND user_id = ${user.id}
            AND auth_version = ${user.auth_version}
            AND used = FALSE
            AND expires_at > NOW()
          RETURNING id
        ), inserted AS (
          INSERT INTO auth_refresh_tokens (user_id, token_hash, auth_version, expires_at)
          SELECT ${user.id}, ${newHash}, ${user.auth_version}, NOW() + INTERVAL '7 days'
          WHERE EXISTS (SELECT 1 FROM consumed)
          RETURNING id
        )
        SELECT id FROM inserted
      `
    } else {
      inserted = await sql`
        WITH consumed AS (
          UPDATE auth_refresh_tokens
          SET used = TRUE
          WHERE token_hash = ${oldHash}
            AND user_id = ${user.id}
            AND used = FALSE
          RETURNING id
        ), inserted AS (
          INSERT INTO auth_refresh_tokens (user_id, token_hash, auth_version, expires_at)
          VALUES (${user.id}, ${newHash}, ${user.auth_version}, NOW() + INTERVAL '7 days')
          RETURNING id
        )
        SELECT id FROM inserted
      `
    }
  } else {
    inserted = await sql`
      INSERT INTO auth_refresh_tokens (user_id, token_hash, auth_version, expires_at)
      VALUES (${user.id}, ${newHash}, ${user.auth_version}, NOW() + INTERVAL '7 days')
      RETURNING id
    `
  }

  if (requireValidRefresh && inserted.length === 0) return null

  const accessToken = signToken({
    id: user.id,
    email: user.email,
    authVersion: user.auth_version,
  })
  const headers = new Headers()
  headers.append('Set-Cookie', serializeCookie(req, SESSION_COOKIE, accessToken))
  headers.append('Set-Cookie', serializeCookie(req, REFRESH_COOKIE, newRefreshToken))
  return { headers, user: { id: user.id, email: user.email } }
}

export async function refreshAuthSession(req: Request, sql: any) {
  const oldRefreshToken = getCookie(req, REFRESH_COOKIE)
  if (!oldRefreshToken) return null
  const oldHash = hashSecureToken(oldRefreshToken)
  const users = await sql`
    SELECT u.id, u.email, u.auth_version
    FROM auth_refresh_tokens rt
    JOIN users u ON u.id = rt.user_id
    WHERE rt.token_hash = ${oldHash}
      AND rt.used = FALSE
      AND rt.expires_at > NOW()
      AND rt.auth_version = u.auth_version
      AND u.email_verified = TRUE
  `
  if (users.length !== 1) return null
  return issueAuthSession(req, users[0], sql, oldRefreshToken, true)
}

export async function revokeUserSessions(sql: any, userId: string): Promise<boolean> {
  const rows = await sql`
    WITH revoked AS (
      UPDATE users SET auth_version = auth_version + 1
      WHERE id = ${userId}
      RETURNING id
    ), refresh_revoked AS (
      UPDATE auth_refresh_tokens SET used = TRUE
      WHERE user_id = ${userId} AND used = FALSE
      RETURNING id
    ), verification_revoked AS (
      UPDATE email_verifications SET used = TRUE
      WHERE user_id = ${userId} AND used = FALSE
      RETURNING id
    ), reset_revoked AS (
      UPDATE password_resets SET used = TRUE
      WHERE user_id = ${userId} AND used = FALSE
      RETURNING id
    )
    SELECT id FROM revoked
  `
  return rows.length === 1
}

export async function getSignoutUser(req: Request, sql: any): Promise<AuthUser | null> {
  const accessUser = await getAuthUser(req, sql)
  if (accessUser) return accessUser

  // Même avec un access token expiré, un refresh token encore valide permet
  // de révoquer la session lors d'une nouvelle tentative de déconnexion.
  const refreshToken = getCookie(req, REFRESH_COOKIE)
  if (!refreshToken) return null
  const users = await sql`
    SELECT u.id, u.email, u.auth_version
    FROM auth_refresh_tokens rt
    JOIN users u ON u.id = rt.user_id
    WHERE rt.token_hash = ${hashSecureToken(refreshToken)}
      AND rt.used = FALSE
      AND rt.expires_at > NOW()
      AND rt.auth_version = u.auth_version
  `
  if (users.length !== 1) return null
  return { ...users[0], authVersion: users[0].auth_version, iat: 0 }
}

// ─── Envoi d'emails via l'API transactionnelle Brevo ─────────────────────────

export async function sendEmail(opts: {
  to: string
  subject: string
  html: string
}): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.BREVO_API_KEY
  const senderEmail = process.env.EMAIL_FROM
  if (!apiKey || !senderEmail) {
    console.error('Service email non configuré')
    return { ok: false, error: 'Service email non configuré' }
  }

  const senderName = process.env.EMAIL_FROM_NAME || 'FitTrack'

  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { email: senderEmail, name: senderName },
        to: [{ email: opts.to }],
        subject: opts.subject,
        htmlContent: opts.html,
      }),
    })

    if (!res.ok) {
      console.error(`Échec de l’envoi Brevo (statut ${res.status})`)
      return { ok: false, error: 'Échec du service email' }
    }

    return { ok: true }
  } catch {
    return { ok: false, error: 'Service email indisponible' }
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character)
}

function emailLayout(
  title: string,
  description: string,
  url: string,
  code: string,
  validity: string,
  actionUrl = url,
  actionLabel = 'Ouvrir FitTrack',
  instruction = 'Saisissez le code dans le formulaire FitTrack.',
): string {
  const safeUrl = escapeHtml(url)
  const safeActionUrl = escapeHtml(actionUrl)
  const safeActionLabel = escapeHtml(actionLabel)
  const safeCode = escapeHtml(code)
  let logoUrl = '/logo/main-logo.jpg'
  try {
    logoUrl = `${new URL(url).origin}/logo/main-logo.jpg`
  } catch {
    // L’URL est générée par l’API ; ce repli évite de bloquer un envoi de test.
  }
  const safeLogoUrl = escapeHtml(logoUrl)

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&amp;display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:#1D1C24;font-family:'Plus Jakarta Sans','Segoe UI',Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#1D1C24;padding:32px 16px">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" role="presentation" style="width:100%;max-width:560px;background:#26242F;border-radius:24px;overflow:hidden;border:1px solid rgba(255,255,255,0.14)">
        <tr><td style="background:#1D1C24;padding:28px 32px;text-align:center;border-bottom:1px solid rgba(255,207,0,0.2)">
          <table cellpadding="0" cellspacing="0" role="presentation" style="margin:0 auto">
            <tr>
              <td style="padding-right:14px;vertical-align:middle">
                <img src="${safeLogoUrl}" width="56" height="56" alt="FitTrack" style="display:block;width:56px;height:56px;border:2px solid #ffcf00;border-radius:16px;object-fit:cover">
              </td>
              <td style="vertical-align:middle;text-align:left">
                <span style="font-size:28px;font-weight:800;letter-spacing:4px;color:#ffffff">FITTRACK</span><br>
                <span style="font-size:10px;font-weight:700;letter-spacing:2px;color:#ffcf00;text-transform:uppercase">Performance &amp; Musculation</span>
              </td>
            </tr>
          </table>
        </td></tr>
        <tr><td style="padding:32px 36px">
          <h2 style="color:#ffffff;font-size:24px;font-weight:800;line-height:1.25;margin:0 0 12px">${escapeHtml(title)}</h2>
          <p style="color:#D1D5DB;font-size:14px;line-height:1.6;margin:0 0 24px">${escapeHtml(description)}</p>
          <p style="color:#ffffff;font-size:16px;font-weight:700;letter-spacing:2px;line-height:1.6;text-align:center;word-break:break-all;background:#1D1C24;border:1px solid rgba(255,207,0,0.35);border-radius:16px;padding:18px;margin:0 0 24px;font-family:'Courier New',monospace">${safeCode}</p>
          <div style="text-align:center;margin:0 0 24px">
            <a href="${safeActionUrl}" style="display:inline-block;background:#ffcf00;color:#141319;font-weight:800;font-size:14px;padding:14px 28px;border-radius:16px;text-decoration:none">${safeActionLabel} →</a>
          </div>
          <p style="color:#9CA3AF;font-size:12px;line-height:1.6;margin:0 0 8px">${escapeHtml(instruction)} Ce code est valable <strong style="color:#D1D5DB">${escapeHtml(validity)}</strong> et à usage unique. Ne le partagez avec personne.</p>
          <p style="color:#6B7280;font-size:11px;line-height:1.6;margin:0">Si le bouton ne fonctionne pas, ouvrez <a href="${safeActionUrl}" style="color:#ffcf00">${safeUrl}</a> dans votre navigateur.</p>
        </td></tr>
        <tr><td style="padding:20px 36px;border-top:1px solid rgba(255,255,255,0.06);text-align:center">
          <p style="color:#6B7280;font-size:11px;margin:0">© 2026 FitTrack — Tous droits réservés</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

export function emailVerificationTemplate(url: string, code: string, actionUrl?: string): string {
  return emailLayout(
    'Confirmez votre adresse e-mail',
    'Bienvenue sur FitTrack ! Cliquez sur le bouton ci-dessous pour vérifier automatiquement votre adresse e-mail.',
    url,
    code,
    '24 heures',
    actionUrl,
    'Vérifier mon adresse e-mail',
    'Vous pouvez aussi coller le code dans FitTrack pour finaliser la création de votre compte.',
  )
}

export function passwordResetTemplate(url: string, code: string, actionUrl?: string): string {
  return emailLayout(
    'Réinitialisez votre mot de passe',
    'Vous avez demandé une réinitialisation de votre mot de passe FitTrack. Ouvrez le lien pour choisir un nouveau mot de passe.',
    url,
    code,
    '1 heure',
    actionUrl,
    'Réinitialiser mon mot de passe',
    'Le lien ouvre FitTrack ; votre mot de passe ne sera pas modifié sans votre confirmation.',
  )
}
