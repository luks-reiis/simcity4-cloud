import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import { apiFetch, fetchAll, fetchPublicIpv4, type Summary, type VmStatus } from './api'
import './Dashboard.css'

const POLL_MS = 3000
const TIMEOUT_MS = 300_000

const STATUS_LABEL: Record<string, string> = {
  TERMINATED: 'Desligada',
  PROVISIONING: 'Provisionando',
  STAGING: 'Iniciando',
  RUNNING: 'Ligada',
  STOPPING: 'Desligando',
  SUSPENDED: 'Suspensa',
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export default function Dashboard({ user }: { user: User }) {
  const [vm, setVm] = useState<VmStatus | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function apply(data: { vm: VmStatus; summary: Summary }) {
    setVm(data.vm)
    setSummary(data.summary)
    return data.vm
  }

  function refresh() {
    return fetchAll(user).then(apply)
  }

  useEffect(() => {
    let active = true
    fetchAll(user)
      .then((data) => active && apply(data))
      .catch(() => active && setError('Falha ao carregar os dados da VM'))
    return () => {
      active = false
    }
  }, [user])

  async function playNow() {
    setError(null)
    try {
      setBusy('Liberando o firewall e ligando a VM...')
      const clientIpv4 = await fetchPublicIpv4().catch(() => null)
      await apiFetch<VmStatus>(user, '/api/vm/start', 'POST', clientIpv4 ? { clientIpv4 } : undefined)

      const deadline = Date.now() + TIMEOUT_MS
      let status = await refresh()
      while (!(status.status === 'RUNNING' && status.streamReady && status.streamUrl)) {
        if (Date.now() > deadline) throw new Error('O jogo não respondeu a tempo')
        setBusy(
          status.status === 'RUNNING'
            ? 'VM pronta. Aguardando o jogo responder...'
            : `VM em ${STATUS_LABEL[status.status] ?? status.status}. Aguarde...`,
        )
        await sleep(POLL_MS)
        status = await refresh()
      }

      window.open(status.streamUrl!, '_blank')
    } catch (err) {
      console.error('Play error:', err)
      setError(err instanceof Error ? err.message : 'Não foi possível iniciar o jogo.')
    } finally {
      setBusy(null)
      refresh().catch(() => undefined)
    }
  }

  async function shutdown() {
    setError(null)
    setBusy('Desligando a VM...')
    try {
      await apiFetch<VmStatus>(user, '/api/vm/stop', 'POST')
    } catch (err) {
      console.error('Stop error:', err)
      setError(err instanceof Error ? err.message : 'Falha ao desligar a VM')
    } finally {
      setBusy(null)
      refresh().catch(() => undefined)
    }
  }

  const isRunning = vm?.status === 'RUNNING'
  const canPlay = !busy && !isRunning && vm?.status === 'TERMINATED'

  return (
    <section className="dashboard">
      <div className="vm-card">
        <h2>VM do jogo</h2>
        <p>
          Status: <span className={`badge badge-${vm?.status ?? 'loading'}`}>{vm ? STATUS_LABEL[vm.status] ?? vm.status : 'Carregando...'}</span>
          {vm && <span className="muted"> · {vm.machineType}</span>}
        </p>
        <div className="actions">
          <button onClick={playNow} disabled={!canPlay}>Ligar e Jogar</button>
          <button onClick={shutdown} disabled={!!busy || !isRunning} className="secondary">Desligar</button>
        </div>
        {busy && <p className="progress">{busy}</p>}
        {error && <p role="alert" className="error">{error}</p>}
        {isRunning && vm?.streamUrl && (
          <p>Jogo: <a href={vm.streamUrl} target="_blank" rel="noreferrer">{vm.streamUrl}</a></p>
        )}
      </div>

      {summary && (
        <div className="vm-card">
          <h2>Consumo do mês (UTC)</h2>
          <table>
            <tbody>
              <tr><td>Horas jogadas</td><td>{summary.hours.toFixed(2)} h ({summary.sessionCount} sessões)</td></tr>
              <tr><td>VM</td><td>R$ {summary.vmCostBrl.toFixed(2)}</td></tr>
              <tr><td>Disco fixo (30 GB)</td><td>R$ {summary.diskCostBrl.toFixed(2)}</td></tr>
              <tr className="total"><td>Total estimado</td><td>R$ {summary.totalBrl.toFixed(2)}</td></tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
