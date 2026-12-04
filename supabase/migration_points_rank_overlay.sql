-- ============================================================================
-- Lycoris Garden VR — Overlay OBS de Rank de Pontos (points_rank_widgets)
-- ============================================================================

create table if not exists public.points_rank_widgets (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  title text not null default 'Rank de Pontos',
  sort_by text not null default 'balance',
  limit_items integer not null default 5,
  is_enabled boolean not null default true,
  theme_config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_points_rank_widgets_owner
  on public.points_rank_widgets (owner_id, created_at desc);

alter table public.points_rank_widgets enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'points_rank_widgets' and policyname = 'Public read points_rank_widgets'
  ) then
    create policy "Public read points_rank_widgets"
      on public.points_rank_widgets for select
      to anon, authenticated
      using (true);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'points_rank_widgets'
  ) then
    alter publication supabase_realtime add table public.points_rank_widgets;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'points_config'
  ) then
    alter publication supabase_realtime add table public.points_config;
  end if;
end $$;
