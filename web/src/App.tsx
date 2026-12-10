import { useEffect, useState } from 'react'
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth'
import { allowedEmail, auth, googleProvider } from './firebase'
import Dashboard from './Dashboard'

function isAllowed(user: User | null): user is User {
  return !!user?.email && user.email === allowedEmail
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return onAuthStateChanged(auth, (current) => {
      setUser(current)
      setReady(true)
    })
  }, [])

  async function login() {
    setError(null)
    try {
      const result = await signInWithPopup(auth, googleProvider)
      if (!isAllowed(result.user)) {
        await signOut(auth)
        setError('Este e-mail não tem permissão de acesso.')
      }
    } catch (err) {
      const code = (err as { code?: string }).code ?? 'desconhecido'
      console.error('Firebase login error:', err)
      setError(`Falha no login (${code}). Tente novamente.`)
    }
  }

  if (!ready) return <p>Carregando...</p>

  if (!isAllowed(user)) {
    return (
      <main>
        <h1>SimCity Cloud</h1>
        <button onClick={login}>Entrar com Google</button>
        {error && <p role="alert">{error}</p>}
      </main>
    )
  }

  return (
    <main>
      <h1>SimCity Cloud</h1>
      <p>Logado como {user?.email}</p>
      <Dashboard user={user} />
      <button onClick={() => signOut(auth)}>Sair</button>
    </main>
  )
}
