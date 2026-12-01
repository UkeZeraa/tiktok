-- UkeZaraa Hub: várias contas por rede, biblioteca de mídia e posts com imagem/carrossel.
-- Rode uma vez no Supabase: SQL Editor > New query > cole tudo > Run.
-- Pode rodar de novo sem problema (tudo é "if not exists").
-- As contas antigas (tabela accounts) são copiadas sozinhas pelo site na primeira vez que você abrir Conexões.

-- 1) Contas conectadas: quantas quiser por rede. As chaves ficam criptografadas pelo site (TOKEN_KEY).
create table if not exists public.hub_accounts (
  id           uuid primary key default gen_random_uuid(),
  platform     text not null check (platform in ('tiktok', 'instagram', 'youtube')),
  external_id  text not null,                 -- open_id do TikTok, id do Instagram, id do canal do YouTube
  label        text,                          -- @usuario ou nome do canal
  nickname     text,                          -- apelido que você escolhe (ex.: "Flux Deck")
  color        text,                          -- cor para identificar na agenda
  picture      text,
  is_default   boolean not null default false,
  secret       text not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (platform, external_id)
);

-- 2) Biblioteca: vídeos e imagens guardados para usar em posts (pelo site ou pelo Claude).
create table if not exists public.media (
  id          uuid primary key default gen_random_uuid(),
  url         text not null,
  name        text,
  kind        text not null check (kind in ('video', 'image')),
  size        bigint,
  width       int,
  height      int,
  notes       text,
  created_at  timestamptz not null default now()
);

-- 3) Posts: imagem e carrossel, origem (painel ou Claude) e arquivos que não devem ser apagados.
alter table public.posts alter column video_url drop not null;
alter table public.posts add column if not exists media jsonb not null default '[]'::jsonb;   -- [{ "url": "...", "kind": "image" }]
alter table public.posts add column if not exists keep_files boolean not null default false;
alter table public.posts add column if not exists source text not null default 'painel';
alter table public.posts add column if not exists comment text;

-- Só o servidor (chave service_role) acessa.
alter table public.hub_accounts enable row level security;
alter table public.media enable row level security;
revoke all on public.hub_accounts from anon, authenticated;
revoke all on public.media from anon, authenticated;
