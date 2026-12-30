'use client'

import { STATUS_EM_ANDAMENTO } from '@/lib/processo-status'
import { useMemo, useState } from 'react'
import {
  AlertCircle,
  Ban,
  Banknote,
  Clipboard,
  Copy,
  Download,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Send,
  ExternalLink,
  Trash2,
  X,
} from 'lucide-react'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import { can } from '@/lib/permissions'
import { createClient } from '@/lib/supabase/client'
import type { UserRole } from '@/types'
import type { Cobranca, CobrancaStatus } from '@/types/cobrancas'
import SearchableCombobox, { type SearchableComboboxOption } from '@/components/ui/SearchableCombobox'
import { fetchClienteOptions } from '@/lib/search/remote'
import PagadorInterModal from './PagadorInterModal'
import { ASSUNTOS_COBRANCA, montarPlano, parseValorBR } from '@/lib/cobrancas-parcelas'
import { emitirEmFila, erroDeLimite, parcelasDoContrato, precisaEmitir } from '@/lib/cobrancas-carne'

interface ClienteOpcao {
  id: string
  nome: string
  cpf_cnpj: string | null
  email: string | null
  tipo_pessoa: string | null
  cep: string | null
  endereco: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
}

interface ProcessoOpcao {
  id: string
  numero_processo: string | null
  titulo: string | null
  cliente_id: string | null
}

interface Props {
  initialCobrancas: Cobranca[]
  clientes: ClienteOpcao[]
  processos: ProcessoOpcao[]
  role: UserRole
}

type TipoCaso = '' | 'isolado' | 'partido'

type ChargeFormValues = {
  cliente_id: string
  processo_id: string
  valor: string
  descricao: string
  data_vencimento?: string
  data_vencimento_inicial?: string
  quantidade_parcelas?: string
  dia_vencimento?: string
  // Só usados no modo "recorrente" (Gerar contrato):
  tipo_caso?: TipoCaso
  percentual_exito?: string
  parcela_extra_dezembro?: boolean
  valor_variavel?: boolean
  valores_mensais?: string[]
  // 13º (só advocacia de partido): em dezembro soma o 13º ao valor do mês. valores_13o[i] = 13º da parcela i (vazio = em dobro).
  incluir_13o?: boolean
  valores_13o?: string[]
}

type PagadorFormValues = {
  cpf_cnpj:    string
  tipo_pessoa: string
  cep:         string
  endereco:    string
  numero:      string
  complemento: string
  bairro:      string
  cidade:      string
  uf:          string
}

type NovoClienteValues = { ativo: boolean; nome: string; email: string }
const emptyNovoCliente: NovoClienteValues = { ativo: false, nome: '', email: '' }

const emptyPagador: PagadorFormValues = {
  cpf_cnpj: '', tipo_pessoa: '', cep: '', endereco: '',
  numero: '', complemento: '', bairro: '', cidade: '', uf: '',
}

function pagadorFromCliente(cliente: ClienteOpcao | undefined): PagadorFormValues {
  return {
    cpf_cnpj:    cliente?.cpf_cnpj    ?? '',
    tipo_pessoa: cliente?.tipo_pessoa ?? '',
    cep:         cliente?.cep         ?? '',
    endereco:    cliente?.endereco    ?? '',
    numero:      cliente?.numero      ?? '',
    complemento: cliente?.complemento ?? '',
    bairro:      cliente?.bairro      ?? '',
    cidade:      cliente?.cidade      ?? '',
    uf:          cliente?.uf          ?? '',
  }
}

const statusCfg: Record<CobrancaStatus, { label: string; chip: string; dot: string }> = {
  rascunho: { label: 'Rascunho', chip: 'bg-zinc-100 text-zinc-700', dot: 'bg-zinc-400' },
  pendente: { label: 'Em aberto', chip: 'bg-amber-50 text-amber-700', dot: 'bg-amber-400' },
  processando: { label: 'Processando', chip: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' },
  emitida: { label: 'Emitida', chip: 'bg-sky-50 text-sky-700', dot: 'bg-sky-400' },
  erro_emissao: { label: 'Erro emissao', chip: 'bg-rose-50 text-rose-700', dot: 'bg-rose-500' },
  vencida: { label: 'Vencida', chip: 'bg-red-50 text-red-700', dot: 'bg-red-500' },
  paga: { label: 'Paga', chip: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  cancelada: { label: 'Cancelada', chip: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400' },
}

const emptyForm = {
  cliente_id: '',
  processo_id: '',
  valor: '',
  data_vencimento: new Date().toISOString().slice(0, 10),
  descricao: '',
}

const emptyRecorrente: ChargeFormValues = {
  cliente_id: '',
  processo_id: '',
  valor: '',
  data_vencimento_inicial: new Date().toISOString().slice(0, 10),
  quantidade_parcelas: '12',
  dia_vencimento: String(new Date().getDate()),
  descricao: '',
  tipo_caso: 'partido',
  percentual_exito: '',
  parcela_extra_dezembro: false,
  valor_variavel: true,
  valores_mensais: [],
  incluir_13o: false,
  valores_13o: [],
}

export default function CobrancasPage({ initialCobrancas, clientes, processos, role }: Props) {
  const [cobrancas, setCobrancas] = useState(initialCobrancas)
  const [selectedId, setSelectedId] = useState(initialCobrancas[0]?.id ?? '')
  const [modal, setModal] = useState<'unica' | 'recorrente' | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [recorrente, setRecorrente] = useState(emptyRecorrente)
  const [pagadorForm, setPagadorForm] = useState<PagadorFormValues>(emptyPagador)
  const [novoCliente, setNovoCliente] = useState<NovoClienteValues>(emptyNovoCliente)
  const [processosExtras, setProcessosExtras] = useState<ProcessoOpcao[]>([])
  const [status, setStatus] = useState('')
  const [clienteId, setClienteId] = useState('')
  const [mes, setMes] = useState('')
  const [busca, setBusca] = useState('')
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [carneFase, setCarneFase] = useState<string | null>(null)
  const [pagadorModalCobranca, setPagadorModalCobranca] = useState<Cobranca | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Cobranca | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [deleteReason, setDeleteReason] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [cancelTarget, setCancelTarget] = useState<Cobranca | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelConfirm, setCancelConfirm] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)

  const podeCriar = can(role, 'financeiro', 'create') || ['administrativo', 'gerente', 'socio'].includes(role)
  const podeExcluir = role === 'socio'
  const selected = cobrancas.find(c => c.id === selectedId) ?? cobrancas[0] ?? null

  const filtradas = useMemo(() => {
    return cobrancas.filter(c => {
      if (status && c.status !== status) return false
      if (clienteId && c.cliente_id !== clienteId) return false
      if (mes && !c.data_vencimento.startsWith(mes)) return false
      const haystack = `${c.descricao} ${c.cliente?.nome ?? ''} ${c.processo?.titulo ?? ''}`.toLowerCase()
      if (busca && !haystack.includes(busca.toLowerCase())) return false
      return true
    })
  }, [cobrancas, status, clienteId, mes, busca])

  const metricas = useMemo(() => {
    const aberto = cobrancas.filter(c => ['pendente', 'processando', 'emitida', 'vencida', 'erro_emissao'].includes(c.status)).reduce((s, c) => s + Number(c.valor), 0)
    const pago = cobrancas.filter(c => c.status === 'paga').reduce((s, c) => s + Number(c.valor_pago ?? (c.pagamento_a_conferir ? 0 : c.valor)), 0)
    const vencidas = cobrancas.filter(c => c.status === 'vencida').length
    return { aberto, pago, vencidas, total: cobrancas.length }
  }, [cobrancas])

  const processosDoCliente = [...processos, ...processosExtras.filter(e => !processos.some(p => p.id === e.id))].filter(p => {
    const cid = modal === 'recorrente' ? recorrente.cliente_id : form.cliente_id
    return !!cid && p.cliente_id === cid
  })

  function abrirModal(tipo: 'unica' | 'recorrente') {
    setForm(emptyForm); setRecorrente(emptyRecorrente); setPagadorForm(emptyPagador); setNovoCliente(emptyNovoCliente); setError(null)
    setModal(tipo)
  }

  /** Alterna entre cobrança única e contrato parcelado (partido / ação isolada) sem perder cliente, processo e descrição. */
  function trocarModalidade(m: 'unica' | 'partido' | 'isolado') {
    const atual = modal === 'unica' ? form : recorrente
    const comum = { cliente_id: atual.cliente_id, processo_id: atual.processo_id, descricao: atual.descricao }
    setError(null)
    if (m === 'unica') {
      setForm(prev => ({ ...prev, ...comum }))
      setModal('unica')
    } else {
      setRecorrente(prev => ({ ...prev, ...comum, tipo_caso: m }))
      setModal('recorrente')
    }
  }

  /** Cliente escolhido na busca (qualquer cliente do cadastro): traz os dados do pagador e os processos dele. */
  async function carregarCliente(id: string) {
    const supabase = createClient()
    const [{ data: cli }, { data: procs }] = await Promise.all([
      supabase.from('clientes').select('id, nome, cpf_cnpj, email, tipo_pessoa, cep, endereco, numero, complemento, bairro, cidade, uf').eq('id', id).maybeSingle(),
      supabase.from('processos').select('id, numero_processo, titulo, cliente_id').eq('cliente_id', id).in('status', [...STATUS_EM_ANDAMENTO]).order('titulo').limit(200),
    ])
    setPagadorForm(pagadorFromCliente((cli ?? undefined) as ClienteOpcao | undefined))
    setProcessosExtras(prev => [...prev, ...((procs ?? []) as ProcessoOpcao[]).filter(n => !prev.some(p => p.id === n.id))])
  }

  /** Guarda os dados do pagador (CPF/CNPJ, endereço...) no cadastro do cliente — e cria o cliente, se for novo.
   *  Devolve o id do cliente a cobrar, ou um erro (a cobrança não é criada sem os dados guardados). */
  async function prepararCliente(clienteSelecionado: string): Promise<{ id: string } | { erro: string }> {
    const supabase = createClient()
    const dados = {
      cpf_cnpj:    pagadorForm.cpf_cnpj.trim()    || null,
      tipo_pessoa: pagadorForm.tipo_pessoa         || null,
      cep:         pagadorForm.cep.trim()         || null,
      endereco:    pagadorForm.endereco.trim()    || null,
      numero:      pagadorForm.numero.trim()      || null,
      complemento: pagadorForm.complemento.trim() || null,
      bairro:      pagadorForm.bairro.trim()      || null,
      cidade:      pagadorForm.cidade.trim()      || null,
      uf:          pagadorForm.uf.trim().toUpperCase() || null,
    }
    const digitos = (dados.cpf_cnpj ?? '').replace(/\D/g, '')
    if (dados.cpf_cnpj && digitos.length !== 11 && digitos.length !== 14) {
      return { erro: 'CPF/CNPJ inválido: informe 11 dígitos (CPF) ou 14 (CNPJ).' }
    }

    if (novoCliente.ativo) {
      const nome = novoCliente.nome.trim()
      if (!nome) return { erro: 'Informe o nome do novo cliente.' }
      if (digitos) {
        const { data: igual } = await supabase.from('clientes').select('id, nome').is('arquivado_em', null).or(`cpf_cnpj.eq.${dados.cpf_cnpj},cpf_cnpj.eq.${digitos}`).limit(1)
        if (igual?.length) return { erro: `Já existe um cliente com este CPF/CNPJ: ${igual[0].nome}. Cancele o "cliente novo" e escolha-o na busca.` }
      }
      const { data: criado, error: erroCriar } = await supabase.from('clientes').insert({
        nome, email: novoCliente.email.trim() || null, tipo_contato: 'cliente', ...dados, tipo_pessoa: dados.tipo_pessoa ?? (digitos.length === 14 ? 'juridica' : 'fisica'),
      }).select('id').single()
      if (erroCriar || !criado) return { erro: `Não consegui cadastrar o cliente: ${erroCriar?.message ?? 'erro'}` }
      return { id: criado.id as string }
    }

    if (!clienteSelecionado) return { erro: 'Escolha o cliente (ou marque "Cliente novo").' }
    if (Object.values(dados).some(Boolean)) {
      const { error: erroAtualizar } = await supabase.from('clientes').update(dados).eq('id', clienteSelecionado)
      if (erroAtualizar) return { erro: `Não consegui guardar os dados do pagador: ${erroAtualizar.message}` }
    }
    return { id: clienteSelecionado }
  }

  async function createSingle() {
    setSaving(true)
    setError(null)
    const cliente = await prepararCliente(form.cliente_id)
    if ('erro' in cliente) { setSaving(false); setError(cliente.erro); return }
    const payload = {
      ...form,
      cliente_id: cliente.id,
      valor: parseValorBR(form.valor) ?? Number.NaN,
      processo_id: form.processo_id || null,
    }
    const res = await fetch('/api/financeiro/cobrancas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) {
      setError(data.error ?? 'Erro ao criar cobranca.')
      return
    }
    setCobrancas(prev => [data, ...prev])
    setSelectedId(data.id)
    setForm(emptyForm)
    setPagadorForm(emptyPagador)
    setNovoCliente(emptyNovoCliente)
    setModal(null)
  }

  async function createRecurring() {
    setSaving(true)
    setError(null)
    const cliente = await prepararCliente(recorrente.cliente_id)
    if ('erro' in cliente) { setSaving(false); setError(cliente.erro); return }
    const quantidade = Number(recorrente.quantidade_parcelas)
    const partido = recorrente.tipo_caso === 'partido'
    // Advocacia de partido: o valor de cada parcela (com 13º, se marcado) sai do mesmo plano que a tela mostra.
    let valoresMensais: number[] | undefined
    if (partido) {
      const plano = montarPlano({
        vencimentoInicial: recorrente.data_vencimento_inicial ?? '',
        quantidade,
        diaVencimento: Number(recorrente.dia_vencimento),
        valorFixo: recorrente.valor,
        valoresMensais: recorrente.valor_variavel ? Array.from({ length: quantidade }, (_, i) => recorrente.valores_mensais?.[i] ?? '') : undefined,
        incluir13: !!recorrente.incluir_13o,
        valores13: recorrente.valores_13o,
      })
      if (plano.invalidas.length) {
        setSaving(false)
        setError(`Preencha o valor de todas as parcelas (mínimo R$ 2,50). Faltam: ${plano.invalidas.slice(0, 12).join(', ')}${plano.invalidas.length > 12 ? '…' : ''}.`)
        return
      }
      valoresMensais = plano.parcelas.map(p => p.valor as number)
    }
    const payload = {
      ...recorrente,
      cliente_id: cliente.id,
      valor: parseValorBR(recorrente.valor) ?? Number.NaN,
      quantidade_parcelas: quantidade,
      dia_vencimento: Number(recorrente.dia_vencimento),
      processo_id: recorrente.processo_id || null,
      tipo_caso: recorrente.tipo_caso || undefined,
      percentual_exito: recorrente.tipo_caso === 'isolado' ? (recorrente.percentual_exito || undefined) : undefined,
      parcela_extra_dezembro: undefined,
      valores_mensais: valoresMensais,
      valor_variavel: undefined,
      incluir_13o: undefined,
      valores_13o: undefined,
    }
    const res = await fetch('/api/financeiro/cobrancas/gerar-recorrentes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) {
      setError(data.error ?? 'Erro ao gerar recorrencia.')
      return
    }
    setCobrancas(prev => [...data, ...prev])
    setSelectedId(data[0]?.id ?? selectedId)
    setRecorrente(emptyRecorrente)
    setPagadorForm(emptyPagador)
    setNovoCliente(emptyNovoCliente)
    setModal(null)
  }

  async function sincronizar(cobranca: Cobranca) {
    setBusyId(cobranca.id)
    setError(null)
    setAviso(null)
    const res = await fetch(`/api/financeiro/cobrancas/${cobranca.id}/sincronizar`, { method: 'POST' })
    const data = await res.json().catch(() => ({}))
    setBusyId(null)
    if (!res.ok) {
      setError(data.error ?? 'Erro ao sincronizar no Inter.')
      return
    }
    setCobrancas(prev => prev.map(c => c.id === data.id ? data : c))
    // Sempre dizer o que o Inter respondeu: antes, se nada mudava, a tela ficava muda e parecia que o clique não fez nada.
    setAviso(
      data.status === 'processando'
        ? 'Atualizado: o Banco Inter ainda está processando esta cobrança (pode levar alguns minutos). Tente de novo daqui a pouco.'
        : data.pagamento_parcial
          ? 'Consulta feita: o Inter registrou um pagamento parcial; o boleto continua em aberto pelo restante.'
          : data.status === 'paga' && data.pagamento_a_conferir
            ? 'Consulta feita: pago no Inter, mas falta valor ou data do banco. Ficou como pagamento pendente de conferência.'
            : data.status === 'paga'
              ? 'Consulta feita: pagamento confirmado pelo Inter. A receita já foi lançada no Financeiro.'
              : `Consulta feita: situação no Inter agora é "${statusCfg[data.status as CobrancaStatus]?.label ?? data.status}".`,
    )
  }

  /** Recarrega as cobranças de um cliente (usado depois da fila, para refletir erros que não voltam como cobrança). */
  async function recarregarCliente(clienteId: string) {
    const res = await fetch(`/api/financeiro/cobrancas?cliente_id=${encodeURIComponent(clienteId)}`)
    if (!res.ok) return
    const lista = (await res.json().catch(() => null)) as Cobranca[] | null
    if (!Array.isArray(lista)) return
    setCobrancas(prev => prev.map(c => lista.find(n => n.id === c.id) ?? c))
  }

  /** Gera, uma a uma e com pausa, todos os boletos pendentes do contrato (o Inter limita pedidos em sequência rápida). */
  async function gerarTodosBoletos(ref: Cobranca) {
    const contrato = parcelasDoContrato(ref, cobrancas)
    if (contrato.ambiguo) { setError('Há dois contratos iguais misturados para este cliente; gere os boletos um a um.'); return }
    const pendentes = contrato.parcelas.filter(precisaEmitir)
    if (!pendentes.length) { setAviso('Todas as parcelas deste contrato já foram enviadas ao Inter.'); return }
    const minutos = Math.max(1, Math.ceil((pendentes.length * 4) / 60))
    if (!window.confirm(`Gerar ${pendentes.length} boleto(s) no Banco Inter para ${ref.cliente?.nome ?? 'este cliente'}?\n\nLeva cerca de ${minutos} minuto(s). Não feche esta página até terminar.`)) return

    setError(null)
    setAviso(null)
    setCarneFase('Iniciando…')
    try {
      const resultado = await emitirEmFila({
        parcelas: contrato.parcelas,
        emitir: async id => {
          const res = await fetch(`/api/financeiro/cobrancas/${id}/emitir-inter`, { method: 'POST' })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) return { ok: false, erro: data.error ?? 'Erro ao emitir no Inter.' }
          setCobrancas(prev => prev.map(c => c.id === data.id ? data : c))
          return { ok: true }
        },
        esperar: ms => new Promise(resolve => setTimeout(resolve, ms)),
        aoProgredir: ({ numero, feitas, total, aguardando429 }) =>
          setCarneFase(aguardando429
            ? `O Inter pediu uma pausa. Aguardando para tentar a parcela ${numero} de novo…`
            : `Gerando o boleto da parcela ${numero} (${feitas + 1} de ${total})…`),
      })

      await recarregarCliente(ref.cliente_id)

      // Boletos recém-enviados costumam ficar "em processamento": uma consulta a cada um já traz o que estiver pronto.
      setCarneFase('Conferindo no Inter…')
      for (const numero of resultado.emitidas) {
        const parcela = contrato.parcelas.find(p => p.parcela_numero === numero)
        if (!parcela) continue
        const res = await fetch(`/api/financeiro/cobrancas/${parcela.id}/sincronizar`, { method: 'POST' })
        const data = await res.json().catch(() => ({}))
        if (res.ok && data?.id) setCobrancas(prev => prev.map(c => c.id === data.id ? data : c))
        await new Promise(resolve => setTimeout(resolve, 1200))
      }

      const extras = resultado.puladasVencidas.length ? ` Puladas por já estarem vencidas: ${resultado.puladasVencidas.join(', ')}.` : ''
      if (resultado.falha) {
        setError(`Parei na parcela ${resultado.falha.numero}: ${resultado.falha.erro}. As anteriores foram geradas. Corrija e clique de novo: só as pendentes serão enviadas.${extras}`)
      } else {
        setAviso(`Boletos enviados ao Inter: ${resultado.emitidas.length}.${extras} Se alguma parcela ainda aparecer "Processando", aguarde alguns minutos e use "Atualizar status no Inter"; depois baixe o carnê.`)
      }
    } finally {
      setCarneFase(null)
    }
  }

  /** Abre o PDF do boleto numa nova aba; se o Inter ainda não liberou, explica em vez de mostrar o erro cru. */
  async function abrirPdfBoleto(c: Cobranca) {
    setError(null)
    setAviso(null)
    const aba = window.open('', '_blank') // abre já, no clique, para o navegador não bloquear
    try {
      const res = await fetch(`/api/financeiro/cobrancas/${c.id}/pdf`)
      if (!res.ok) {
        const dados = await res.json().catch(() => ({}))
        aba?.close()
        setError(
          res.status === 409
            ? 'Esta cobrança ainda não foi enviada ao Inter.'
            : erroDeLimite(dados.error)
            ? 'O Inter está limitando pedidos seguidos (erro 429). Aguarde cerca de 1 minuto e clique de novo.'
            : `O Inter ainda não liberou o PDF deste boleto${c.status === 'processando' ? ' (ele está em processamento)' : ''}. Aguarde alguns minutos, use "Atualizar status no Inter" e tente de novo.${dados.error ? ` (Inter: ${dados.error})` : ''}`,
        )
        return
      }
      const url = URL.createObjectURL(await res.blob())
      if (aba) aba.location.href = url
      else window.open(url, '_blank')
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      aba?.close()
      setError('Não consegui abrir o PDF do boleto. Tente de novo em instantes.')
    }
  }

  /** Baixa o PDF único com todos os boletos do contrato. O servidor só entrega o carnê completo. */
  async function baixarCarne(ref: Cobranca) {
    setError(null)
    setAviso(null)
    setCarneFase('Montando o carnê (juntando os boletos)…')
    try {
      const res = await fetch(`/api/financeiro/cobrancas/${ref.id}/carne`)
      if (!res.ok) {
        const dados = await res.json().catch(() => ({}))
        setError(dados.error ?? 'Não consegui montar o carnê.')
        return
      }
      const blob = await res.blob()
      const nome = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'carne.pdf'
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = nome
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setAviso('Carnê baixado. Confira o arquivo (resumo + um boleto por parcela) antes de enviar ao cliente.')
    } finally {
      setCarneFase(null)
    }
  }

  function mensagemCliente(c: Cobranca) {
    const nome = c.cliente?.nome ?? 'cliente'
    return `Ola, ${nome}. Segue cobranca referente aos honorarios advocaticios do PEDV Advocacia, com vencimento em ${formatDate(c.data_vencimento)}, no valor de ${formatCurrency(Number(c.valor))}. Voce pode pagar por boleto ou Pix pelo QR Code/linha abaixo.\n\nLinha digitavel: ${c.linha_digitavel ?? 'a emitir'}\nPix copia e cola: ${c.pix_copia_cola ?? 'a emitir'}`
  }

  function copy(text: string) {
    navigator.clipboard.writeText(text)
  }

  function openDeleteModal(cobranca: Cobranca) {
    setDeleteTarget(cobranca)
    setDeleteConfirm('')
    setDeleteReason('')
    setError(null)
  }

  function closeDeleteModal() {
    if (deleting) return
    setDeleteTarget(null)
    setDeleteConfirm('')
    setDeleteReason('')
  }

  async function excluirCobranca() {
    if (!deleteTarget || deleteConfirm !== 'EXCLUIR') return
    setDeleting(true)
    setError(null)
    const res = await fetch(`/api/financeiro/cobrancas/${deleteTarget.id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo: deleteReason.trim() || null }),
    })
    const data = await res.json().catch(() => ({}))
    setDeleting(false)

    if (!res.ok) {
      setError(data.error ?? 'Nao foi possivel excluir a cobranca.')
      return
    }

    const nextCobrancas = cobrancas.filter(c => c.id !== deleteTarget.id)
    setCobrancas(nextCobrancas)
    setSelectedId(current => current === deleteTarget.id ? nextCobrancas[0]?.id ?? '' : current)
    closeDeleteModal()
  }

  function openCancelModal(cobranca: Cobranca) {
    setCancelTarget(cobranca); setCancelConfirm(''); setCancelReason(''); setCancelError(null)
  }

  function closeCancelModal() {
    if (cancelling) return
    setCancelTarget(null); setCancelConfirm(''); setCancelReason(''); setCancelError(null)
  }

  async function cancelarCobranca() {
    if (!cancelTarget || cancelConfirm !== 'CANCELAR') return
    setCancelling(true)
    setCancelError(null)
    const res = await fetch(`/api/financeiro/cobrancas/${cancelTarget.id}/cancelar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo: cancelReason.trim() || null }),
    })
    const data = await res.json().catch(() => ({}))
    setCancelling(false)
    if (!res.ok) {
      setCancelError(data.error ?? 'Nao foi possivel cancelar a cobranca.')
      return
    }
    setCobrancas(prev => prev.map(c => c.id === cancelTarget.id ? { ...c, ...data, cliente: c.cliente, processo: c.processo } : c))
    closeCancelModal()
  }

  const deleteBlockReason = selected ? getDeleteBlockReason(selected) : null

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold text-[#0f1923] tracking-tight flex items-center gap-2">
            <Banknote size={21} className="text-[#145A5B]" />
            Boletos
          </h1>
          <p className="text-[13px] text-[#7a8899] mt-0.5">Contas a receber com estrutura para boleto Pix do Banco Inter.</p>
        </div>
        {podeCriar && (
          <div className="flex items-center gap-2">
            <button onClick={() => abrirModal('recorrente')} className="inline-flex items-center gap-2 px-3 py-2 border border-[#d8dee8] text-[#34495e] text-[13px] font-medium rounded-lg hover:bg-[#F7F9F9]">
              <Clipboard size={15} />
              Gerar contrato
            </button>
            <button onClick={() => abrirModal('unica')} className="inline-flex items-center gap-2 px-3 py-2 bg-[#0F3D3E] hover:bg-[#145A5B] text-white text-[13px] font-medium rounded-lg">
              <Plus size={15} />
              Nova cobranca
            </button>
          </div>
        )}
      </div>

      {aviso && (
        <div role="status" className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[13px] text-sky-800">
          <RefreshCw size={16} className="mt-0.5" />
          <span>{aviso}</span>
          <button onClick={() => setAviso(null)} className="ml-auto" aria-label="Fechar aviso"><X size={14} /></button>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
          <AlertCircle size={16} className="mt-0.5" />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-auto"><X size={14} /></button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <Metric label="Em aberto" value={formatCurrency(metricas.aberto)} />
        <Metric label="Recebido" value={formatCurrency(metricas.pago)} />
        <Metric label="Vencidas" value={String(metricas.vencidas)} />
        <Metric label="Total" value={String(metricas.total)} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#e8edf2] bg-white p-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9ca3af]" />
              <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por cliente, processo ou descricao" className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] outline-none focus:ring-2 focus:ring-[#0F3D3E]/15" />
            </div>
            <select value={status} onChange={e => setStatus(e.target.value)} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white">
              <option value="">Todos status</option>
              {Object.entries(statusCfg).map(([key, cfg]) => <option key={key} value={key}>{cfg.label}</option>)}
            </select>
            <select value={clienteId} onChange={e => setClienteId(e.target.value)} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white max-w-[220px]">
              <option value="">Todos clientes</option>
              {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
            <input type="month" value={mes} onChange={e => setMes(e.target.value)} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
          </div>

          <div className="overflow-hidden rounded-lg border border-[#e8edf2] bg-white">
            <table className="w-full text-left">
              <thead className="bg-[#F7F9F9] text-[11px] uppercase tracking-wide text-[#7a8899]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Cliente</th>
                  <th className="px-4 py-3 font-semibold">Vencimento</th>
                  <th className="px-4 py-3 font-semibold">Parcela</th>
                  <th className="px-4 py-3 font-semibold">Valor</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2f5]">
                {filtradas.map(c => (
                  <tr key={c.id} onClick={() => setSelectedId(c.id)} className={cn('cursor-pointer hover:bg-[#F7F9F9]', selected?.id === c.id && 'bg-[#eef7f7]')}>
                    <td className="px-4 py-3">
                      <p className="text-[13px] font-medium text-[#0f1923]">{c.cliente?.nome ?? 'Cliente'}</p>
                      <p className="text-[12px] text-[#7a8899] truncate max-w-[300px]">{c.descricao}</p>
                    </td>
                    <td className="px-4 py-3 text-[13px] text-[#34495e]">{formatDate(c.data_vencimento)}</td>
                    <td className="px-4 py-3 text-[13px] text-[#34495e]">{c.parcela_numero}/{c.parcela_total}</td>
                    <td className="px-4 py-3 text-[13px] font-semibold text-[#0f1923]">{formatCurrency(Number(c.valor))}</td>
                    <td className="px-4 py-3"><StatusChip status={c.status} /></td>
                  </tr>
                ))}
                {filtradas.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[13px] text-[#7a8899]">Nenhuma cobranca encontrada.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="rounded-lg border border-[#e8edf2] bg-white p-4 space-y-4">
          {selected ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[12px] text-[#7a8899]">Detalhes da cobranca</p>
                  <h2 className="text-[16px] font-semibold text-[#0f1923] mt-0.5">{selected.cliente?.nome ?? 'Cliente'}</h2>
                </div>
                <StatusChip status={selected.status} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-[13px]">
                <Info label="Valor" value={formatCurrency(Number(selected.valor))} />
                <Info label="Vencimento" value={formatDate(selected.data_vencimento)} />
                <Info label="Parcela" value={`${selected.parcela_numero}/${selected.parcela_total}`} />
                <Info label="Inter" value={selected.inter_status ?? 'Nao emitida'} />
                <Info label="Solicitacao" value={selected.inter_cobranca_id ?? 'Nao informada'} />
                <Info label="Pago em" value={selected.data_pagamento ? formatDate(selected.data_pagamento) : 'Nao informado'} />
                <Info label="Valor pago" value={selected.valor_pago != null ? formatCurrency(Number(selected.valor_pago)) : 'Nao informado'} />
                <Info label="Forma de pagamento" value={selected.forma_pagamento === 'MARCADO_NO_INTER' ? 'Baixa manual no Inter' : selected.forma_pagamento === 'PIX' ? 'Pix' : selected.forma_pagamento === 'BOLETO' ? 'Boleto' : 'Nao informada'} />
                <Info label="Última consulta ao Inter" value={selected.ultima_consulta_inter_em ? new Date(selected.ultima_consulta_inter_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : 'Ainda não consultado'} />
              </div>

              <div>
                <p className="text-[12px] font-medium text-[#7a8899] mb-1">Descricao</p>
                <p className="text-[13px] text-[#34495e]">{selected.descricao}</p>
              </div>

              <CopyBox label="Linha digitavel" value={selected.linha_digitavel} onCopy={copy} />
              <CopyBox label="Pix copia e cola" value={selected.pix_copia_cola} onCopy={copy} />

              {selected.inter_cobranca_id && (
                <button
                  type="button"
                  onClick={() => abrirPdfBoleto(selected)}
                  disabled={!!carneFase}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#d8dee8] text-[#34495e] text-[13px] font-medium hover:bg-[#F7F9F9] disabled:opacity-60"
                >
                  <ExternalLink size={15} />
                  Abrir PDF do boleto
                </button>
              )}

              {selected.pagamento_parcial && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[12px] text-amber-800">
                  Pagamento parcial: o Inter informou {selected.valor_pago != null ? formatCurrency(Number(selected.valor_pago)) : 'um valor'} de {formatCurrency(Number(selected.valor))}. O boleto continua em aberto pelo restante.
                </div>
              )}
              {selected.pagamento_a_conferir && !selected.pagamento_parcial && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[12px] text-amber-800">
                  Pagamento pendente de conferência: o Inter {selected.forma_pagamento === 'MARCADO_NO_INTER' ? 'registrou uma baixa manual feita dentro do banco' : 'não informou o valor ou a data do pagamento'}. A receita no Financeiro fica pendente até um sócio conferir.
                </div>
              )}
              {selected.ultima_falha_inter && (
                <div className="rounded-lg bg-rose-50 border border-rose-100 px-3 py-2 text-[12px] text-rose-700">
                  A última consulta ao Inter falhou{selected.ultima_falha_inter_em ? ` (${new Date(selected.ultima_falha_inter_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })})` : ''}: {selected.ultima_falha_inter}. O boleto não foi alterado; tente de novo mais tarde.
                </div>
              )}

              {selected.erro_emissao && (
                <div className="rounded-lg bg-rose-50 border border-rose-100 px-3 py-2 text-[12px] text-rose-700">
                  {selected.erro_emissao}
                </div>
              )}

              {selected.status === 'processando' && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
                  A cobranca foi enviada ao Inter e ainda esta em processamento. Use Consultar pagamento no Banco Inter para consultar novamente.
                </div>
              )}

              <div className="grid grid-cols-1 gap-2">
                <button onClick={() => setPagadorModalCobranca(selected)} disabled={busyId === selected.id || selected.status === 'paga'} className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#0F3D3E] text-white text-[13px] font-medium disabled:opacity-60">
                  {busyId === selected.id ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} />}
                  Gerar boleto/Pix no Inter
                </button>
                <button onClick={() => sincronizar(selected)} disabled={busyId === selected.id || !selected.inter_cobranca_id} className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#d8dee8] text-[#34495e] text-[13px] font-medium disabled:opacity-60">
                  <RefreshCw size={15} />
                  Consultar pagamento no Banco Inter
                </button>
                <button onClick={() => copy(mensagemCliente(selected))} className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#d8dee8] text-[#34495e] text-[13px] font-medium">
                  <Send size={15} />
                  Copiar mensagem WhatsApp
                </button>
                {podeExcluir && selected.parcela_total > 1 && (() => {
                  const contrato = parcelasDoContrato(selected, cobrancas)
                  const comBoleto = contrato.parcelas.filter(p => p.inter_cobranca_id).length
                  const aGerar = contrato.parcelas.filter(precisaEmitir).length
                  return (
                    <div className="rounded-lg border border-[#e8edf2] bg-[#F7F9F9] p-3 space-y-2">
                      <p className="text-[12px] font-semibold text-[#34495e]">Carnê do contrato</p>
                      <p className="text-[12px] text-[#5b6776]">
                        {contrato.parcelas.length} de {selected.parcela_total} parcelas · {comBoleto} enviadas ao Inter · {aGerar} a gerar
                        {contrato.ausentes.length > 0 && <span className="text-amber-700"> · faltam (canceladas/não criadas): {contrato.ausentes.join(', ')}</span>}
                      </p>
                      <button
                        onClick={() => gerarTodosBoletos(selected)}
                        disabled={!!carneFase || aGerar === 0 || contrato.ambiguo}
                        className="inline-flex w-full items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#0F3D3E] text-white text-[13px] font-medium disabled:opacity-50"
                      >
                        {carneFase ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} />}
                        Gerar todos os boletos do contrato{aGerar > 0 ? ` (${aGerar})` : ''}
                      </button>
                      <button
                        onClick={() => baixarCarne(selected)}
                        disabled={!!carneFase || contrato.ambiguo}
                        className="inline-flex w-full items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#145A5B]/40 text-[#145A5B] text-[13px] font-medium hover:bg-[#145A5B]/5 disabled:opacity-50"
                      >
                        <Download size={15} />
                        Baixar carnê (PDF único)
                      </button>
                      {carneFase && <p role="status" className="text-[12px] text-[#145A5B]">{carneFase}</p>}
                    </div>
                  )
                })()}
                {podeExcluir && !['paga', 'cancelada'].includes(selected.status) && (
                  <div className="pt-2 border-t border-[#eef2f5]">
                    <button
                      onClick={() => openCancelModal(selected)}
                      disabled={busyId === selected.id}
                      className="inline-flex w-full items-center justify-center gap-2 px-3 py-2 rounded-lg border border-amber-300 text-amber-800 text-[13px] font-medium hover:bg-amber-50 disabled:opacity-60"
                    >
                      <Ban size={15} />
                      Cancelar cobrança{selected.inter_cobranca_id ? ' (e o boleto no Inter)' : ''}
                    </button>
                  </div>
                )}
                {podeExcluir && (
                  <div className="pt-2 border-t border-[#eef2f5]">
                    <button
                      onClick={() => openDeleteModal(selected)}
                      disabled={Boolean(deleteBlockReason) || busyId === selected.id}
                      className="inline-flex w-full items-center justify-center gap-2 px-3 py-2 rounded-lg border border-rose-200 text-rose-700 text-[13px] font-medium hover:bg-rose-50 disabled:opacity-60 disabled:hover:bg-white"
                    >
                      <Trash2 size={15} />
                      Excluir cobrança
                    </button>
                    {deleteBlockReason && (
                      <p className="mt-2 text-[12px] text-[#7a8899]">{deleteBlockReason}</p>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-[13px] text-[#7a8899]">Selecione uma cobranca.</div>
          )}
        </aside>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-lg bg-white shadow-xl border border-[#e8edf2]">
            <div className="px-5 py-4 border-b border-[#eef2f5] flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#0f1923]">{modal === 'unica' ? 'Nova cobrança' : 'Gerar cobranças do contrato'}</h2>
              <button onClick={() => setModal(null)}><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div role="radiogroup" aria-label="Tipo de cobrança" className="grid grid-cols-3 gap-1 rounded-lg bg-[#F1F4F6] p-1 text-[12px] font-medium">
                {([
                  ['unica', 'Cobrança única'],
                  ['partido', 'Advocacia de partido'],
                  ['isolado', 'Ação isolada (êxito)'],
                ] as const).map(([valor, rotulo]) => {
                  const ativo = valor === 'unica' ? modal === 'unica' : modal === 'recorrente' && recorrente.tipo_caso === valor
                  return (
                    <button
                      key={valor}
                      type="button"
                      role="radio"
                      aria-checked={ativo}
                      onClick={() => trocarModalidade(valor)}
                      className={cn('rounded-md px-2 py-2 transition-colors', ativo ? 'bg-white text-[#0F3D3E] shadow-sm' : 'text-[#5b6776] hover:text-[#0f1923]')}
                    >
                      {rotulo}
                    </button>
                  )
                })}
              </div>
              <ChargeForm
                form={modal === 'unica' ? form : recorrente}
                setForm={
                  modal === 'unica'
                    ? setForm as React.Dispatch<React.SetStateAction<ChargeFormValues>>
                    : setRecorrente as React.Dispatch<React.SetStateAction<ChargeFormValues>>
                }
                processos={processosDoCliente}
                recorrente={modal === 'recorrente'}
                pagadorForm={pagadorForm}
                setPagadorForm={setPagadorForm}
                novoCliente={novoCliente}
                setNovoCliente={setNovoCliente}
                onClienteEscolhido={carregarCliente}
              />
              <div className="rounded-lg bg-[#F7F9F9] border border-[#e8edf2] p-3 text-[12px] text-[#5b6776]">
                Revise cliente, valor, vencimento e descricao antes de salvar. Nesta versao, a emissao no Inter e a confirmacao de boleto/Pix acontecem de forma ativa apos a criacao.
              </div>
            </div>
            <div className="px-5 py-4 border-t border-[#eef2f5] flex justify-end gap-2">
              <button onClick={() => setModal(null)} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]">Cancelar</button>
              <button onClick={modal === 'unica' ? createSingle : createRecurring} disabled={saving} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0F3D3E] text-white text-[13px] font-medium disabled:opacity-60">
                {saving && <Loader2 size={15} className="animate-spin" />}
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {pagadorModalCobranca && (
        <PagadorInterModal
          cobranca={pagadorModalCobranca}
          onClose={() => setPagadorModalCobranca(null)}
          onEmitted={(updated) => setCobrancas(prev => prev.map(c => c.id === updated.id ? updated : c))}
        />
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-lg bg-white shadow-xl border border-[#e8edf2]">
            <div className="px-5 py-4 border-b border-[#eef2f5] flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#0f1923]">Cancelar cobrança</h2>
              <button onClick={closeCancelModal} disabled={cancelling}><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
                {cancelTarget.inter_cobranca_id
                  ? 'O boleto e o Pix serão cancelados no Banco Inter e o cliente não poderá mais pagá-los. Só será marcada como cancelada aqui se o banco aceitar.'
                  : 'Esta cobrança ainda não foi emitida no Banco Inter; ela será apenas marcada como cancelada.'}
                {' '}A cobrança fica no histórico.
              </div>
              <div className="grid grid-cols-2 gap-3 text-[13px]">
                <Info label="Cliente" value={cancelTarget.cliente?.nome ?? 'Cliente'} />
                <Info label="Valor" value={formatCurrency(Number(cancelTarget.valor))} />
                <Info label="Vencimento" value={formatDate(cancelTarget.data_vencimento)} />
                <Info label="Status" value={statusCfg[cancelTarget.status]?.label ?? cancelTarget.status} />
              </div>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Motivo do cancelamento (opcional)</span>
                <textarea value={cancelReason} onChange={e => setCancelReason(e.target.value)} rows={3} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] resize-none" />
              </label>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Digite CANCELAR para confirmar</span>
                <input value={cancelConfirm} onChange={e => setCancelConfirm(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
              </label>
              {cancelError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{cancelError}</p>}
            </div>
            <div className="px-5 py-4 border-t border-[#eef2f5] flex justify-end gap-2">
              <button onClick={closeCancelModal} disabled={cancelling} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]">Voltar</button>
              <button onClick={cancelarCobranca} disabled={cancelling || cancelConfirm !== 'CANCELAR'} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-700 text-white text-[13px] font-medium disabled:opacity-60">
                {cancelling ? <Loader2 size={15} className="animate-spin" /> : <Ban size={15} />}
                Cancelar cobrança
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-lg bg-white shadow-xl border border-[#e8edf2]">
            <div className="px-5 py-4 border-b border-[#eef2f5] flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#0f1923]">Excluir cobrança</h2>
              <button onClick={closeDeleteModal} disabled={deleting}><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
                Esta ação não poderá ser desfeita. A cobrança será removida fisicamente após o registro do log de auditoria.
              </div>
              <div className="grid grid-cols-2 gap-3 text-[13px]">
                <Info label="Cliente" value={deleteTarget.cliente?.nome ?? 'Cliente'} />
                <Info label="Valor" value={formatCurrency(Number(deleteTarget.valor))} />
                <Info label="Vencimento" value={formatDate(deleteTarget.data_vencimento)} />
                <Info label="Status" value={statusCfg[deleteTarget.status]?.label ?? deleteTarget.status} />
              </div>
              <div>
                <p className="text-[12px] font-medium text-[#7a8899] mb-1">Descrição</p>
                <p className="text-[13px] text-[#34495e]">{deleteTarget.descricao}</p>
              </div>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Motivo da exclusão (opcional)</span>
                <textarea value={deleteReason} onChange={e => setDeleteReason(e.target.value)} rows={3} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] resize-none" />
              </label>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Digite EXCLUIR para confirmar</span>
                <input value={deleteConfirm} onChange={e => setDeleteConfirm(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
              </label>
            </div>
            <div className="px-5 py-4 border-t border-[#eef2f5] flex justify-end gap-2">
              <button onClick={closeDeleteModal} disabled={deleting} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]">Cancelar</button>
              <button onClick={excluirCobranca} disabled={deleting || deleteConfirm !== 'EXCLUIR'} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-700 text-white text-[13px] font-medium disabled:opacity-60">
                {deleting ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                Excluir cobrança
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function getDeleteBlockReason(cobranca: Cobranca) {
  if (!['rascunho', 'pendente', 'erro_emissao'].includes(cobranca.status)) {
    return 'Esta cobrança não pode ser excluída neste status.'
  }
  if (
    cobranca.inter_cobranca_id ||
    cobranca.nosso_numero ||
    cobranca.linha_digitavel ||
    cobranca.codigo_barras ||
    cobranca.pix_qrcode ||
    cobranca.pix_copia_cola ||
    cobranca.boleto_pdf_url ||
    cobranca.inter_status ||
    cobranca.payload_criacao ||
    cobranca.payload_ultimo_status
  ) {
    return 'Esta cobrança possui indícios de emissão no Banco Inter. Use “Cancelar cobrança” em vez de excluir.'
  }
  return null
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#e8edf2] bg-white p-4">
      <p className="text-[12px] text-[#7a8899]">{label}</p>
      <p className="text-[20px] font-semibold text-[#0f1923] mt-1">{value}</p>
    </div>
  )
}

function StatusChip({ status }: { status: CobrancaStatus }) {
  const cfg = statusCfg[status] ?? statusCfg.pendente
  return (
    <span className={cn('inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium', cfg.chip)}>
      <span className={cn('w-1.5 h-1.5 rounded-full', cfg.dot)} />
      {cfg.label}
    </span>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[#F7F9F9] px-3 py-2">
      <p className="text-[11px] text-[#7a8899]">{label}</p>
      <p className="text-[13px] font-medium text-[#0f1923] truncate">{value}</p>
    </div>
  )
}

function CopyBox({ label, value, onCopy }: { label: string; value: string | null; onCopy: (text: string) => void }) {
  return (
    <div>
      <p className="text-[12px] font-medium text-[#7a8899] mb-1">{label}</p>
      <div className="flex items-center gap-2 rounded-lg border border-[#e8edf2] bg-[#F7F9F9] px-3 py-2">
        <p className="flex-1 min-w-0 truncate text-[12px] text-[#34495e]">{value ?? 'Nao disponivel'}</p>
        <button disabled={!value} onClick={() => value && onCopy(value)} className="p-1.5 rounded-md hover:bg-white disabled:opacity-40" title="Copiar">
          <Copy size={14} />
        </button>
      </div>
    </div>
  )
}

function ChargeForm({
  form,
  setForm,
  processos,
  recorrente,
  pagadorForm,
  setPagadorForm,
  novoCliente,
  setNovoCliente,
  onClienteEscolhido,
}: {
  form: ChargeFormValues
  setForm: React.Dispatch<React.SetStateAction<ChargeFormValues>>
  processos: ProcessoOpcao[]
  recorrente: boolean
  pagadorForm: PagadorFormValues
  setPagadorForm: React.Dispatch<React.SetStateAction<PagadorFormValues>>
  novoCliente: NovoClienteValues
  setNovoCliente: React.Dispatch<React.SetStateAction<NovoClienteValues>>
  onClienteEscolhido: (id: string) => Promise<void>
}) {
  const [clienteOpcao, setClienteOpcao] = useState<SearchableComboboxOption | null>(null)
  const [outroAssunto, setOutroAssunto] = useState(false)
  const [aplicarTodos, setAplicarTodos] = useState('')
  const quantidadeParcelas = Math.max(0, Math.min(120, Math.trunc(Number(form.quantidade_parcelas)) || 0))
  const dataInicialOk = /^\d{4}-\d{2}-\d{2}$/.test(form.data_vencimento_inicial ?? '')
  const plano = recorrente && form.tipo_caso === 'partido' && dataInicialOk
    ? montarPlano({
        vencimentoInicial: form.data_vencimento_inicial as string,
        quantidade: quantidadeParcelas,
        diaVencimento: Math.max(1, Math.min(31, Math.trunc(Number(form.dia_vencimento)) || 1)),
        valorFixo: form.valor,
        valoresMensais: form.valor_variavel ? Array.from({ length: quantidadeParcelas }, (_, i) => form.valores_mensais?.[i] ?? '') : undefined,
        incluir13: !!form.incluir_13o,
        valores13: form.valores_13o,
      })
    : null
  const set = (key: keyof ChargeFormValues, value: string) => setForm(prev => ({ ...prev, [key]: value }))
  const setPagador = (key: keyof PagadorFormValues, value: string) => setPagadorForm(prev => ({ ...prev, [key]: value }))

  function escolherCliente(id: string, opcao: SearchableComboboxOption | null) {
    set('cliente_id', id)
    set('processo_id', '')
    setClienteOpcao(opcao)
    if (id) void onClienteEscolhido(id)
    else setPagadorForm(emptyPagador)
  }

  function alternarNovoCliente(ativo: boolean) {
    setNovoCliente(prev => ({ ...prev, ativo }))
    set('cliente_id', '')
    set('processo_id', '')
    setClienteOpcao(null)
    setPagadorForm(emptyPagador)
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="space-y-1 md:col-span-2">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-medium text-[#34495e]">Cliente</span>
          <button type="button" onClick={() => alternarNovoCliente(!novoCliente.ativo)} className="text-[12px] font-medium text-[#145A5B] hover:underline">
            {novoCliente.ativo ? 'Escolher cliente já cadastrado' : 'Cliente novo? Cadastrar aqui'}
          </button>
        </div>
        {novoCliente.ativo ? (
          <div className="grid grid-cols-2 gap-3">
            <input value={novoCliente.nome} onChange={e => setNovoCliente(prev => ({ ...prev, nome: e.target.value }))} placeholder="Nome completo / razão social" className="col-span-2 px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white" />
            <input value={novoCliente.email} onChange={e => setNovoCliente(prev => ({ ...prev, email: e.target.value }))} placeholder="E-mail (opcional)" className="col-span-2 px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white" />
          </div>
        ) : (
          <SearchableCombobox
            value={form.cliente_id}
            selectedOption={clienteOpcao}
            onChange={escolherCliente}
            loadOptions={async (query) => fetchClienteOptions(query, 10)}
            placeholder="Buscar cliente por nome, CPF/CNPJ…"
            searchPlaceholder="Digite o nome, CPF/CNPJ, telefone ou e-mail"
            helperText="Digite ao menos 2 caracteres."
            emptyText="Digite para buscar clientes."
            noResultsText="Nenhum cliente encontrado. Use “Cliente novo? Cadastrar aqui”."
          />
        )}
      </div>

      {(form.cliente_id || novoCliente.ativo) && (
        <div className="md:col-span-2 rounded-lg border border-[#e8edf2] bg-[#F7F9F9] p-3 space-y-3">
          <p className="text-[12px] font-semibold text-[#34495e]">
            Dados do pagador <span className="font-normal text-[#7a8899]">— necessários pra emitir boleto/Pix no Inter. Ficam guardados no cadastro do cliente.</span>
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="block text-[11px] font-medium text-[#7a8899] mb-1">CPF/CNPJ</span>
              <input value={pagadorForm.cpf_cnpj} onChange={e => setPagador('cpf_cnpj', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white" />
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#7a8899] mb-1">Tipo de pessoa</span>
              <select value={pagadorForm.tipo_pessoa} onChange={e => setPagador('tipo_pessoa', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white">
                <option value="">— Selecione —</option>
                <option value="fisica">Física</option>
                <option value="juridica">Jurídica</option>
              </select>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#7a8899] mb-1">CEP</span>
              <input value={pagadorForm.cep} onChange={e => setPagador('cep', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white" />
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#7a8899] mb-1">UF</span>
              <input value={pagadorForm.uf} onChange={e => setPagador('uf', e.target.value.toUpperCase())} maxLength={2} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white" />
            </div>
            <div className="col-span-2">
              <span className="block text-[11px] font-medium text-[#7a8899] mb-1">Endereço</span>
              <input value={pagadorForm.endereco} onChange={e => setPagador('endereco', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white" />
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#7a8899] mb-1">Número</span>
              <input value={pagadorForm.numero} onChange={e => setPagador('numero', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white" />
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#7a8899] mb-1">Complemento</span>
              <input value={pagadorForm.complemento} onChange={e => setPagador('complemento', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white" />
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#7a8899] mb-1">Bairro</span>
              <input value={pagadorForm.bairro} onChange={e => setPagador('bairro', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white" />
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#7a8899] mb-1">Cidade</span>
              <input value={pagadorForm.cidade} onChange={e => setPagador('cidade', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white" />
            </div>
          </div>
        </div>
      )}
      <label className="space-y-1 md:col-span-2">
        <span className="text-[12px] font-medium text-[#34495e]">Processo vinculado</span>
        <select value={form.processo_id} onChange={e => set('processo_id', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white">
          <option value="">Sem processo</option>
          {processos.map(p => <option key={p.id} value={p.id}>{p.numero_processo ?? p.titulo ?? p.id}</option>)}
        </select>
      </label>
      <label className="space-y-1">
        <span className="text-[12px] font-medium text-[#34495e]">Valor (mínimo R$ 2,50)</span>
        <input
          value={form.valor}
          onChange={e => set('valor', e.target.value)}
          placeholder="1500,00"
          disabled={recorrente && form.tipo_caso === 'partido' && !!form.valor_variavel}
          className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] disabled:bg-[#F7F9F9] disabled:text-[#9aa5b1]"
        />
        {recorrente && form.tipo_caso === 'partido' && form.valor_variavel && (
          <span className="block text-[11px] text-[#7a8899]">Ignorado — use os valores por parcela abaixo.</span>
        )}
      </label>
      <label className="space-y-1">
        <span className="text-[12px] font-medium text-[#34495e]">{recorrente ? 'Vencimento inicial' : 'Vencimento'}</span>
        <input type="date" value={recorrente ? form.data_vencimento_inicial : form.data_vencimento} onChange={e => set(recorrente ? 'data_vencimento_inicial' : 'data_vencimento', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
      </label>
      {recorrente && (
        <>
          <label className="space-y-1">
            <span className="text-[12px] font-medium text-[#34495e]">Quantidade de parcelas</span>
            <input type="number" min="1" max="120" value={form.quantidade_parcelas} onChange={e => set('quantidade_parcelas', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
          </label>
          <label className="space-y-1">
            <span className="text-[12px] font-medium text-[#34495e]">Dia de vencimento</span>
            <input type="number" min="1" max="31" value={form.dia_vencimento} onChange={e => set('dia_vencimento', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
          </label>

          {form.tipo_caso === 'isolado' && (
            <label className="space-y-1 md:col-span-2">
              <span className="text-[12px] font-medium text-[#34495e]">% de êxito</span>
              <input
                value={form.percentual_exito ?? ''}
                onChange={e => set('percentual_exito', e.target.value)}
                placeholder="Ex.: 20%"
                className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]"
              />
            </label>
          )}

          {form.tipo_caso === 'partido' && (
            <div className="md:col-span-2 rounded-lg border border-[#e8edf2] bg-[#F7F9F9] p-3 space-y-3">
              <label className="space-y-1 block">
                <span className="text-[12px] font-medium text-[#34495e]">Valores ao longo do contrato</span>
                <select
                  value={form.valor_variavel ? 'variam' : 'fixo'}
                  onChange={e => setForm(prev => ({ ...prev, valor_variavel: e.target.value === 'variam' }))}
                  className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white"
                >
                  <option value="variam">Valor diferente em cada mês (mês a mês)</option>
                  <option value="fixo">Mesmo valor todos os meses</option>
                </select>
              </label>

              <label className="flex items-start gap-2 text-[13px] text-[#34495e]">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={!!form.incluir_13o}
                  onChange={e => setForm(prev => ({ ...prev, incluir_13o: e.target.checked }))}
                />
                <span>
                  Com 13º (em dezembro)
                  <span className="block text-[11px] text-[#7a8899]">Em cada dezembro, o boleto vem com o valor do mês + o 13º (por padrão, o dobro). Você pode ajustar o 13º abaixo. Desmarcado = dezembro igual aos outros meses.</span>
                </span>
              </label>

              {form.valor_variavel && (
                <div className="flex items-end gap-2">
                  <label className="flex-1 space-y-1">
                    <span className="block text-[11px] font-medium text-[#7a8899]">Preencher todos os meses com o mesmo valor</span>
                    <input value={aplicarTodos} onChange={e => setAplicarTodos(e.target.value)} placeholder="1500,00" className="w-full px-2 py-1.5 rounded-lg border border-[#d8dee8] text-[13px] bg-white" />
                  </label>
                  <button
                    type="button"
                    disabled={parseValorBR(aplicarTodos) === null}
                    onClick={() => setForm(prev => ({ ...prev, valores_mensais: Array.from({ length: quantidadeParcelas }, () => aplicarTodos) }))}
                    className="px-3 py-1.5 rounded-lg border border-[#d8dee8] bg-white text-[12px] font-medium text-[#34495e] hover:bg-[#F7F9F9] disabled:opacity-40"
                  >
                    Aplicar
                  </button>
                </div>
              )}

              {plano && quantidadeParcelas > 0 && (
                <div>
                  <p className="text-[11px] text-[#7a8899] mb-2">
                    {form.valor_variavel ? `Informe o valor de cada uma das ${quantidadeParcelas} parcelas, mês a mês.` : `${quantidadeParcelas} parcelas com o valor do campo "Valor" acima.`}
                  </p>
                  <ul className="max-h-72 overflow-y-auto divide-y divide-[#e8edf2] rounded-lg border border-[#e8edf2] bg-white">
                    {plano.parcelas.map((par, i) => (
                      <li key={par.numero} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                        <span className="w-6 text-[11px] text-[#9aa5b1]">{par.numero}</span>
                        <span className="w-20 text-[13px] font-medium text-[#34495e]">{par.mes}</span>
                        <span className="w-24 text-[11px] text-[#7a8899]">venc. {formatDate(par.vencimento)}</span>
                        {form.valor_variavel ? (
                          <input
                            aria-label={`Valor da parcela ${par.numero} (${par.mes})`}
                            value={form.valores_mensais?.[i] ?? ''}
                            onChange={e => {
                              const next = Array.from({ length: quantidadeParcelas }, (_, k) => form.valores_mensais?.[k] ?? '')
                              next[i] = e.target.value
                              setForm(prev => ({ ...prev, valores_mensais: next }))
                            }}
                            placeholder="0,00"
                            className="w-28 px-2 py-1.5 rounded-lg border border-[#d8dee8] text-[13px]"
                          />
                        ) : (
                          <span className="text-[13px] text-[#34495e]">{par.base !== null ? formatCurrency(par.base) : '—'}</span>
                        )}
                        {form.incluir_13o && par.ehDezembro && (
                          <label className="flex items-center gap-1 text-[11px] text-[#7a8899]">
                            + 13º
                            <input
                              aria-label={`13º de ${par.mes}`}
                              value={form.valores_13o?.[i] ?? ''}
                              onChange={e => {
                                const next = Array.from({ length: quantidadeParcelas }, (_, k) => form.valores_13o?.[k] ?? '')
                                next[i] = e.target.value
                                setForm(prev => ({ ...prev, valores_13o: next }))
                              }}
                              placeholder={par.base !== null ? String(par.base).replace('.', ',') : 'igual ao mês'}
                              className="w-24 px-2 py-1.5 rounded-lg border border-[#d8dee8] text-[13px]"
                            />
                          </label>
                        )}
                        <span className="ml-auto text-[12px] font-semibold text-[#0F3D3E]">{par.valor !== null ? formatCurrency(par.valor) : '—'}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[12px] text-[#34495e]">
                    <strong>Total do contrato: {formatCurrency(plano.total)}</strong> em {quantidadeParcelas} parcela{quantidadeParcelas > 1 ? 's' : ''}
                    {plano.invalidas.length > 0 && <span className="text-amber-700"> · faltam valores (mín. R$ 2,50) nas parcelas: {plano.invalidas.slice(0, 12).join(', ')}{plano.invalidas.length > 12 ? '…' : ''}</span>}
                  </p>
                </div>
              )}
            </div>
          )}
        </>
      )}
      <label className="space-y-1 md:col-span-2">
        <span className="text-[12px] font-medium text-[#34495e]">Do que se trata</span>
        <select
          value={(ASSUNTOS_COBRANCA as readonly string[]).includes(form.descricao) ? form.descricao : (outroAssunto || form.descricao ? 'outro' : '')}
          onChange={e => {
            const v = e.target.value
            if (v === 'outro') { setOutroAssunto(true); set('descricao', '') }
            else { setOutroAssunto(false); set('descricao', v) }
          }}
          className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white"
        >
          <option value="">— Escolha —</option>
          {ASSUNTOS_COBRANCA.map(a => <option key={a} value={a}>{a}</option>)}
          <option value="outro">Outro (digitar abaixo)</option>
        </select>
      </label>
      <label className="space-y-1 md:col-span-2">
        <span className="text-[12px] font-medium text-[#34495e]">Descrição (aparece no boleto)</span>
        <textarea value={form.descricao} onChange={e => set('descricao', e.target.value)} rows={3} placeholder="Ex.: Honorários advocatícios — contrato de advocacia de partido" className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] resize-none" />
      </label>
    </div>
  )
}
