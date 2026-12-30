-- Pré-depuração do Kanban: cálculo de prazo e montagem do bloco dentro do banco,
-- para a rotina agendada não depender de comandos no computador (que pedem autorização).
-- Funções puras: não leem nem gravam tabelas. Cópia fiel de src/lib/depuracao
-- (calendario-forense.ts e bloco.ts); mudou lá, mude aqui.

create or replace function public.pre_depuracao_pascoa(p_ano int) returns date
language plpgsql immutable set search_path to 'public' as $$
declare
  a int := p_ano % 19; b int := p_ano / 100; c int := p_ano % 100;
  d int := b / 4; e int := b % 4; f int := (b + 8) / 25; g int := (b - f + 1) / 3;
  h int := (19 * a + b - d - g + 15) % 30; i int := c / 4; k int := c % 4;
  l int := (32 + 2 * e + 2 * i - h - k) % 7; m int := (a + 11 * h + 22 * l) / 451;
begin
  return make_date(p_ano, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1);
end $$;

-- Devolve 'c|Nome' (feriado certo), 'd|Nome' (depende de portaria) ou null. A ordem importa.
create or replace function public.pre_depuracao_feriado(p_dia date) returns text
language plpgsql immutable set search_path to 'public' as $$
declare
  md text := to_char(p_dia, 'MM-DD');
  dp int := p_dia - public.pre_depuracao_pascoa(extract(year from p_dia)::int);
begin
  return case
    when md = '01-01' then 'c|Confraternização Universal'
    when md = '04-21' then 'c|Tiradentes'
    when md = '05-01' then 'c|Dia do Trabalho'
    when md = '09-07' then 'c|Independência'
    when md = '10-12' then 'c|Nossa Senhora Aparecida'
    when md = '11-02' then 'c|Finados'
    when md = '11-15' then 'c|Proclamação da República'
    when md = '12-25' then 'c|Natal'
    when dp = -2 then 'c|Sexta-feira Santa'
    when dp = -48 then 'd|Segunda-feira de Carnaval'
    when dp = -47 then 'd|Terça-feira de Carnaval'
    when dp = -46 then 'd|Quarta-feira de Cinzas'
    when dp = -4 then 'd|Quarta-feira da Semana Santa'
    when dp = -3 then 'd|Quinta-feira Santa'
    when dp = 60 then 'd|Corpus Christi'
    when dp = 61 then 'd|Sexta-feira após Corpus Christi (emenda; em 2026 o TJMG suspendeu em BH)'
    when md = '08-11' then 'd|Dia do Advogado'
    when md = '08-15' then 'd|Assunção de Nossa Senhora (feriado de Belo Horizonte)'
    when md = '10-28' then 'd|Dia do Servidor Público'
    when md = '12-08' then 'd|Nossa Senhora da Conceição (feriado de Belo Horizonte)'
    when md = '11-20' and extract(year from p_dia) >= 2024 then 'c|Dia da Consciência Negra'
  end;
end $$;

create or replace function public.pre_depuracao_nao_util(p_dia date, p_duvidosos boolean) returns boolean
language plpgsql immutable set search_path to 'public' as $$
declare f text;
begin
  if extract(dow from p_dia) in (0, 6) then return true; end if;
  f := public.pre_depuracao_feriado(p_dia);
  return f is not null and (left(f, 1) = 'c' or p_duvidosos);
end $$;

create or replace function public.pre_depuracao_recesso(p_dia date) returns boolean
language sql immutable set search_path to 'public' as $$
  select to_char(p_dia, 'MM-DD') >= '12-20' or to_char(p_dia, 'MM-DD') <= '01-20'
$$;

create or replace function public.calcular_prazo_pre_depuracao(p_disponibilizacao date, p_dias int, p_tipo text)
returns jsonb language plpgsql immutable set search_path to 'public' as $$
declare
  publicacao date := p_disponibilizacao; inicio date; atual date; fim date; d date;
  primeiro date; primeiro_principal date; venc date[] := '{}'; contados int; voltas int;
  duvidosos boolean; motivos text[] := '{}'; f text;
begin
  if p_disponibilizacao is null then raise exception 'data de disponibilização ausente'; end if;
  if p_dias is null or p_dias < 1 or p_dias > 700 then raise exception 'o prazo deve ter de 1 a 700 dias'; end if;
  if p_tipo is null or p_tipo not in ('uteis', 'corridos') then raise exception 'tipo de prazo: uteis ou corridos'; end if;

  loop publicacao := publicacao + 1; exit when not public.pre_depuracao_nao_util(publicacao, false); end loop;
  inicio := publicacao;
  loop inicio := inicio + 1; exit when not public.pre_depuracao_nao_util(inicio, false); end loop;

  foreach duvidosos in array array[false, true] loop
    atual := inicio; contados := 0; primeiro := null; voltas := 0;
    loop
      voltas := voltas + 1;
      if voltas > 1100 then raise exception 'não foi possível calcular o prazo'; end if;
      if not public.pre_depuracao_recesso(atual)
         and (p_tipo = 'corridos' or not public.pre_depuracao_nao_util(atual, duvidosos)) then
        contados := contados + 1;
        if primeiro is null then primeiro := atual; end if;
        if contados = p_dias then
          fim := atual;
          while public.pre_depuracao_nao_util(fim, duvidosos) or public.pre_depuracao_recesso(fim) loop
            fim := fim + 1;
          end loop;
          exit;
        end if;
      end if;
      atual := atual + 1;
    end loop;
    venc := venc || fim;
    if not duvidosos then primeiro_principal := primeiro; end if;
  end loop;

  if venc[1] <> venc[2] then
    d := primeiro_principal;
    while d <= greatest(venc[1], venc[2]) loop
      f := public.pre_depuracao_feriado(d);
      if f like 'd|%' and extract(dow from d) not in (0, 6) and not public.pre_depuracao_recesso(d) then
        motivos := motivos || (substr(f, 3) || ' (' || to_char(d, 'DD/MM/YYYY') || ')');
      end if;
      d := d + 1;
    end loop;
  end if;

  return jsonb_build_object(
    'publicacao', publicacao, 'inicio', inicio, 'primeiroDiaContado', primeiro_principal,
    'vencimento', venc[1], 'vencimentoSeFacultativosSuspenderem', venc[2],
    'conferir', venc[1] <> venc[2], 'motivos', to_jsonb(motivos));
end $$;

create or replace function public.montar_bloco_pre_depuracao(a jsonb) returns text
language plpgsql immutable set search_path to 'public' as $$
declare
  campo text; linhas text[]; p jsonb; linha text; dias int; motivos text;
begin
  foreach campo in array array['data','processo','disponibilizacao','oQueSaiu','tipoAto','cunhoDecisorio',
                               'avaliacao','providencia','responsavelSugerido','motivoResponsavel'] loop
    if coalesce(a->>campo, '') = '' then raise exception 'falta o campo %', campo; end if;
  end loop;
  if a->>'tipoAto' not in ('sentenca','acordao','interlocutoria','despacho','guia','outro') then
    raise exception 'tipoAto inválido';
  end if;
  if a->>'avaliacao' not in ('favoravel','desfavoravel','parcial','neutro','nao_se_aplica') then
    raise exception 'avaliacao inválida';
  end if;

  linhas := array[
    'PRÉ-DEPURAÇÃO — ' || to_char((a->>'data')::date, 'DD/MM/YYYY'),
    '[tipo: ' || (a->>'tipoAto') || ' | avaliação: ' || (a->>'avaliacao') || ']',
    'Processo: ' || (a->>'processo')
      || coalesce(' · Cliente: ' || nullif(a->>'cliente', ''), '')
      || coalesce(' · Área: ' || nullif(a->>'area', ''), ''),
    'O que saiu: ' || (a->>'oQueSaiu')
      || case when (a->>'cunhoDecisorio')::boolean then '' else ' (sem cunho decisório)' end
  ];
  if coalesce(a->>'dispositivo', '') <> '' then linhas := linhas || ('Dispositivo: ' || (a->>'dispositivo')); end if;
  linhas := linhas || ('Providência sugerida: ' || (a->>'providencia'));

  dias := nullif(a->>'prazoDias', '')::int;
  if coalesce(dias, 0) <> 0 then
    p := public.calcular_prazo_pre_depuracao((a->>'disponibilizacao')::date, dias, coalesce(a->>'prazoTipo', 'uteis'));
    linha := 'Prazo (' || dias || ' dias): Disponibilização ' || to_char((a->>'disponibilizacao')::date, 'DD/MM/YYYY')
      || ' → publicação ' || to_char((p->>'publicacao')::date, 'DD/MM/YYYY')
      || ' → início ' || to_char((p->>'inicio')::date, 'DD/MM/YYYY')
      || ' → vencimento ' || to_char((p->>'vencimento')::date, 'DD/MM/YYYY');
    if p->>'vencimentoSeFacultativosSuspenderem' <> p->>'vencimento' then
      linha := linha || ' (ou ' || to_char((p->>'vencimentoSeFacultativosSuspenderem')::date, 'DD/MM/YYYY')
        || ' se o tribunal suspender o expediente)';
    end if;
    linhas := linhas || (linha || ' — CONFERIR (cálculo sugerido, recesso de 20/12 a 20/01 já descontado)');
    select string_agg(t.v, '; ' order by t.n) into motivos
      from jsonb_array_elements_text(p->'motivos') with ordinality t(v, n);
    if motivos is not null then linhas := linhas || ('Atenção ao prazo: ' || motivos); end if;
  else
    linhas := linhas || 'Prazo: nenhum prazo identificado no ato'::text;
  end if;

  linhas := linhas || ('Responsável sugerido: ' || (a->>'responsavelSugerido') || ' — ' || (a->>'motivoResponsavel'));
  linhas := linhas || ('Risco imediato: ' || coalesce(nullif(a->>'riscoImediato', ''), 'nenhum identificado'));
  linhas := linhas || 'Isto é sugestão da pré-depuração: quem decide a providência é o responsável.'::text;
  return array_to_string(linhas, E'\n');
end $$;

revoke execute on function
  public.pre_depuracao_pascoa(int), public.pre_depuracao_feriado(date),
  public.pre_depuracao_nao_util(date, boolean), public.pre_depuracao_recesso(date),
  public.calcular_prazo_pre_depuracao(date, int, text), public.montar_bloco_pre_depuracao(jsonb)
  from public, anon, authenticated;
grant execute on function
  public.pre_depuracao_pascoa(int), public.pre_depuracao_feriado(date),
  public.pre_depuracao_nao_util(date, boolean), public.pre_depuracao_recesso(date),
  public.calcular_prazo_pre_depuracao(date, int, text), public.montar_bloco_pre_depuracao(jsonb)
  to service_role;
