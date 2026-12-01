-- O app passa a cobrir o estado do Rio de Janeiro inteiro (docs/PLANO-ESTADO-RJ.md).
-- 1) Cada ocorrência ganha município (as linhas antigas são todas da capital).
-- 2) Os limites de coordenada passam do retângulo da cidade para o do estado; o recorte exato
--    (ponto dentro do desenho do estado) é conferido no código, com a malha do IBGE.

alter table public.events
  add column municipio      text    not null default 'Rio de Janeiro' check (char_length(municipio) between 2 and 60),
  add column municipio_ibge integer not null default 3304557;

create index events_municipio_expira_idx on public.events (municipio, expira_em);

-- Limites aproximados do estado: lat -23.37 a -20.76, lng -44.89 a -40.95.
alter table public.events drop constraint if exists events_lat_check;
alter table public.events drop constraint if exists events_lng_check;
alter table public.events
  add constraint events_lat_check check (lat between -23.37 and -20.76),
  add constraint events_lng_check check (lng between -44.89 and -40.95);

alter table public.reports drop constraint if exists reports_lat_check;
alter table public.reports drop constraint if exists reports_lng_check;
alter table public.reports
  add constraint reports_lat_check check (lat between -23.37 and -20.76),
  add constraint reports_lng_check check (lng between -44.89 and -40.95);

alter table public.profiles drop constraint if exists profiles_casa_lat_check;
alter table public.profiles drop constraint if exists profiles_casa_lng_check;
alter table public.profiles
  add constraint profiles_casa_lat_check check (casa_lat between -23.37 and -20.76),
  add constraint profiles_casa_lng_check check (casa_lng between -44.89 and -40.95);

alter table public.routes drop constraint if exists routes_origem_lat_check;
alter table public.routes drop constraint if exists routes_origem_lng_check;
alter table public.routes drop constraint if exists routes_destino_lat_check;
alter table public.routes drop constraint if exists routes_destino_lng_check;
alter table public.routes
  add constraint routes_origem_lat_check check (origem_lat between -23.37 and -20.76),
  add constraint routes_origem_lng_check check (origem_lng between -44.89 and -40.95),
  add constraint routes_destino_lat_check check (destino_lat between -23.37 and -20.76),
  add constraint routes_destino_lng_check check (destino_lng between -44.89 and -40.95);
