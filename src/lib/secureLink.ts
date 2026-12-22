// Les clients e-mail peuvent supprimer le fragment (#token=...) ou suivre
// une redirection qui le perd. On accepte donc aussi ?token=..., puis on retire
// immédiatement le jeton de l'URL. Aucun appel API n'est fait ici : la
// consommation du jeton exige toujours une action explicite de l'utilisateur.
export function extractSecureLinkToken(): string | null {
  if (typeof window === 'undefined') return null

  const fragmentToken = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    .get('token')
  const queryToken = new URLSearchParams(window.location.search).get('token')
  const token = (fragmentToken || queryToken)?.trim() || null

  if (window.location.hash || window.location.search) {
    window.history.replaceState({}, '', window.location.pathname)
  }

  return token
}
