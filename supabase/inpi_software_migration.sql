-- Registros de programa de computador no módulo INPI (aba própria). Só acrescenta colunas opcionais: marcas não mudam.
-- O tipo 'programa_computador' já é aceito pela tabela.
alter table public.inpi_processos
  add column if not exists titulares        text,
  add column if not exists autores          text,
  add column if not exists versao           text,
  add column if not exists linguagens       text,
  add column if not exists hash_algoritmo   text,
  add column if not exists hash_resumo      text,
  add column if not exists data_criacao     date,
  add column if not exists data_publicacao  date,
  add column if not exists data_certificado date,
  add column if not exists certificado_path text,
  add column if not exists certificado_nome text;

-- Mesmo processo não entra duas vezes, ainda que digitado com outra pontuação ou sem o "BR".
create unique index if not exists inpi_processos_software_numero_idx
  on public.inpi_processos ((regexp_replace(regexp_replace(upper(numero_processo), '[^A-Z0-9]', '', 'g'), '^BR', '')))
  where tipo = 'programa_computador';
