-- ============================================================================
-- Lycoris Garden VR — Sistema de Pontos baseado em PIX (pronto para Loja de Pontos)
-- Tabelas: points_config, supporter_points, points_ledger
-- ============================================================================

create table if not exists public.points_config (
  owner_id text primary key,
  currency_name text not null default 'Pétalas',
  currency_symbol text not null default '🌸',
  currency_icon_url text,
  points_per_brl numeric(10, 2) not null default 10,
  min_pix_amount numeric(10, 2) not null default 0,
  bonus_multiplier numeric(6, 2) not null default 1,
  auto_award_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.supporter_points (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  nick_normalized text not null,
  display_nick text not null,
  balance integer not null default 0,
  total_earned integer not null default 0,
  total_spent integer not null default 0,
  total_brl numeric(12, 2) not null default 0,
  pix_count integer not null default 0,
  last_activity_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint supporter_points_owner_nick_unique unique (owner_id, nick_normalized)
);

create index if not exists idx_supporter_points_owner_balance
  on public.supporter_points (owner_id, balance desc);

create index if not exists idx_supporter_points_owner_earned
  on public.supporter_points (owner_id, total_earned desc);

create table if not exists public.points_ledger (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  supporter_id uuid not null references public.supporter_points(id) on delete cascade,
  display_nick text not null,
  delta integer not null,
  reason text not null default 'pix',
  note text not null default '',
  amount_brl numeric(12, 2),
  external_event_id text,
  created_at timestamptz not null default now()
);

create index if not exists idx_points_ledger_owner_created
  on public.points_ledger (owner_id, created_at desc);

create index if not exists idx_points_ledger_supporter
  on public.points_ledger (supporter_id, created_at desc);

create unique index if not exists uidx_points_ledger_owner_external
  on public.points_ledger (owner_id, external_event_id)
  where external_event_id is not null;

-- RLS
alter table public.points_config enable row level security;
alter table public.supporter_points enable row level security;
alter table public.points_ledger enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'points_config' and policyname = 'Public read points_config'
  ) then
    create policy "Public read points_config"
      on public.points_config for select
      to anon, authenticated
      using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'supporter_points' and policyname = 'Public read supporter_points'
  ) then
    create policy "Public read supporter_points"
      on public.supporter_points for select
      to anon, authenticated
      using (true);
  end if;
end $$;

-- Habilita Realtime em supporter_points e points_ledger
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'supporter_points'
  ) then
    alter publication supabase_realtime add table public.supporter_points;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'points_ledger'
  ) then
    alter publication supabase_realtime add table public.points_ledger;
  end if;
end $$;
