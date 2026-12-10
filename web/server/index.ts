import express from 'express'
import { requireAllowedUser } from './auth.ts'
import { config } from './config.ts'
import { allowOnlyIp, getVm, startVm, stopVm } from './gcp-compute.ts'

const app = express()
// Cloud Run fica atrás de proxy: o IP do cliente vem em X-Forwarded-For.
app.set('trust proxy', true)
app.use('/api', requireAllowedUser)

app.get('/api/vm/status', async (_req, res) => {
  res.json(await getVm())
})

app.post('/api/vm/start', async (req, res) => {
  const clientIp = req.ip
  if (!clientIp) {
    res.status(400).json({ error: 'Não foi possível identificar o IP do cliente' })
    return
  }
  await allowOnlyIp(clientIp)
  res.json(await startVm())
})

app.post('/api/vm/stop', async (_req, res) => {
  res.json(await stopVm())
})

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err)
  res.status(500).json({ error: 'Erro interno ao controlar a VM' })
})

app.listen(config.port, () => {
  console.log(`API ouvindo na porta ${config.port}`)
})
