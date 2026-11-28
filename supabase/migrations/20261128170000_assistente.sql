-- Perguntas da aba Assistente. O app grava a pergunta (via /api/assistente, com a chave do servidor),
-- o worker responde com o PiAgent e o app busca a resposta. Ninguém lê ou grava direto do navegador.
create table public.assistant_questions (
  id            uuid primary key default gen_random_uuid(),
  pergunta      text not null check (char_length(pergunta) between 2 and 300),
  resposta      text check (resposta is null or char_length(resposta) <= 1200),
  status        text not null default 'pendente' check (status in ('pendente', 'respondida', 'erro')),
  criado_em     timestamptz not null default now(),
  respondido_em timestamptz
);

create index assistant_questions_pendentes on public.assistant_questions (status, criado_em);

-- RLS ligado e sem nenhuma política: só a chave de serviço (servidor e worker) acessa.
alter table public.assistant_questions enable row level security;
