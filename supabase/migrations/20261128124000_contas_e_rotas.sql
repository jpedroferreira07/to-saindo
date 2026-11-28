-- Conta, rotas padrão, inscrições de push e recomendações (docs/PLANO-APP.md, seção 14.5).
-- Cada pessoa só enxerga e altera o que é dela (auth.uid()). O worker usa a chave de serviço, que ignora o RLS.
-- Senha nunca passa por aqui: o Supabase Auth guarda só o hash, em auth.users.

create table public.profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  nome        text not null check (char_length(btrim(nome)) between 2 and 80),
  cep         text not null check (cep ~ '^[0-9]{8}$'),
  complemento text check (complemento is null or char_length(complemento) <= 120),
  endereco    text not null check (char_length(endereco) between 5 and 200),
  casa_lat    double precision not null check (casa_lat between -23.09 and -22.74),
  casa_lng    double precision not null check (casa_lng between -43.80 and -43.09),
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.routes (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  nome         text not null check (char_length(btrim(nome)) between 2 and 60),
  origem_nome  text not null check (char_length(origem_nome) between 2 and 120),
  origem_lat   double precision not null check (origem_lat between -23.09 and -22.74),
  origem_lng   double precision not null check (origem_lng between -43.80 and -43.09),
  destino_nome text not null check (char_length(destino_nome) between 2 and 120),
  destino_lat  double precision not null check (destino_lat between -23.09 and -22.74),
  destino_lng  double precision not null check (destino_lng between -43.80 and -43.09),
  chegada      time not null,                         -- hora desejada de chegada, no horário do Rio
  dias         smallint[] not null default '{1,2,3,4,5}'
               check (cardinality(dias) between 1 and 7 and dias <@ array[0,1,2,3,4,5,6]::smallint[]),
  modo         text not null default 'carro' check (modo in ('carro', 'moto', 'bike', 'a_pe')),
  ativa        boolean not null default true,
  criado_em    timestamptz not null default now()
);
create index routes_user_idx on public.routes (user_id);

-- No máximo 5 rotas por pessoa: evita abuso e gasto do agente.
create or replace function public.routes_limite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.routes where user_id = new.user_id) >= 5 then
    raise exception 'Limite de 5 rotas por conta' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger routes_limite before insert on public.routes
for each row execute function public.routes_limite();

create table public.push_subscriptions (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users (id) on delete cascade,
  endpoint  text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 2000),
  p256dh    text not null check (char_length(p256dh) <= 300),
  auth      text not null check (char_length(auth) <= 100),
  criado_em timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table public.recommendations (
  id           uuid primary key default gen_random_uuid(),
  route_id     uuid not null references public.routes (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  dia          date not null,
  versao       smallint not null default 1,           -- 2 = reavaliação por ocorrência nova
  sair_as      timestamptz not null,
  caminho      text not null check (char_length(caminho) <= 120),
  duracao_min  integer not null check (duracao_min between 1 and 600),
  folga_min    integer not null check (folga_min between 0 and 240),
  resumo       text not null check (char_length(resumo) <= 400),
  ocorrencias  uuid[] not null default '{}',
  gerada_por   text not null check (gerada_por in ('agente', 'regra')),
  enviada_em   timestamptz,
  criado_em    timestamptz not null default now(),
  unique (route_id, dia, versao)
);
create index recommendations_user_dia_idx on public.recommendations (user_id, dia desc);
create index recommendations_route_idx on public.recommendations (route_id);

-- ---------------------------------------------------------------------------
-- Acesso (RLS)
-- ---------------------------------------------------------------------------
alter table public.profiles           enable row level security;
alter table public.routes             enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.recommendations    enable row level security;

revoke all on public.profiles, public.routes, public.push_subscriptions, public.recommendations from anon, authenticated;
grant select, insert, update, delete on public.profiles, public.routes to authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;
grant select on public.recommendations to authenticated;

create policy "perfil: so o proprio" on public.profiles
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "rotas: so as proprias" on public.routes
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "push: so os proprios" on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "recomendacoes: ler as proprias" on public.recommendations
  for select to authenticated
  using (user_id = (select auth.uid()));
-- Sem política de escrita em recommendations: só o worker (service_role) grava.

create or replace function public.profiles_atualizado()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;
create trigger profiles_atualizado before update on public.profiles
for each row execute function public.profiles_atualizado();
