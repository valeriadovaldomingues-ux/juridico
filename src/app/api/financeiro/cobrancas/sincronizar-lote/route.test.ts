import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => { throw new Error('não deve abrir o banco sem autorização') } }))

import { GET, POST } from './route'

const pedido = (auth?: string) => new NextRequest('http://x/api/financeiro/cobrancas/sincronizar-lote', { headers: auth ? { authorization: auth } : {} })

describe('conferência diária dos boletos com o Inter (cron)', () => {
  const antes = process.env.CRON_SECRET
  beforeEach(() => { process.env.CRON_SECRET = 'segredo-do-cron' })
  afterEach(() => { if (antes === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = antes })

  it('o agendador da Vercel chama por GET: sem o segredo certo é recusado, sem tocar no banco', async () => {
    expect((await GET(pedido())).status).toBe(401)
    expect((await GET(pedido('Bearer errado'))).status).toBe(401)
  })

  it('POST segue exigindo o mesmo segredo', async () => {
    expect((await POST(pedido('Bearer errado'))).status).toBe(401)
  })

  it('sem CRON_SECRET configurado a rota fica desligada', async () => {
    delete process.env.CRON_SECRET
    expect((await GET(pedido('Bearer qualquer'))).status).toBe(503)
  })
})
