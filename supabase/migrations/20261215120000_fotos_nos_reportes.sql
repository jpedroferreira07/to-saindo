-- Foto no reporte (2026-12-15).
-- Fluxo: o aparelho desfoca rostos e tira o EXIF/GPS antes de enviar; a foto entra num bucket PRIVADO ("pendentes");
-- o agente de triagem (worker) confere, o worker pixeliza as placas e só então copia para o bucket PÚBLICO.
-- Na dúvida, a foto é recusada e apagada: o reporte segue sem foto.

-- Situação da foto de cada reporte (null = sem foto).
alter table public.reports
  add column if not exists foto_status text
    check (foto_status is null or foto_status in ('pendente', 'aprovada', 'recusada')),
  add column if not exists foto_motivo text
    check (foto_motivo is null or char_length(foto_motivo) <= 200);

-- Endereço público da foto já conferida (só https; o app mostra no detalhe da ocorrência).
alter table public.events
  add column if not exists foto_url text
    check (foto_url is null or foto_url like 'https://%');

-- Buckets: o privado nunca é lido pelo app; o público só recebe foto aprovada.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('reportes-fotos-pendentes', 'reportes-fotos-pendentes', false, 1572864, array['image/jpeg']),
  ('reportes-fotos', 'reportes-fotos', true, 1572864, array['image/jpeg'])
on conflict (id) do nothing;

-- Leitura pública só do bucket das fotos aprovadas. Escrita: só a chave de serviço (rota da Vercel e worker), sem policy.
drop policy if exists "fotos aprovadas são públicas" on storage.objects;
create policy "fotos aprovadas são públicas" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'reportes-fotos');
