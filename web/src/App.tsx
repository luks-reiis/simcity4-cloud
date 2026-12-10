import { useEffect, useState } from 'react'
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth'
import { allowedEmail, auth, googleProvider } from './firebase'

function isAllowed(user: User | null): boolean {
  return !!user?.email && user.email === allowedEmail
}

interface VmStatusResponse {
  status: string
  externalIp: string | null
  machineType: string
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [vmStatus, setVmStatus] = useState<string | null>(null)

  async function checkVmStatus() {
    if (!user) return
    setVmStatus('Consultando...')
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/vm/status', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as VmStatusResponse
      setVmStatus(`${data.status} (${data.machineType})`)
    } catch (err) {
      console.error('VM status error:', err)
      setVmStatus('Falha ao consultar a VM')
    }
  }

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
      <button onClick={checkVmStatus}>Ver status da VM</button>
      {vmStatus && <p>Status da VM: {vmStatus}</p>}
      <button onClick={() => signOut(auth)}>Sair</button>
    </main>
  )
}
