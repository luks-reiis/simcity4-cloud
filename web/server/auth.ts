import type { NextFunction, Request, Response } from 'express'
import { initializeApp, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { config } from './config.ts'

if (getApps().length === 0) {
  initializeApp({ projectId: config.projectId })
}

export async function requireAllowedUser(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token) {
    res.status(401).json({ error: 'Token ausente' })
    return
  }

  try {
    const decoded = await getAuth().verifyIdToken(token)
    if (decoded.email !== config.allowedEmail || decoded.email_verified !== true) {
      res.status(403).json({ error: 'Usuário não autorizado' })
      return
    }
    next()
  } catch {
    res.status(401).json({ error: 'Token inválido' })
  }
}
