import { useState, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { supabase } from '../lib/supabase'
import { setRestNotificationsEnabled } from '../lib/notificationPreferences'
import { Moon, Sun, Monitor, Bell, Download, Trash2, User, Save, Edit3 } from 'lucide-react'

export default function Settings() {
  const { user, signOut } = useAuth()
  const { theme, setTheme } = useTheme()
  const [notificationsEnabled, setNotificationsEnabled] = useState(false)
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>('default')
  const [userProfile, setUserProfile] = useState<{first_name?: string, last_name?: string, preferences?: { rest_notifications?: boolean }} | null>(null)
  const [isEditingProfile, setIsEditingProfile] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    // Check notification permission
    if ('Notification' in window) {
      setNotificationPermission(Notification.permission)
      setNotificationsEnabled(Notification.permission === 'granted')
    }

    // Load user profile
    loadUserProfile()
  }, [])

  const loadUserProfile = async () => {
    if (!user) return

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('first_name, last_name')
        .eq('id', user.id)
        .single()

      if (error) throw error
      const preference = data.preferences?.rest_notifications
      const enabled = preference === undefined
        ? ('Notification' in window && Notification.permission === 'granted')
        : preference

      setUserProfile(data)
      setFirstName(data.first_name || '')
      setLastName(data.last_name || '')
      setNotificationsEnabled(enabled)
      setRestNotificationsEnabled(enabled)
    } catch (error) {
      console.error('Error loading profile:', error)
    }
  }

  const updateProfile = async () => {
    if (!user) return

    setLoading(true)
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          first_name: firstName.trim(),
          last_name: lastName.trim()
        })
        .eq('id', user.id)

      if (error) throw error

      setUserProfile({ first_name: firstName.trim(), last_name: lastName.trim() })
      setIsEditingProfile(false)
      alert('Profil mis à jour avec succès !')
    } catch (error) {
      console.error('Error updating profile:', error)
      alert('Erreur lors de la mise à jour du profil')
    } finally {
      setLoading(false)
    }
  }

  const saveNotificationPreference = async (enabled: boolean) => {
    if (!user) return

    const preferences = {
      ...(userProfile?.preferences || {}),
      rest_notifications: enabled,
    }
    const { error } = await supabase
      .from('profiles')
      .update({ preferences })
      .eq('id', user.id)

    if (error) throw error
    setUserProfile(current => current ? { ...current, preferences } : current)
    setNotificationsEnabled(enabled)
    setRestNotificationsEnabled(enabled)
  }

  const toggleNotifications = async () => {
    if (!('Notification' in window)) {
      alert('Les notifications ne sont pas prises en charge par ce navigateur.')
      return
    }

    try {
      if (notificationsEnabled) {
        await saveNotificationPreference(false)
        return
      }

      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission
      setNotificationPermission(permission)
      if (permission === 'granted') await saveNotificationPreference(true)
    } catch (error) {
      console.error('Unable to update notification preference:', error)
      alert('La préférence de notification n’a pas pu être enregistrée.')
    }
  }

  const exportData = async () => {
    if (!user) return

    setLoading(true)
    try {
      // Fetch all user data
      const [profileData, sessionsData] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).single(),
        supabase.from('sessions').select(`
          *,
          session_exercises (
            *,
            sets (*)
          )
        `).eq('user_id', user.id).order('created_at', { ascending: false })
      ])

      if (profileData.error || sessionsData.error) {
        throw new Error(profileData.error?.message || sessionsData.error?.message || 'Erreur lors de la récupération des données')
      }

      // Prepare export data
      const exportObject = {
        export_info: {
          app: 'FitTrack',
          version: '1.0.0',
          exported_at: new Date().toISOString(),
          user_id: user.id
        },
        profile: profileData.data,
        sessions: sessionsData.data || [],
        statistics: {
          total_sessions: sessionsData.data?.length || 0,
          total_exercises: sessionsData.data?.reduce((acc: number, session: any) =>
            acc + (session.session_exercises?.length || 0), 0) || 0,
          total_sets: sessionsData.data?.reduce((acc: number, session: any) =>
            acc + (session.session_exercises?.reduce((setAcc: number, exercise: any) =>
              setAcc + (exercise.sets?.length || 0), 0) || 0), 0) || 0
        }
      }

      // Create and download file
      const dataStr = JSON.stringify(exportObject, null, 2)
      const dataBlob = new Blob([dataStr], { type: 'application/json' })
      
      const link = document.createElement('a')
      link.href = URL.createObjectURL(dataBlob)
      link.download = `fittrack-export-${new Date().toISOString().split('T')[0]}.json`
      
      // Trigger download
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      
      // Clean up
      URL.revokeObjectURL(link.href)
      
      alert('Vos données ont été exportées avec succès !')
      
    } catch (error) {
      console.error('Error exporting data:', error)
      alert('Erreur lors de l\'export des données. Veuillez réessayer.')
    } finally {
      setLoading(false)
    }
  }

  const deleteAccount = async () => {
    const confirmText = 'SUPPRIMER'
    const userInput = window.prompt(
      `⚠️ ATTENTION: Cette action est irréversible !\n\nToutes vos données (séances, exercices, historique) seront définitivement supprimées.\n\nPour confirmer, tapez "${confirmText}" ci-dessous:`
    )

    if (userInput !== confirmText) {
      if (userInput !== null) {
        alert('Suppression annulée. Le texte de confirmation ne correspond pas.')
      }
      return
    }

    if (!user) return
    const password = window.prompt(
      'Pour protéger ce compte, saisissez votre mot de passe actuel pour confirmer la suppression définitive.'
    )
    if (!password) return

    setLoading(true)
    try {
      const { data, error } = await supabase.auth.deleteAccount(password)
      if (error) throw error
      if (!data?.success) throw new Error(data?.error || 'La suppression du compte a échoué.')

      alert('Votre compte et toutes vos données ont été supprimés avec succès.')
      try {
        await signOut()
      } catch (signOutError) {
        console.error('Erreur lors du nettoyage local après suppression:', signOutError)
      }
    } catch (error: any) {
      console.error('Erreur lors de la suppression du compte:', error)
      alert(`Erreur lors de la suppression du compte: ${error.message || 'erreur inconnue'}. Veuillez réessayer.`)
    } finally {
      setLoading(false)
    }
  }

  const handleSignOut = async () => {
    try {
      await signOut()
    } catch (error) {
      console.error('Error signing out:', error)
    }
  }

  const themeOptions = [
    { value: 'light', label: 'Clair', icon: Sun },
    { value: 'dark', label: 'Sombre', icon: Moon },
    { value: 'system', label: 'Système', icon: Monitor },
  ]

  return (
    <div className="max-w-md mx-auto p-4 space-y-6">
      <h1 className="text-2xl font-black text-white">
        Paramètres
      </h1>

      {/* Profile Section */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-white flex items-center space-x-2">
            <User size={20} className="text-[#ffcf00]" />
            <span>Profil</span>
          </h2>
          <button
            onClick={() => setIsEditingProfile(!isEditingProfile)}
            className="text-[#ffcf00] hover:text-[#ffd924] p-2 hover:bg-[#ffcf00]/10 rounded-xl transition-colors"
          >
            <Edit3 size={18} />
          </button>
        </div>

        {isEditingProfile ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">
                  Prénom
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="input-field"
                  placeholder="Jean"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">
                  Nom
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="input-field"
                  placeholder="Dupont"
                />
              </div>
            </div>
            <div className="flex space-x-3">
              <button
                onClick={updateProfile}
                disabled={loading}
                className="btn-primary flex-1 flex items-center justify-center space-x-2"
              >
                <Save size={18} />
                <span>{loading ? 'Sauvegarde...' : 'Sauvegarder'}</span>
              </button>
              <button
                onClick={() => {
                  setIsEditingProfile(false)
                  setFirstName(userProfile?.first_name || '')
                  setLastName(userProfile?.last_name || '')
                }}
                className="btn-secondary"
              >
                Annuler
              </button>
            </div>
          </div>
        ) : (
          <div className="text-gray-300 space-y-1">
            <p><span className="text-gray-400">Email :</span> {user?.email}</p>
            <p><span className="text-gray-400">Nom :</span> {userProfile?.first_name || 'Non défini'} {userProfile?.last_name || ''}</p>
          </div>
        )}
      </div>

      {/* Theme Section */}
      <div className="card">
        <h2 className="text-lg font-bold text-white mb-4">
          Thème
        </h2>
        <div className="grid grid-cols-3 gap-3">
          {themeOptions.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              onClick={() => setTheme(value as any)}
              className={`flex flex-col items-center p-3 rounded-xl border-2 transition-all ${
                theme === value
                  ? 'border-[#ffcf00] bg-[#ffcf00]/15 text-[#ffcf00] font-bold shadow-sm'
                  : 'border-white/10 hover:border-white/20 text-gray-400'
              }`}
            >
              <Icon size={24} className="mb-2" />
              <span className="text-sm font-medium">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Notifications Section */}
      <div className="card">
        <h2 className="text-lg font-bold text-white mb-4 flex items-center space-x-2">
          <Bell size={20} className="text-[#ffcf00]" />
          <span>Notifications</span>
        </h2>
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-gray-300">
              Notifications de repos
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={notificationsEnabled}
              aria-label="Activer ou désactiver les notifications de repos"
              onClick={toggleNotifications}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                notificationsEnabled
                  ? 'bg-[#ffcf00]'
                  : 'bg-gray-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white dark:bg-[#141319] transition-transform ${
                  notificationsEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
          {notificationPermission === 'denied' && (
            <p className="text-sm text-[#f03654]">
              Les notifications sont bloquées. Activez-les dans les paramètres de votre navigateur.
            </p>
          )}
        </div>
      </div>

      {/* Data Section */}
      <div className="card">
        <h2 className="text-lg font-bold text-white mb-4">
          Données
        </h2>
        <div className="space-y-3">
          <button
            onClick={exportData}
            className="w-full flex items-center justify-center space-x-2 bg-[#ffcf00]/15 hover:bg-[#ffcf00]/25 text-[#ffcf00] border border-[#ffcf00]/30 py-3 px-4 rounded-xl font-bold transition-colors"
          >
            <Download size={18} />
            <span>Exporter mes données</span>
          </button>
          <button
            onClick={deleteAccount}
            className="w-full flex items-center justify-center space-x-2 bg-[#f03654]/15 hover:bg-[#f03654]/25 text-[#f03654] border border-[#f03654]/30 py-3 px-4 rounded-xl font-bold transition-colors"
          >
            <Trash2 size={18} />
            <span>Supprimer mon compte</span>
          </button>
        </div>
      </div>

      {/* Sign Out */}
      <button
        onClick={handleSignOut}
        className="w-full bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-900 dark:text-gray-100 font-medium py-3 px-6 rounded-xl transition-colors"
      >
        Se déconnecter
      </button>
    </div>
  )
}
