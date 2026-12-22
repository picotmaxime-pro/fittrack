// Le fragment (#token=...) n'est pas transmis dans les requêtes HTTP ni dans
// le Referer. On le retire immédiatement de l'URL après l'avoir lu.
// Aucun appel API n'est fait ici : la consommation du jeton exige une action
// explicite de l'utilisateur dans le formulaire.
export function extractSecureLinkToken(): string | null {
  if (typeof window === 'undefined') return null

  const fragment = window.location.hash.replace(/^#/, '')
  const token = new URLSearchParams(fragment).get('token')?.trim() || null

  if (window.location.hash || window.location.search) {
    window.history.replaceState({}, '', window.location.pathname)
  }

  return token
}
