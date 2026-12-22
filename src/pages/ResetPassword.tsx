import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CheckCircle, Eye, EyeOff, Lock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import CodeInput from '../components/CodeInput'
import AuthPageShell from '../components/AuthLayout'
import { extractSecureLinkToken } from '../lib/secureLink'

export default function ResetPassword() {
  const navigate = useNavigate()
  const { user, completeSignIn } = useAuth()
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    // Le lien préremplit le code, mais la réinitialisation reste explicite :
    // l’utilisateur doit choisir et confirmer son nouveau mot de passe.
    const token = extractSecureLinkToken()
    if (token) setCode(token)
  }, [])

  useEffect(() => {
    if (success && user) {
      navigate('/', { replace: true })
    }
  }, [success, user, navigate])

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
    const { data, error: resetError } = await supabase.auth.confirmPasswordReset(cleanCode, password)
    if (resetError) {
      setError(resetError.message || 'Code invalide ou expiré. Demandez un nouveau code.')
      setLoading(false)
      return
    }
    if (!data?.user) {
      setError('Le mot de passe a été mis à jour, mais la session est indisponible. Reconnecte-toi.')
      setLoading(false)
      return
    }

    completeSignIn(data.user)
    setSuccess(true)
    setLoading(false)
  }

  return (
    <AuthPageShell
      title={success ? 'Mot de passe mis à jour !' : 'Réinitialiser le mot de passe'}
      description={success
        ? 'Redirection vers votre tableau de bord…'
        : 'Le lien préremplit le code. Choisissez ensuite un nouveau mot de passe pour finaliser.'}
      icon={success
        ? <CheckCircle size={24} className="text-green-400" />
        : <Lock size={22} className="text-[#ffcf00]" />}
    >
      {success ? (
        <div className="rounded-xl px-4 py-3 bg-emerald-500/15 border-l-4 border-l-emerald-500 border-y border-r border-white/10">
          <p className="text-xs text-emerald-300 font-semibold">
            Votre nouveau mot de passe a été enregistré.
          </p>
        </div>
      ) : (
        <>
          <form onSubmit={handleSubmit} className="space-y-4 text-left">
            <CodeInput
              id="reset-code"
              label="Code de réinitialisation"
              value={code}
              onChange={setCode}
              disabled={loading}
              placeholder="Code à 64 caractères"
            />

            <div>
              <label htmlFor="new-password" className="block text-[11px] font-bold uppercase tracking-wider text-gray-300 mb-1.5">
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
                  className="w-full px-4 py-3 pr-10 rounded-xl text-white placeholder-gray-500 bg-white/[0.05] border border-white/[0.14] focus:border-[#ffcf00] focus:bg-white/[0.08] outline-none text-sm transition-all duration-200"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-white transition-colors"
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="confirm-password" className="block text-[11px] font-bold uppercase tracking-wider text-gray-300 mb-1.5">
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
                className="w-full px-4 py-3 rounded-xl text-white placeholder-gray-500 bg-white/[0.05] border border-white/[0.14] focus:border-[#ffcf00] focus:bg-white/[0.08] outline-none text-sm transition-all duration-200"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-[#f03654]/15 border-l-4 border-l-[#f03654] border-y border-r border-white/10 text-white text-xs font-semibold">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-5 rounded-2xl font-black text-[#141319] bg-[#ffcf00] hover:bg-[#ffd924] active:bg-[#e6ba00] transition-all duration-200 shadow-lg shadow-yellow-500/10 flex items-center justify-center space-x-2 disabled:opacity-50 text-sm"
            >
              <span>{loading ? 'Mise à jour…' : 'Définir le nouveau mot de passe'}</span>
              {!loading && <ArrowRight size={16} />}
            </button>
          </form>

          <div className="pt-5 text-center">
            <button
              type="button"
              onClick={() => navigate('/auth')}
              className="text-xs text-gray-400 hover:text-white underline font-semibold transition-colors"
            >
              Retour à la connexion
            </button>
          </div>
        </>
      )}
    </AuthPageShell>
  )
}
