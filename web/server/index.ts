import { existsSync } from 'node:fs'
import https from 'node:https'
import path from 'node:path'
import express from 'express'
import { requireAllowedUser } from './auth.ts'
import { config } from './config.ts'
import { allowOnlyIp, getVm, requestStartVm, stopVm } from './gcp-compute.ts'
import { closeOpenSession, monthlySummary, openSession } from './sessions.ts'

const app = express()
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/
// Cloud Run fica atrás de um único proxy do Google: confiar só nele impede forjar X-Forwarded-For.
app.set('trust proxy', 1)
app.use(express.json({ limit: '1kb' }))
app.use('/api', requireAllowedUser)

// O Selkies usa HTTPS com certificado autoassinado: qualquer resposta HTTP (ex.: 401 do basic auth) indica que o serviço subiu.
function probeStream(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = https.get({ host, port, path: '/', rejectUnauthorized: false, timeout: 3000 }, (res) => {
      res.resume()
      resolve(true)
    })
    req.on('timeout', () => {
      req.destroy()
      resolve(false)
    })
    req.on('error', () => resolve(false))
  })
}

app.get('/api/vm/status', async (_req, res) => {
  const vm = await getVm()
  const running = vm.status === 'RUNNING' && Boolean(vm.externalIp)
  const streamUrl = running ? `https://${vm.externalIp}:${config.streamPort}` : null
  const streamReady = running ? await probeStream(vm.externalIp!, config.streamPort) : false
  res.json({ ...vm, streamUrl, streamReady })
})

// Ordem: IPv4 visto pelo Cloud Run; IPv4 informado pelo navegador (quando a conexão é IPv6);
// DEV_PUBLIC_IP (dev local, onde a requisição chega via loopback).
// O firewall só aceita IPv4, pois a VM não tem IPv6.
function resolveClientIpv4(req: express.Request): string | null {
  const ip = req.ip?.replace(/^::ffff:/, '') ?? ''
  if (IPV4.test(ip) && !ip.startsWith('127.')) return ip
  const reported = typeof req.body?.clientIpv4 === 'string' ? req.body.clientIpv4 : ''
  if (IPV4.test(reported)) return reported
  return IPV4.test(config.devPublicIp) ? config.devPublicIp : null
}

app.post('/api/vm/start', async (req, res) => {
  const clientIp = resolveClientIpv4(req)
  if (!clientIp) {
    res.status(400).json({ error: 'Não foi possível identificar seu IPv4 público para liberar o firewall' })
    return
  }
  await allowOnlyIp(clientIp)
  const vm = await requestStartVm()
  await openSession(vm.machineType)
  res.json(vm)
})

app.post('/api/vm/stop', async (_req, res) => {
  const vm = await stopVm()
  await closeOpenSession()
  res.json(vm)
})

app.get('/api/summary', async (_req, res) => {
  res.json(await monthlySummary())
})

// Em produção (imagem Docker) a API também serve o front compilado.
const distDir = path.resolve(import.meta.dirname, '../dist')
if (existsSync(distDir)) {
  app.use(express.static(distDir))
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'))
  })
}

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err)
  res.status(500).json({ error: 'Erro interno ao controlar a VM' })
})

app.listen(config.port, () => {
  console.log(`API ouvindo na porta ${config.port}`)
})
