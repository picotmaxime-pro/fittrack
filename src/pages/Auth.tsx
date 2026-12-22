import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import CodeInput from '../components/CodeInput'
import { Eye, EyeOff, ArrowRight, ArrowLeft, Mail, RefreshCw } from 'lucide-react'

export default function Auth() {
  const { user, signIn, signUp, resetPassword } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin')
  const [mobileStep, setMobileStep] = useState<'welcome' | 'form'>('welcome')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  // État pour l'écran "vérifiez votre email"
  const [emailSent, setEmailSent] = useState<'verification' | 'reset' | null>(null)
  const [resendLoading, setResendLoading] = useState(false)
  const [resendMessage, setResendMessage] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [verificationError, setVerificationError] = useState('')
  const [verifyingCode, setVerifyingCode] = useState(false)

  if (user) {
    return <Navigate to="/" replace />
  }

  const handleVerifyCode = async (event: React.FormEvent) => {
    event.preventDefault()
    setVerificationError('')
    const cleanCode = verificationCode.trim()
    if (!/^[a-f0-9]{64}$/i.test(cleanCode)) {
      setVerificationError('Saisis le code complet reçu par e-mail.')
      return
    }

    setVerifyingCode(true)
    const { error } = await supabase.auth.verifyEmail(cleanCode)
    if (error) {
      setVerificationError(error.message || 'Code invalide ou expiré. Demande un nouveau code.')
      setVerifyingCode(false)
      return
    }
    window.location.href = '/'
  }

  const handleResendVerification = async () => {
    setResendLoading(true)
    setResendMessage('')
    setVerificationError('')
    setVerificationCode('')
    try {
      const { data, error } = await supabase.auth.resendVerification(email)
      if (error) {
        setResendMessage(error.message || 'Erreur lors du renvoi. Réessaie plus tard.')
      } else {
        setResendMessage(data?.message || 'Si un compte non vérifié existe, consulte ta boîte mail ou réessaie plus tard.')
      }
    } catch {
      setResendMessage('Erreur lors du renvoi. Réessayez.')
    } finally {
      setResendLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')

    try {
      if (mode === 'signin') {
        const { error } = await signIn(email, password)
        if (error) {
          // Si l'email n'est pas vérifié, proposer de renvoyer
          if ((error as any)?.status === 403) {
            setEmailSent('verification')
          }
          throw error
        }
      } else if (mode === 'signup') {
        const { data, error } = await signUp(email, password) as any
        if (error) throw error
        // L'API retourne requiresEmailVerification = true
        if (data?.requiresEmailVerification) {
          setEmailSent('verification')
        } else {
          setMessage('Compte créé avec succès !')
        }
      } else if (mode === 'reset') {
        const { error } = await resetPassword(email)
        if (error) throw error
        setEmailSent('reset')
      }
    } catch (err: any) {
      if (!emailSent) {
        setError(err.message || 'Une erreur est survenue.')
      }
    } finally {
      setLoading(false)
    }
  }

  // ─── Écran intermédiaire : email de vérification / reset envoyé ────────────
  const renderEmailSentScreen = () => (
    <div className="flex flex-col items-center text-center space-y-5 py-4">
      <div className="w-16 h-16 rounded-2xl bg-[#ffcf00]/10 border border-[#ffcf00]/20 flex items-center justify-center">
        {emailSent === 'verification'
          ? <Mail size={28} className="text-[#ffcf00]" />
          : <Mail size={28} className="text-[#ffcf00]" />
        }
      </div>
      <div>
        <h2 className="text-lg font-extrabold text-white mb-1">
          {emailSent === 'verification' ? 'Vérifiez votre email' : 'Code envoyé !'}
        </h2>
        <p className="text-xs text-gray-400 leading-relaxed max-w-xs mx-auto">
          {emailSent === 'verification'
            ? <>Ouvre le lien sécurisé reçu ou saisis le code ci-dessous. Il est à usage unique.</>
            : <>Si un compte existe pour <span className="text-white font-semibold">{email}</span>, une tentative d’envoi a été effectuée. Consulte ta boîte mail ou réessaie plus tard.</>
          }
        </p>
      </div>

      {emailSent === 'verification' && (
        <form onSubmit={handleVerifyCode} className="w-full space-y-3 text-left">
          <CodeInput
            id="auth-verification-code"
            label="Code de vérification"
            value={verificationCode}
            onChange={setVerificationCode}
            disabled={verifyingCode}
          />
          {verificationError && (
            <p className="text-xs text-red-400">{verificationError}</p>
          )}
          <button
            type="submit"
            disabled={verifyingCode}
            className="w-full py-3 px-4 rounded-xl font-black text-sm text-[#141319] bg-[#ffcf00] hover:bg-[#ffd924] transition-colors disabled:opacity-50"
          >
            {verifyingCode ? 'Vérification…' : 'Vérifier mon adresse e-mail'}
          </button>
        </form>
      )}

      {emailSent === 'reset' && (
        <Link
          to="/reset-password"
          className="w-full py-3 px-4 rounded-xl font-bold text-xs text-[#ffcf00] bg-[#ffcf00]/10 border border-[#ffcf00]/20 hover:bg-[#ffcf00]/20 transition-colors"
        >
          Saisir mon code de réinitialisation
        </Link>
      )}

      {emailSent === 'verification' && (
        <div className="w-full space-y-2">
          {resendMessage && (
            <p className="text-xs text-[#ffcf00] font-semibold">{resendMessage}</p>
          )}
          <button
            type="button"
            onClick={handleResendVerification}
            disabled={resendLoading}
            className="w-full py-3 px-4 rounded-xl font-bold text-xs text-gray-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] transition-all duration-200 flex items-center justify-center space-x-2 disabled:opacity-50"
          >
            <RefreshCw size={13} className={resendLoading ? 'animate-spin' : ''} />
            <span>{resendLoading ? 'Envoi...' : 'Renvoyer le code de confirmation'}</span>
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          setEmailSent(null)
          setMode('signin')
          setError('')
          setVerificationCode('')
          setVerificationError('')
        }}
        className="text-xs text-gray-500 hover:text-gray-300 underline transition-colors"
      >
        Retour à la connexion
      </button>
    </div>
  )

  // Formulaire d'authentification brut & pro
  const renderFormContent = (isMobile = false) => (
    <div>
      {/* Bouton retour sur mobile si l'on est dans le formulaire */}
      {isMobile && (
        <button
          type="button"
          onClick={() => setMobileStep('welcome')}
          className="mb-3 inline-flex items-center space-x-1.5 text-xs text-gray-400 hover:text-white transition-colors"
        >
          <ArrowLeft size={14} />
          <span>Retour</span>
        </button>
      )}

      {/* En-tête / Titre */}
      <div className="text-left mb-6">
        {!isMobile && (
          <>
            <div className="flex items-center space-x-3.5 mb-6">
              <img
                src="/logo/main-logo.jpg"
                alt="FitTrack Logo"
                className="w-14 h-14 rounded-2xl object-cover shadow-lg border-2 border-[#ffcf00]"
              />
              <div>
                <span className="text-3xl font-black tracking-widest text-white block">
                  FITTRACK
                </span>
                <span className="text-[10px] font-black uppercase tracking-widest text-[#ffcf00]">
                  Performance & Musculation
                </span>
              </div>
            </div>

            <div className="mb-6 space-y-1.5">
              <h2 className="text-2xl xl:text-3xl font-black text-white tracking-tight">
                Prêt à vous entraîner ?
              </h2>
              <p className="text-sm text-gray-300 font-medium">
                Suivez vos séries, charges et progrès en toute simplicité.
              </p>
            </div>
          </>
        )}

        <h1 className={`${isMobile ? 'text-xl' : 'text-xl'} font-extrabold tracking-tight text-white`}>
          {mode === 'signin' && 'Connexion'}
          {mode === 'signup' && 'Créer un compte'}
          {mode === 'reset' && 'Réinitialiser le mot de passe'}
        </h1>
        <p className="mt-1 text-xs text-gray-400">
          {mode === 'signin' && 'Accédez à votre tableau de bord et historique de charges.'}
          {mode === 'signup' && 'Enregistrez chaque répétition et suivez votre progression.'}
          {mode === 'reset' && 'Entrez votre email pour recevoir le code de réinitialisation.'}
        </p>
      </div>

      {/* Onglets rapides Connexion / Inscription */}
      {mode !== 'reset' && (
        <div className="flex p-1 rounded-2xl bg-white/[0.04] border border-white/[0.1] mb-5">
          <button
            type="button"
            onClick={() => setMode('signin')}
            className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
              mode === 'signin'
                ? 'bg-[#ffcf00] text-[#141319] shadow-sm'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Se connecter
          </button>
          <button
            type="button"
            onClick={() => setMode('signup')}
            className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
              mode === 'signup'
                ? 'bg-[#ffcf00] text-[#141319] shadow-sm'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            S'inscrire
          </button>
        </div>
      )}

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div>
          <label htmlFor={`email-${isMobile ? 'm' : 'd'}`} className="block text-[11px] font-bold uppercase tracking-wider text-gray-300 mb-1.5">
            Adresse Email
          </label>
          <input
            id={`email-${isMobile ? 'm' : 'd'}`}
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-4 py-3 rounded-xl text-white placeholder-gray-500 bg-white/[0.05] border border-white/[0.14] focus:border-[#ffcf00] focus:bg-white/[0.08] outline-none text-sm transition-all duration-200"
            placeholder="nom@exemple.com"
          />
        </div>

        {mode !== 'reset' && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor={`pwd-${isMobile ? 'm' : 'd'}`} className="block text-[11px] font-bold uppercase tracking-wider text-gray-300">
                Mot de passe
              </label>
              {mode === 'signin' && (
                <button
                  type="button"
                  onClick={() => setMode('reset')}
                  className="text-xs text-[#ffcf00] hover:underline font-semibold"
                >
                  Mot de passe oublié ?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                id={`pwd-${isMobile ? 'm' : 'd'}`}
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 pr-10 rounded-xl text-white placeholder-gray-500 bg-white/[0.05] border border-white/[0.14] focus:border-[#ffcf00] focus:bg-white/[0.08] outline-none text-sm transition-all duration-200"
                placeholder="••••••••"
              />
              <button
                type="button"
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-white transition-colors"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-[#f03654]/15 border-l-4 border-l-[#f03654] border-y border-r border-white/10 text-white text-xs font-semibold">
            {error}
          </div>
        )}

        {message && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border-l-4 border-l-emerald-500 border-y border-r border-white/10 text-white text-xs font-medium">
            {message}
          </div>
        )}

        {/* Bouton Principal : Jaune Athlétique Solide */}
        <button
          type="submit"
          disabled={loading}
          className="w-full py-3.5 px-5 rounded-2xl font-black text-[#141319] bg-[#ffcf00] hover:bg-[#ffd924] active:bg-[#e6ba00] transition-all duration-200 shadow-lg shadow-yellow-500/10 flex items-center justify-center space-x-2 disabled:opacity-50 text-sm mt-1"
        >
          <span>
            {loading ? 'Chargement...' : (
              mode === 'signin' ? 'Se connecter' :
              mode === 'signup' ? 'Créer mon compte' :
              'Envoyer le code'
            )}
          </span>
          {!loading && <ArrowRight size={16} />}
        </button>



        {mode === 'reset' && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => setMode('signin')}
              className="text-xs text-gray-400 hover:text-white underline font-semibold"
            >
              Retour à la connexion
            </button>
          </div>
        )}
      </form>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#1D1C24] text-white">
      {/* ========================================================================= */}
      {/* VERSION DESKTOP / PC (lg et +) : FORMULAIRE INCRUSTÉ SANS CASE/BULLE      */}
      {/* ========================================================================= */}
      <div className="hidden lg:flex h-screen w-full overflow-hidden bg-[#1D1C24]">
        {/* Colonne Gauche : Image nette avec effet coupé / slice */}
        <div className="relative w-[54%] xl:w-[56%] h-full overflow-hidden bg-[#1D1C24]">
          <div
            className="w-full h-full relative"
            style={{
              clipPath: 'polygon(0 0, 100% 0, 88% 100%, 0 100%)',
            }}
          >
            <img
              src="/menu-media/menu.jpg"
              alt="Athlète FitTrack Musculation"
              className="w-full h-full object-cover object-[center_20%]"
            />
          </div>

          {/* Ligne de coupe physique razor-sharp jaune le long de la tranche diagonale */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            preserveAspectRatio="none"
            viewBox="0 0 100 100"
          >
            <line
              x1="100"
              y1="0"
              x2="88"
              y2="100"
              stroke="rgba(255, 207, 0, 0.4)"
              strokeWidth="0.4"
            />
          </svg>
        </div>

        {/* Colonne Droite : Formulaire incrusté directement sur le fond de page (pas de case/bulle, style Hevy) */}
        <div className="w-[46%] xl:w-[44%] h-full flex items-center justify-center p-8 xl:p-14 overflow-y-auto bg-[#1D1C24]">
          <div className="w-full max-w-md py-6">
            {emailSent ? renderEmailSentScreen() : renderFormContent(false)}
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* VERSION MOBILE (< lg) : HERO NET + LIQUID GLASS PARFAITEMENT HARMONISÉ   */}
      {/* ========================================================================= */}
      <div className="lg:hidden relative min-h-[100dvh] flex flex-col justify-between overflow-x-hidden bg-[#1D1C24]">
        {/* L'image prend TOUTE la place en fond, nette, sans flou, centrée sur l'athlète */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
          <img
            src="/menu-media/menu.jpg"
            alt="Entraînement FitTrack"
            className="w-full h-full object-cover object-[center_22%]"
          />
        </div>

        {/* Partie Haute Mobile : Pill Liquid Glass avec exactement la même couleur et matière */}
        <div className="relative z-10 p-4 pt-6">
          <div className="inline-flex items-center space-x-2.5 px-4 py-2 rounded-full liquid-glass border border-white/15 shadow-2xl">
            <img
              src="/logo/main-logo.jpg"
              alt="FitTrack Logo"
              className="w-7 h-7 rounded-lg object-cover border border-[#ffcf00]/40"
            />
            <span className="text-xs font-black tracking-widest text-white">FITTRACK</span>
          </div>
        </div>

        {/* Espace central dégagé : l'athlète et son mouvement sont mis en valeur à 100% */}
        <div className="flex-1 min-h-[120px] pointer-events-none" />

        {/* Partie Basse Mobile : Même liquid-glass que le haut */}
        <div className="relative z-10 w-full p-4 pb-6">
          {mobileStep === 'welcome' ? (
            /* Étape 1 : Choix initial avec boutons simples et épurés */
            <div className="w-full max-w-md mx-auto rounded-3xl p-5 sm:p-6 liquid-glass border border-white/15 shadow-2xl animate-fluid-up space-y-3.5">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-white">
                  Prêt à vous entraîner ?
                </h2>
                <p className="text-xs text-gray-300 mt-0.5 font-medium">
                  Suivez vos séries, charges et progrès en toute simplicité.
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin')
                    setMobileStep('form')
                  }}
                  className="w-full py-3.5 px-5 rounded-2xl font-black text-[#141319] bg-[#ffcf00] hover:bg-[#ffd924] active:bg-[#e6ba00] transition-all duration-200 shadow-lg shadow-yellow-500/10 flex items-center justify-center space-x-2 text-sm"
                >
                  <span>Se connecter</span>
                  <ArrowRight size={16} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode('signup')
                    setMobileStep('form')
                  }}
                  className="w-full py-3 px-5 rounded-2xl font-bold text-gray-200 hover:text-white bg-white/[0.06] hover:bg-white/[0.1] border border-white/15 backdrop-blur-md transition-all duration-200 text-sm"
                >
                  Créer un compte
                </button>


              </div>
            </div>
          ) : (
            /* Étape 2 : Le formulaire apparaît de manière fluide une fois l'option choisie */
            <div className="w-full max-w-md mx-auto rounded-3xl p-5 liquid-glass border border-white/15 shadow-2xl animate-fluid-up">
              {emailSent ? renderEmailSentScreen() : renderFormContent(true)}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
