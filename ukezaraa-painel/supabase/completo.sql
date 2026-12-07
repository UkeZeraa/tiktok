-- UkeZaraa Hub: TUDO em um arquivo (tabelas da agenda + Hub). Pode rodar mais de uma vez.
-- Use este se o Supabase disser que a tabela posts não existe.


-- Contas conectadas (as chaves ficam criptografadas pelo site com TOKEN_KEY).
create table if not exists public.accounts (
  platform   text primary key check (platform in ('tiktok', 'instagram', 'youtube')),
  label      text,
  picture    text,
  secret     text not null,
  updated_at timestamptz not null default now()
);

-- Fila de publicações.
create table if not exists public.posts (
  id            uuid primary key default gen_random_uuid(),
  scheduled_at  timestamptz not null,
  status        text not null default 'scheduled'
                check (status in ('scheduled', 'running', 'done', 'partial', 'error', 'canceled')),
  title         text not null default '',
  description   text not null default '',
  tags          text[] not null default '{}',
  ai            boolean not null default true,
  video_url     text not null,
  video_name    text,
  cover_url     text,
  comment       text,                                 -- comentário do canal publicado logo após o post (fixar pelo app)
  platforms     jsonb not null default '{}'::jsonb,  -- { "tiktok": {...opções}, "instagram": {...}, "youtube": {...} }
  results       jsonb not null default '{}'::jsonb,  -- { "tiktok": { "state": "ok", "msg": "...", "link": "..." }, ... }
  attempts      int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists posts_due_idx on public.posts (status, scheduled_at);

-- Só o servidor (chave service_role) acessa. Ninguém lê pelo navegador.
alter table public.accounts enable row level security;
alter table public.posts enable row level security;
revoke all on public.accounts from anon, authenticated;
revoke all on public.posts from anon, authenticated;

-- Atualização de 26/11 (rode também se as tabelas já existiam):
alter table public.posts add column if not exists comment text;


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
