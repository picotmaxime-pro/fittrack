import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react'
import { supabase, User, Session } from '../lib/supabase'

interface AuthContextType {
  user: User | null
  session: Session | null
  loading: boolean
  signUp: (email: string, password: string, firstName?: string, lastName?: string) => Promise<any>
  signIn: (email: string, password: string) => Promise<any>
  signOut: () => Promise<void>
  resetPassword: (email: string) => Promise<any>
  completeSignIn: (user: User) => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const authRevision = useRef(0)

  useEffect(() => {
    // Get initial session without letting a stale response overwrite a newer
    // sign-in (notably when email verification finishes during restoration).
    const initialRevision = authRevision.current
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (authRevision.current !== initialRevision) return
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) {
        ensureProfileExists(session.user)
      }
      setLoading(false)
    }).catch((error) => {
      if (authRevision.current !== initialRevision) return
      console.error('Error restoring session:', error)
      setSession(null)
      setUser(null)
      setLoading(false)
    })

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      authRevision.current += 1
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) {
        ensureProfileExists(session.user)
      }
      setLoading(false)
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [])

  const ensureProfileExists = async (user: User) => {
    try {
      const { error } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', user.id)
        .single()

      if (error && error.code === 'PGRST116') {
        // Profile doesn't exist, create it
        await supabase.from('profiles').insert({
          id: user.id,
          email: user.email || '',
          first_name: null,
          last_name: null
        })
      }
    } catch (error) {
      console.error('Error ensuring profile exists:', error)
    }
  }

  const signUp = async (email: string, password: string, firstName?: string, lastName?: string) => {
    return await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          first_name: firstName?.trim(),
          last_name: lastName?.trim(),
        },
      },
    })
  }

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    return { data, error }
  }

  const signOut = async () => {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }

  const resetPassword = async (email: string) => {
    const { data, error } = await supabase.auth.resetPasswordForEmail(email)
    return { data, error }
  }

  const completeSignIn = (authenticatedUser: User) => {
    authRevision.current += 1
    setSession({ user: authenticatedUser })
    setUser(authenticatedUser)
    setLoading(false)
  }

  const value = {
    user,
    session,
    loading,
    signUp,
    signIn,
    signOut,
    resetPassword,
    completeSignIn,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
