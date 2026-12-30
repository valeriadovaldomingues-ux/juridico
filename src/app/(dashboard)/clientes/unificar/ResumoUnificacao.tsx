import { ROTULO_CAMPO, ROTULO_TABELA, textoValor, type Previa, type ResumoCadastro } from '@/lib/clientes/unificacao'

interface Props {
  previa: Previa
  escolhas: Record<string, 'fica' | 'sai'>
  onEscolher: (campo: string, lado: 'fica' | 'sai') => void
}

const CAIXA = 'rounded-xl border border-[var(--color-border)] bg-white p-4'
const TITULO = 'text-[13px] font-semibold text-[var(--color-ink)] mb-2'
const TEXTO = 'text-[13px] text-[var(--color-ink-2)]'

const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—')

function Contagens({ valores, vazio }: { valores: Record<string, number>; vazio: string }) {
  const itens = Object.entries(valores).filter(([, n]) => n > 0)
  if (itens.length === 0) return <p className={TEXTO}>{vazio}</p>
  return <ul className={TEXTO}>{itens.map(([t, n]) => <li key={t}>{ROTULO_TABELA[t] ?? t}: {n}</li>)}</ul>
}

function Cadastro({ titulo, c }: { titulo: string; c: ResumoCadastro }) {
  return (
    <div className={CAIXA}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--color-copper)]">{titulo}</p>
      <p className="text-[14px] font-semibold text-[var(--color-ink)] mt-1">{c.nome}</p>
      <p className={TEXTO}>{c.cpf_cnpj || 'sem CPF/CNPJ'} · cadastrado em {data(c.criado_em)}</p>
      <a href={`/clientes/${c.id}`} target="_blank" className="text-[12px] underline text-[var(--color-petrol)]">Abrir cadastro</a>
    </div>
  )
}

export default function ResumoUnificacao({ previa, escolhas, onEscolher }: Props) {
  const depois = { ...previa.ja_tem }
  for (const [t, n] of Object.entries(previa.transferir)) depois[t] = (depois[t] ?? 0) + n
  const preencher = Object.entries(previa.preencher)
  const bloqueado = previa.bloqueios.length > 0

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Cadastro titulo="Fica" c={previa.fica} />
        <Cadastro titulo="Sai (arquivado, não apagado)" c={previa.sai} />
      </div>

      {bloqueado && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-800">
          <p className="font-semibold mb-1">Não dá para unificar</p>
          {previa.bloqueios.map(b => <p key={b}>{b}</p>)}
        </div>
      )}
      {previa.avisos.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-900">
          <p className="font-semibold mb-1">Atenção</p>
          {previa.avisos.map(a => <p key={a}>{a}</p>)}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className={CAIXA}>
          <p className={TITULO}>Passa para o cadastro que fica</p>
          <Contagens valores={previa.transferir} vazio="Nada para transferir." />
        </div>
        <div className={CAIXA}>
          <p className={TITULO}>Depois de unificar, o que fica terá</p>
          <Contagens valores={depois} vazio="Nenhum registro ligado." />
        </div>
      </div>

      {!bloqueado && preencher.length > 0 && (
        <div className={CAIXA}>
          <p className={TITULO}>Campos vazios que serão completados</p>
          {preencher.map(([campo, v]) => <p key={campo} className={TEXTO}>{ROTULO_CAMPO[campo] ?? campo}: {textoValor(v)}</p>)}
        </div>
      )}

      {!bloqueado && previa.divergencias.length > 0 && (
        <div className={CAIXA}>
          <p className={TITULO}>Estes dados são diferentes. Escolha qual fica:</p>
          {previa.divergencias.map(d => (
            <fieldset key={d.campo} className="mb-3">
              <legend className="text-[12px] font-semibold text-[var(--color-ink)]">{ROTULO_CAMPO[d.campo] ?? d.campo}</legend>
              {(['fica', 'sai'] as const).map(lado => (
                <label key={lado} className={`${TEXTO} flex items-start gap-2 py-1`}>
                  <input type="radio" name={d.campo} checked={escolhas[d.campo] === lado} onChange={() => onEscolher(d.campo, lado)} />
                  <span>{textoValor(d[lado])} <em className="text-[var(--color-ink-3)]">({lado === 'fica' ? 'do que fica' : 'do que sai'})</em></span>
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      )}
    </div>
  )
}
