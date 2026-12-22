import { useState } from 'react'
import { X, User, Check } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

interface NameSetupModalProps {
  isOpen: boolean
  onClose: () => void
  onComplete: (firstName: string, lastName: string) => void
}

export default function NameSetupModal({ isOpen, onClose, onComplete }: NameSetupModalProps) {
  const { user } = useAuth()
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [loading, setLoading] = useState(false)

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || (!firstName.trim() && !lastName.trim())) return

    setLoading(true)
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          first_name: firstName.trim() || null,
          last_name: lastName.trim() || null
        })
        .eq('id', user.id)

      if (error) throw error

      onComplete(firstName.trim(), lastName.trim())
      onClose()
    } catch (error) {
      console.error('Error updating profile:', error)
      alert('Erreur lors de la sauvegarde du nom')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fade-in">
      <div className="card w-full max-w-md p-6 sm:p-7 border border-white/10 shadow-2xl relative">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-[#ffcf00]/15 border border-[#ffcf00]/30 flex items-center justify-center text-[#ffcf00]">
              <User size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                Personnalise ton profil
              </h2>
              <p className="text-xs text-gray-400">
                Comment souhaites-tu qu'on t'appelle ?
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-gray-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                Prénom
              </label>
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="input-field"
                placeholder="Alex"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                Nom
              </label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="input-field"
                placeholder="R."
              />
            </div>
          </div>

          <div className="flex items-center space-x-3 pt-3">
            <button
              type="submit"
              disabled={loading || (!firstName.trim() && !lastName.trim())}
              className="btn-primary flex-1 flex items-center justify-center space-x-2 py-3 text-sm disabled:opacity-50"
            >
              <span>{loading ? 'Enregistrement...' : 'Enregistrer'}</span>
              {!loading && <Check size={16} />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary py-3 text-sm"
            >
              Plus tard
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
