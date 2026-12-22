export const REST_NOTIFICATIONS_STORAGE_KEY = 'fittrack_rest_notifications_enabled'

export function areRestNotificationsEnabled() {
  try {
    return localStorage.getItem(REST_NOTIFICATIONS_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function setRestNotificationsEnabled(enabled: boolean) {
  try {
    localStorage.setItem(REST_NOTIFICATIONS_STORAGE_KEY, String(enabled))
  } catch (error) {
    console.warn('Unable to store notification preference:', error)
  }
}
