import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff, CheckCircle, Lock, KeyRound } from 'lucide-react'
import { supabase } from '../lib/supabase'

export default function ResetPassword() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    // Ne jamais conserver un ancien jeton dans l’URL ou le stockage local.
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError('')
    const cleanCode = code.trim()

    if (!/^[a-f0-9]{64}$/i.test(cleanCode)) {
      setError('Saisissez le code complet reçu par e-mail.')
      return
    }
    if (password.length < 8 || password.length > 128) {
      setError('Le mot de passe doit contenir entre 8 et 128 caractères.')
      return
    }
    if (password !== confirm) {
      setError('Les deux mots de passe ne correspondent pas.')
      return
    }

    setLoading(true)
    const { error: resetError } = await supabase.auth.confirmPasswordReset(cleanCode, password)
    if (resetError) {
      setError(resetError.message || 'Code invalide ou expiré. Demandez un nouveau code.')
      setLoading(false)
      return
    }

    setSuccess(true)
    window.setTimeout(() => {
      window.location.href = '/'
    }, 1500)
  }

  return (
    <div className="min-h-screen bg-[#1D1C24] flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#26242F] border border-white/[0.08] rounded-3xl p-8 shadow-2xl space-y-6">
        <div className="flex items-center justify-center space-x-2.5">
          <span className="text-xl font-black tracking-widest text-white">FIT</span>
          <span className="text-xl font-black tracking-widest text-[#ffcf00]">TRACK</span>
        </div>

        {success ? (
          <div className="text-center space-y-4 py-2">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-green-500/10 border border-green-500/20 flex items-center justify-center">
              <CheckCircle size={28} className="text-green-400" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-white mb-1">Mot de passe mis à jour !</h1>
              <p className="text-sm text-gray-400">Redirection vers votre tableau de bord…</p>
            </div>
          </div>
        ) : (
          <>
            <div className="text-center">
              <div className="w-12 h-12 mx-auto rounded-xl bg-[#ffcf00]/10 border border-[#ffcf00]/20 flex items-center justify-center mb-4">
                <Lock size={20} className="text-[#ffcf00]" />
              </div>
              <h1 className="text-xl font-extrabold text-white mb-1">Réinitialiser le mot de passe</h1>
              <p className="text-xs text-gray-400">Saisissez le code reçu par e-mail, puis choisissez un nouveau mot de passe.</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="reset-code" className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Code de réinitialisation
                </label>
                <div className="relative">
                  <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                  <input
                    id="reset-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    required
                    minLength={64}
                    maxLength={64}
                    autoComplete="one-time-code"
                    spellCheck={false}
                    placeholder="Code à 64 caractères"
                    className="w-full bg-white/[0.05] border border-white/[0.1] rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#ffcf00]/50 focus:ring-1 focus:ring-[#ffcf00]/20 transition-all font-mono"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="new-password" className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Nouveau mot de passe
                </label>
                <div className="relative">
                  <input
                    id="new-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    placeholder="Au moins 8 caractères"
                    className="w-full bg-white/[0.05] border border-white/[0.1] rounded-xl px-4 py-3 pr-10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#ffcf00]/50 focus:ring-1 focus:ring-[#ffcf00]/20 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="confirm-password" className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Confirmer le mot de passe
                </label>
                <input
                  id="confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  placeholder="Répétez le mot de passe"
                  className="w-full bg-white/[0.05] border border-white/[0.1] rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#ffcf00]/50 focus:ring-1 focus:ring-[#ffcf00]/20 transition-all"
                />
              </div>

              {error && (
                <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
                  <p className="text-xs text-red-400 font-medium">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 px-5 rounded-2xl font-black text-[#141319] bg-[#ffcf00] hover:bg-[#ffd924] active:bg-[#e6ba00] transition-all duration-200 shadow-lg shadow-yellow-500/10 disabled:opacity-50 text-sm"
              >
                {loading ? 'Mise à jour…' : 'Définir le nouveau mot de passe'}
              </button>
            </form>

            <button
              type="button"
              onClick={() => navigate('/auth')}
              className="w-full text-xs text-gray-500 hover:text-gray-300 transition-colors text-center"
            >
              Retour à la connexion
            </button>
          </>
        )}
      </div>
    </div>
  )
}
