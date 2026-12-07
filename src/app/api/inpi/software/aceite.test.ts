// Teste de aceite dos registros de software, em ambiente de teste (banco e arquivos em memória).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'
import { bancoEmMemoria } from '@/lib/inpi/testing/banco-em-memoria'
import { buscarSoftware, certificadoDoRegistro, chaveNumeroSoftware, validarSoftware } from '@/lib/inpi/software'

const estado = vi.hoisted(() => ({ banco: null as unknown as ReturnType<typeof import('@/lib/inpi/testing/banco-em-memoria').bancoEmMemoria>, papel: 'advogado', arquivos: new Set<string>() }))

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => estado.banco.cliente }))
vi.mock('@/lib/auth/api-guard', () => ({
  apiGuard: async (papeis: string[]) => (papeis.includes(estado.papel) ? { userId: 'u1', role: estado.papel } : NextResponse.json({ error: 'Sem permissão' }, { status: 403 })),
}))
vi.mock('@/lib/central-arquivos/storage', () => ({
  buildCentralArquivosStoragePath: (p: { originalName: string; folderId: string; prefix: string }) => `${p.prefix}/${p.folderId}/2026/12/07/${crypto.randomUUID()}-${p.originalName}`,
  uploadFileToStorage: async (caminho: string) => { estado.arquivos.add(caminho); return caminho },
  removeFileFromStorage: async (caminho: string) => { estado.arquivos.delete(caminho) },
}))
vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: () => ({ storage: { from: () => ({ createSignedUrl: async (c: string) => ({ data: { signedUrl: `https://arquivos.teste/${c}` }, error: null }) }) } }),
}))

import { POST as criar } from './route'
import { DELETE as excluir, PATCH as editar } from './[id]/route'
import { GET as baixar, POST as anexar } from './[id]/certificado/route'

const json = (metodo: string, corpo: unknown) => new NextRequest('http://teste/api', { method: metodo, body: JSON.stringify(corpo), headers: { 'Content-Type': 'application/json' } })
const comArquivo = (nome: string, conteudo: string) => { const f = new FormData(); f.append('arquivo', new File([conteudo], nome, { type: 'application/pdf' })); return new NextRequest('http://teste/api', { method: 'POST', body: f }) }
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

const AURORA = { titulo: 'Aurora Cápsula', numero_processo: 'BR512026010305-3', status: 'concedido', data_certificado: '2026-11-10' }
const MARCA = { id: '11111111-1111-4111-8111-111111111111', tipo: 'marca', titulo: 'Marca Teste', numero_processo: '900000001', status: 'concedido', data_concessao: '2017-01-10' }

beforeEach(() => { estado.banco = bancoEmMemoria([{ ...MARCA }]); estado.papel = 'advogado'; estado.arquivos.clear() })

describe('aceite: registro de software', () => {
  it('cadastra, aparece na busca, é editado e recebe o certificado, sem entrar nas marcas', async () => {
    const res = await criar(json('POST', AURORA))
    expect(res.status).toBe(201)
    const novo = await res.json()
    expect(novo).toMatchObject({ tipo: 'programa_computador', numero_processo: 'BR512026010305-3', status: 'concedido', data_certificado: '2026-11-10' })
    // nenhuma data é deduzida de outra, e nada que alimente o decênio é preenchido
    expect([novo.data_criacao, novo.data_deposito, novo.data_publicacao, novo.data_concessao]).toEqual([null, null, null, null])

    const softwares = () => estado.banco.linhas.filter(p => p.tipo === 'programa_computador') as never[]
    for (const termo of ['aurora capsula', 'BR512026010305-3', '51 2026 010305-3', '512026010305']) expect(buscarSoftware(softwares(), termo), termo).toHaveLength(1)
    expect(estado.banco.linhas.filter(p => p.tipo !== 'programa_computador').map(p => p.titulo)).toEqual(['Marca Teste'])

    const ed = await editar(json('PATCH', { ...AURORA, titulares: 'Pessoa Física de Teste', versao: '1.0' }), ctx(novo.id))
    expect(ed.status).toBe(200)
    expect(buscarSoftware(softwares(), 'pessoa fisica')).toHaveLength(1)

    const up = await anexar(comArquivo('certificado.pdf', '%PDF-1.7 teste'), ctx(novo.id))
    expect(up.status).toBe(200)
    expect((await up.json()).certificado_nome).toBe('certificado.pdf')
    expect(estado.arquivos.size).toBe(1)
    // substituir guarda o novo e descarta o anterior
    expect((await anexar(comArquivo('segunda-via.pdf', '%PDF-1.7 outra'), ctx(novo.id))).status).toBe(200)
    expect([...estado.arquivos]).toEqual([expect.stringContaining('segunda-via.pdf')])
    const down = await baixar(new NextRequest('http://teste/api'), ctx(novo.id))
    expect(down.status).toBe(307)
    expect(down.headers.get('location')).toContain('inpi-software/')
  })

  it('impede o mesmo processo digitado de outro jeito', async () => {
    await criar(json('POST', AURORA))
    for (const numero of ['BR 51 2026 010305-3', 'br512026010305.3', '512026010305-3']) {
      expect((await criar(json('POST', { ...AURORA, numero_processo: numero }))).status, numero).toBe(409)
    }
  })

  it('recusa o que não é PDF, quem não pode editar e qualquer tentativa de mexer numa marca', async () => {
    const novo = await (await criar(json('POST', AURORA))).json()
    expect((await anexar(comArquivo('foto.pdf', 'GIF89a'), ctx(novo.id))).status).toBe(400)
    expect((await editar(json('PATCH', { ...AURORA, numero_processo: 'BR512026000002-2' }), ctx(MARCA.id))).status).toBe(404)
    expect((await anexar(comArquivo('c.pdf', '%PDF-1'), ctx(MARCA.id))).status).toBe(404)
    estado.papel = 'estagiario'
    expect((await criar(json('POST', { ...AURORA, numero_processo: 'BR512026000001-1' }))).status).toBe(403)
    expect((await excluir(new NextRequest('http://teste/api'), ctx(novo.id))).status).toBe(403)
    estado.papel = 'socio'
    expect((await excluir(new NextRequest('http://teste/api'), ctx(MARCA.id))).status).toBe(404)
    expect(estado.banco.linhas.some(p => p.id === MARCA.id)).toBe(true)
  })

  it('excluir o registro apaga o certificado anexado', async () => {
    const novo = await (await criar(json('POST', AURORA))).json()
    await anexar(comArquivo('c.pdf', '%PDF-1'), ctx(novo.id))
    estado.papel = 'socio'
    expect((await excluir(new NextRequest('http://teste/api'), ctx(novo.id))).status).toBe(204)
    expect(estado.arquivos.size).toBe(0)
  })

  it('não baixa nem apaga arquivo fora da pasta do próprio registro, mesmo com o caminho adulterado', async () => {
    const novo = await (await criar(json('POST', AURORA))).json()
    const outro = '22222222-2222-4222-8222-222222222222'
    const arquivo = `${crypto.randomUUID()}-doc.pdf`
    expect(certificadoDoRegistro(`inpi-software/${novo.id}/2026/12/07/${arquivo}`, novo.id)).toBe(true)
    const adulterados = [
      `inpi-software/${novo.id}/../../reunioes/ata.pdf`, `inpi-software/${novo.id}/2026/12/07/../../../../x.pdf`,
      `inpi-software/${novo.id}/2026/12/07/%2e%2e%2f${arquivo}`, `inpi-software/${outro}/2026/12/07/${arquivo}`, 'reunioes/ata.pdf',
    ]
    estado.papel = 'socio'
    for (const caminho of adulterados) {
      estado.banco.linhas.find(p => p.id === novo.id)!.certificado_path = caminho
      expect((await baixar(new NextRequest('http://teste/api'), ctx(novo.id))).status, caminho).toBe(404)
    }
    estado.arquivos.add('reunioes/ata.pdf')
    await excluir(new NextRequest('http://teste/api'), ctx(novo.id))
    expect(estado.arquivos.has('reunioes/ata.pdf')).toBe(true)
  })

  it('valida só o necessário: datas opcionais, sem máscara de nove dígitos', () => {
    expect(validarSoftware({ titulo: 'X', numero_processo: 'BR512026010305-3' })).toHaveProperty('dados.status', 'em_andamento')
    expect(validarSoftware({ titulo: 'X', numero_processo: 'BR512026010305-3', data_deposito: '2026-02-31' })).toHaveProperty('erro')
    expect(validarSoftware({ titulo: '', numero_processo: 'BR512026010305-3' })).toHaveProperty('erro')
    expect(validarSoftware({ titulo: 'X', numero_processo: 'abc' })).toHaveProperty('erro')
    expect(chaveNumeroSoftware('BR512026010305-3')).toBe('5120260103053')
  })
})
