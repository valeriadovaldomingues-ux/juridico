'use client'

import { useState } from 'react'
import { Check, Copy, KeyRound, Loader2 } from 'lucide-react'

const URL_MCP = 'https://juridico.pessoaedoval.com.br/api/mcp'

function Bloco({ titulo, texto }: { titulo: string; texto: string }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <div className="rounded-lg border border-[#e5e7eb] bg-[#f9fafb]">
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#eef0f2]">
        <p className="text-[12px] font-semibold text-[#374151]">{titulo}</p>
        <button onClick={async () => { await navigator.clipboard.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 1500) }}
          className="flex items-center gap-1 text-[11px] text-[#1D5F60] hover:underline">{copiado ? <Check size={12} /> : <Copy size={12} />} {copiado ? 'Copiado' : 'Copiar'}</button>
      </div>
      <pre className="px-3 py-2.5 text-[11px] leading-relaxed text-[#374151] whitespace-pre-wrap break-all">{texto}</pre>
    </div>
  )
}

export default function ConectarClaude() {
  const [token, setToken] = useState('')
  const [expira, setExpira] = useState('')
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState('')

  async function gerar() {
    setGerando(true); setErro('')
    const res = await fetch('/api/mcp/token', { method: 'POST' })
    const j = await res.json().catch(() => ({}))
    setGerando(false)
    if (!res.ok) { setErro(j.error ?? 'Não foi possível gerar a chave.'); return }
    setToken(j.token); setExpira(new Date(j.expira_em).toLocaleDateString('pt-BR'))
  }

  const t = token || 'COLE_AQUI_A_SUA_CHAVE'
  const claudeCode = `claude mcp add --transport http pedv ${URL_MCP} --header "Authorization: Bearer ${t}"`
  // A chave vai numa variável de ambiente: evita o problema do espaço em "Authorization: Bearer ..." no Windows
  const desktop = JSON.stringify({ mcpServers: { pedv: {
    command: 'npx',
    args: ['-y', 'mcp-remote', URL_MCP, '--header', 'Authorization:${AUTH_HEADER}'],
    env: { AUTH_HEADER: `Bearer ${t}` },
  } } }, null, 2)

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-900">
        Os dados de processo são sigilosos: use só para o trabalho do escritório. Tudo o que for consultado ou gravado fica registrado, e os sócios podem cortar o acesso de qualquer pessoa a qualquer momento.
      </div>

      <section className="space-y-3">
        <h2 className="text-[14px] font-semibold text-[#0f1923]">Conectar no claude.ai (navegador, celular e tarefas na nuvem)</h2>
        <Bloco titulo="Endereço do conector" texto={URL_MCP} />
        <ol className="list-decimal pl-5 text-[12px] text-[#374151] space-y-1">
          <li>No claude.ai, abra <strong>Configurações → Conectores → Adicionar conector personalizado</strong>, dê o nome <strong>PEDV</strong>, cole o endereço acima e clique em <strong>Adicionar</strong>.</li>
          <li>Clique em <strong>Conectar</strong>, entre com o seu login do PEDV e clique em <strong>Autorizar</strong>.</li>
        </ol>
        <p className="text-[12px] text-[#6b7280]">Pronto, uma vez só: vale também no celular e não tem prazo (até você revogar). Teste perguntando: <em>&ldquo;quais são os meus prazos desta semana?&rdquo;</em> Precisa de plano Pro, Max, Team ou Enterprise (em Team/Enterprise, o dono da organização habilita os conectores antes).</p>
      </section>

      <details className="rounded-lg border border-[#e5e7eb] bg-white px-4 py-3">
        <summary className="cursor-pointer text-[13px] font-semibold text-[#374151]">Avançado: chave pessoal para o Claude Desktop ou Claude Code (precisa de Node.js, vale 90 dias)</summary>
        <div className="mt-3 space-y-5">
          <section className="space-y-2">
            <h3 className="text-[13px] font-semibold text-[#0f1923]">1. Gerar a sua chave</h3>
            <p className="text-[12px] text-[#6b7280]">A chave é pessoal: <strong>não a compartilhe</strong>.</p>
            <button onClick={gerar} disabled={gerando} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1D5F60] hover:bg-[#27777A] text-white text-[13px] font-semibold rounded-xl disabled:opacity-60">
              {gerando ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />} {token ? 'Gerar outra chave' : 'Gerar chave'}
            </button>
            {erro && <p className="text-[12px] text-red-600">{erro}</p>}
            {token && <p className="text-[12px] text-[#6b7280]">Chave gerada (vale até {expira}). Ela só aparece agora: copie os comandos abaixo, que já a incluem.</p>}
          </section>

          <section className="space-y-3">
            <h3 className="text-[13px] font-semibold text-[#0f1923]">2. Ligar no seu Claude</h3>
            <Bloco titulo="Claude Code (terminal) — uma linha" texto={claudeCode} />
            <Bloco titulo="Claude Desktop (Windows ou Mac) — acrescente isto em Configurações → Desenvolvedor → Editar configuração (precisa do Node.js instalado)" texto={desktop} />
            <p className="text-[12px] text-[#6b7280]">No Windows, o arquivo fica em <code>%APPDATA%\\Claude\\claude_desktop_config.json</code>. Se já houver outros conectores, acrescente só o bloco <code>&quot;pedv&quot;</code> dentro de <code>mcpServers</code>. Feche o Claude <strong>por completo</strong> (inclusive na bandeja ao lado do relógio) e abra de novo.</p>
          </section>
        </div>
      </details>

      <section className="space-y-1">
        <h2 className="text-[14px] font-semibold text-[#0f1923]">O que ele consegue consultar</h2>
        <ul className="list-disc pl-5 text-[12px] text-[#374151] space-y-0.5">
          <li><strong>agenda</strong> e <strong>prazos</strong> — compromissos, prazos e audiências</li>
          <li><strong>buscar_clientes</strong> — acha o cliente por nome ou CPF/CNPJ (para criar consultoria ou lançar horas sem processo)</li>
          <li><strong>buscar_consultorias</strong> e <strong>ver_consultoria</strong> — consultorias da área Consultorias: pedido, e-mails, respostas e horas (sem valores)</li>
          <li><strong>buscar_processos</strong> e <strong>ver_processo</strong> — número, cliente, partes, andamentos</li>
          <li><strong>publicacoes</strong> — publicações recentes e prazos detectados</li>
          <li><strong>kanban</strong> — cartões do Kanban (os meus por padrão; filtra por responsável, coluna e texto)</li>
          <li><strong>horas_lancadas</strong> — tempo já lançado na aba Horas (para não lançar duas vezes)</li>
        </ul>
      </section>

      <section className="space-y-1">
        <h2 className="text-[14px] font-semibold text-[#0f1923]">O que ele consegue preencher</h2>
        <ul className="list-disc pl-5 text-[12px] text-[#374151] space-y-0.5">
          <li><strong>criar_andamento</strong> — registra andamento no processo</li>
          <li><strong>atualizar_andamento</strong> — corrige título, descrição, tipo ou data de um andamento já lançado (advogado, gerente, sócio e estagiário); o antes e o depois ficam no histórico</li>
          <li><strong>lancar_horas</strong> — lança o tempo gasto na aba Horas (processo, ou só o cliente quando for outro trabalho sem processo; data, responsável, descrição e tempo), avisando se já houver lançamento parecido</li>
          <li><strong>criar_consultoria</strong> — cria a consultoria na área Consultorias e lança as horas juntas (com a pergunta do cliente e a nossa resposta, se houver); as horas entram no relatório do cliente e a consultoria <strong>não</strong> vai para a Agenda</li>
          <li><strong>lancar_horas_consultoria</strong> e <strong>adicionar_registro_consultoria</strong> — mais horas, ou mais um e-mail/resposta/anotação, numa consultoria que já existe</li>
          <li><strong>atualizar_consultoria</strong> — corrige título, cliente, área, descrição, situação (inclui concluir e arquivar), responsável e data do pedido, mostrando o antes e o depois; não apaga nada</li>
          <li><strong>vincular_horas_a_consultoria</strong> — liga à consultoria horas que já estavam lançadas (por exemplo, no compromisso antigo da Agenda), sem duplicar nem mudar o tempo no relatório; só do mesmo cliente e nunca hora já faturada</li>
          <li><strong>preparar_anexo_consultoria</strong> e <strong>confirmar_anexo_consultoria</strong> — anexam um arquivo (e-mail em PDF, resposta, documento; até 50 MB) à consultoria: o arquivo vai direto ao armazenamento do PEDV e só aparece depois de conferido</li>
          <li><strong>criar_compromisso</strong>, <strong>concluir_compromisso</strong> e <strong>excluir_compromisso</strong> — agenda (tarefa, prazo, audiência com até 2 responsáveis); advogado, gerente, administrativo e sócio excluem compromissos pendentes de qualquer pessoa (como na tela, avisando se há horas ligadas); os demais só os que criaram pelo conector</li>
          <li><strong>criar_cartao_kanban</strong>, <strong>atualizar_cartao_kanban</strong> e <strong>excluir_cartao_kanban</strong> — Kanban: cria cartão, move de coluna, muda prioridade, responsável, prazo ou arquiva; exclui cartões do sistema (os que vieram do Trello só se arquivam). O histórico do cartão é registrado</li>
          <li><strong>cadastrar_cliente</strong> e <strong>atualizar_cliente</strong></li>
          <li><strong>cadastrar_processo</strong>, <strong>atualizar_processo</strong> e <strong>definir_quem_cuida_do_caso</strong></li>
          <li><strong>adicionar_parte_processo</strong>, <strong>atualizar_parte_processo</strong> e <strong>remover_parte_processo</strong></li>
          <li><strong>atualizar_compromisso</strong> — corrige data, hora, responsável e vincula a um processo</li>
          <li><strong>enviar_ao_google</strong> — manda um prazo/audiência antigo ao Google Agenda pedvprazos (os novos vão sozinhos)</li>
          <li><strong>tratar_publicacao</strong> — marca como tratada ou descartada</li>
        </ul>
        <p className="text-[12px] text-[#6b7280]">Antes de gravar, o Claude mostra o resumo e espera o seu &ldquo;sim&rdquo;. O que for gravado leva a marca &ldquo;registrado via Claude&rdquo;. Fora o compromisso criado por ele mesmo, <strong>nada é apagado</strong> por este conector.</p>
      </section>
    </div>
  )
}
