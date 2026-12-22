import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CheckCircle, XCircle, Loader2, Mail } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import CodeInput from '../components/CodeInput'
import AuthPageShell from '../components/AuthLayout'
import { extractSecureLinkToken } from '../lib/secureLink'

export default function VerifyEmail() {
  const navigate = useNavigate()
  const { user, completeSignIn } = useAuth()
  const autoSubmitStarted = useRef(false)
  const [code, setCode] = useState('')
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [message, setMessage] = useState('')

  const verify = async (rawCode: string) => {
    const cleanCode = rawCode.trim()
    if (!/^[a-f0-9]{64}$/i.test(cleanCode)) {
      setStatus('error')
      setMessage('Saisissez le code complet reçu par e-mail.')
      return
    }

    setStatus('loading')
    setMessage('')
    const { data, error } = await supabase.auth.verifyEmail(cleanCode)
    if (error) {
      setStatus('error')
      setMessage(error.message || 'Code invalide ou expiré. Demandez un nouveau code.')
      return
    }
    if (!data?.user) {
      setStatus('error')
      setMessage('La vérification a réussi, mais la session est indisponible. Reconnecte-toi.')
      return
    }

    // Conserver l’utilisateur dans le contexte évite un retour à /auth lors du
    // rechargement de la route protégée. La redirection se fait sans rechargement.
    completeSignIn(data.user)
    setStatus('success')
    setMessage('Email vérifié avec succès !')
  }

  useEffect(() => {
    const token = extractSecureLinkToken()
    if (!token || autoSubmitStarted.current) return

    // Un lien cliqué dans l’e-mail valide directement l’adresse. Le POST reste
    // protégé par CSRF et le jeton reste à usage unique, haché et expirant.
    autoSubmitStarted.current = true
    setCode(token)
    void verify(token)
  }, [])

  useEffect(() => {
    if (status === 'success' && user) {
      navigate('/', { replace: true })
    }
  }, [status, user, navigate])

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    void verify(code)
  }

  const isSuccess = status === 'success'
  const icon = status === 'loading' ? (
    <Loader2 size={24} className="text-[#ffcf00] animate-spin" />
  ) : isSuccess ? (
    <CheckCircle size={24} className="text-green-400" />
  ) : status === 'error' ? (
    <XCircle size={24} className="text-red-400" />
  ) : (
    <Mail size={24} className="text-[#ffcf00]" />
  )

  return (
    <AuthPageShell
      title={isSuccess ? 'Email confirmé !' : 'Vérifiez votre adresse e-mail'}
      description={isSuccess
        ? 'Votre adresse est vérifiée. Redirection vers votre tableau de bord…'
        : status === 'loading'
          ? 'Validation automatique depuis votre e-mail en cours…'
          : 'Cliquez sur le lien de votre e-mail pour valider automatiquement, ou collez le code ci-dessous.'}
      icon={icon}
    >
      {isSuccess ? (
        <div className="rounded-xl px-4 py-3 bg-emerald-500/15 border-l-4 border-l-emerald-500 border-y border-r border-white/10">
          <p className="text-xs text-emerald-300 font-semibold">{message}</p>
        </div>
      ) : (
        <>
          <form onSubmit={handleSubmit} className="space-y-4 text-left">
            <CodeInput
              id="verification-code"
              label="Code de vérification"
              value={code}
              onChange={setCode}
              disabled={status === 'loading'}
            />
            {message && (
              <div className={`p-3 rounded-xl border-y border-r border-white/10 text-xs font-semibold border-l-4 ${status === 'error' ? 'bg-[#f03654]/15 border-l-[#f03654] text-white' : 'bg-[#ffcf00]/10 border-l-[#ffcf00] text-[#ffcf00]'}`}>
                {message}
              </div>
            )}
            <button
              type="submit"
              disabled={status === 'loading'}
              className="w-full py-3.5 px-5 rounded-2xl font-black text-[#141319] bg-[#ffcf00] hover:bg-[#ffd924] active:bg-[#e6ba00] transition-all duration-200 shadow-lg shadow-yellow-500/10 flex items-center justify-center space-x-2 disabled:opacity-50 text-sm"
            >
              <span>{status === 'loading' ? 'Vérification…' : 'Vérifier mon adresse e-mail'}</span>
              {status !== 'loading' && <ArrowRight size={16} />}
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
