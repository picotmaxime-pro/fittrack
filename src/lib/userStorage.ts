// Les données locales non sensibles sont isolées par compte pour éviter
// qu’un changement de compte expose le cache d’un autre utilisateur.
export function userStorageKey(baseKey: string, userId: string): string {
  return `${baseKey}:${encodeURIComponent(userId)}`
}
