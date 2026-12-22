import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle, XCircle, Loader2, Mail } from 'lucide-react'
import { supabase } from '../lib/supabase'

export default function VerifyEmail() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [message, setMessage] = useState('')

  // Les anciens liens avec paramètres sont nettoyés sans jamais lire leur jeton.
  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  const verify = async (event: React.FormEvent) => {
    event.preventDefault()
    const cleanCode = code.trim()
    if (!/^[a-f0-9]{64}$/i.test(cleanCode)) {
      setStatus('error')
      setMessage('Saisissez le code complet reçu par e-mail.')
      return
    }

    setStatus('loading')
    setMessage('')
    const { error } = await supabase.auth.verifyEmail(cleanCode)
    if (error) {
      setStatus('error')
      setMessage(error.message || 'Code invalide ou expiré. Demandez un nouveau code.')
      return
    }

    setStatus('success')
    setMessage('Email vérifié avec succès !')
    window.setTimeout(() => {
      window.location.href = '/'
    }, 1500)
  }

  return (
    <div className="min-h-screen bg-[#1D1C24] flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#26242F] border border-white/[0.08] rounded-3xl p-8 space-y-6 shadow-2xl">
        <div className="flex items-center justify-center space-x-2.5">
          <span className="text-xl font-black tracking-widest text-white">FIT</span>
          <span className="text-xl font-black tracking-widest text-[#ffcf00]">TRACK</span>
        </div>

        <div className="flex justify-center">
          {status === 'loading' ? (
            <div className="w-16 h-16 rounded-2xl bg-[#ffcf00]/10 border border-[#ffcf00]/20 flex items-center justify-center">
              <Loader2 size={28} className="text-[#ffcf00] animate-spin" />
            </div>
          ) : status === 'success' ? (
            <div className="w-16 h-16 rounded-2xl bg-green-500/10 border border-green-500/20 flex items-center justify-center">
              <CheckCircle size={28} className="text-green-400" />
            </div>
          ) : status === 'error' ? (
            <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
              <XCircle size={28} className="text-red-400" />
            </div>
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-[#ffcf00]/10 border border-[#ffcf00]/20 flex items-center justify-center">
              <Mail size={28} className="text-[#ffcf00]" />
            </div>
          )}
        </div>

        <div className="text-center">
          <h1 className="text-xl font-extrabold text-white mb-2">
            {status === 'success' ? 'Email confirmé !' : 'Vérifiez votre adresse email'}
          </h1>
          <p className="text-sm text-gray-400 leading-relaxed">
            Saisissez le code à 64 caractères reçu par e-mail. Il est valable 24 heures et à usage unique.
          </p>
        </div>

        {status !== 'success' && (
          <form onSubmit={verify} className="space-y-4">
            <div>
              <label htmlFor="verification-code" className="block text-xs font-semibold text-gray-300 mb-1.5">
                Code de vérification
              </label>
              <input
                id="verification-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                required
                minLength={64}
                maxLength={64}
                autoComplete="one-time-code"
                spellCheck={false}
                placeholder="Collez votre code ici"
                className="w-full bg-white/[0.05] border border-white/[0.1] rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#ffcf00]/50 focus:ring-1 focus:ring-[#ffcf00]/20 transition-all font-mono"
              />
            </div>
            {message && (
              <div className={`rounded-xl px-4 py-3 border ${status === 'error' ? 'bg-red-500/10 border-red-500/20' : 'bg-[#ffcf00]/10 border-[#ffcf00]/20'}`}>
                <p className={`text-xs ${status === 'error' ? 'text-red-400' : 'text-[#ffcf00]'}`}>{message}</p>
              </div>
            )}
            <button
              type="submit"
              disabled={status === 'loading'}
              className="w-full py-3 px-5 rounded-2xl font-black text-[#141319] bg-[#ffcf00] hover:bg-[#ffd924] transition-all duration-200 text-sm disabled:opacity-50"
            >
              {status === 'loading' ? 'Vérification…' : 'Vérifier mon email'}
            </button>
          </form>
        )}

        {status === 'success' && <p className="text-center text-xs text-gray-500">Redirection automatique…</p>}
        {status !== 'success' && (
          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="w-full text-xs text-gray-500 hover:text-gray-300 transition-colors text-center"
          >
            Retour à la connexion
          </button>
        )}
      </div>
    </div>
  )
}
