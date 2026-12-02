-- ==============================================================================
-- MIGRAÇÃO: Sorteios & Giveaways com Roleta ao Vivo para OBS + Realtime
-- Execute no SQL Editor do Supabase (idempotente — seguro rodar mais de uma vez).
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. Tabela de Sorteios (public.giveaways)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.giveaways (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    prize_description TEXT NOT NULL DEFAULT '',
    accent_color TEXT NOT NULL DEFAULT '#E11D48',
    secret_keyword TEXT,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'open', 'closed', 'finished')),
    created_by TEXT NOT NULL DEFAULT 'Administrador Principal',
    created_by_id TEXT,
    spin_id UUID,
    spin_state TEXT NOT NULL DEFAULT 'idle'
        CHECK (spin_state IN ('idle', 'spinning', 'revealed')),
    winner_entry_id UUID,
    winner_index INTEGER,
    spin_started_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

-- ------------------------------------------------------------------------------
-- 2. Tabela de Participantes dos Sorteios (public.giveaway_entries)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.giveaway_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    giveaway_id UUID NOT NULL REFERENCES public.giveaways(id) ON DELETE CASCADE,
    participant_nick TEXT NOT NULL,
    ip_hash TEXT,
    status TEXT NOT NULL DEFAULT 'eligible'
        CHECK (status IN ('eligible', 'winner', 'disqualified')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

-- ------------------------------------------------------------------------------
-- 3. Índices de Performance e Unicidade Anti-Spam
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_giveaways_created_at
    ON public.giveaways (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_giveaways_status
    ON public.giveaways (status);

CREATE INDEX IF NOT EXISTS idx_giveaway_entries_giveaway_status
    ON public.giveaway_entries (giveaway_id, status, created_at ASC);

-- Impede o mesmo nick (case-insensitive) duas vezes no mesmo sorteio
CREATE UNIQUE INDEX IF NOT EXISTS uq_giveaway_entries_giveaway_nick
    ON public.giveaway_entries (giveaway_id, lower(participant_nick));

-- Impede duplicidade por ip_hash no mesmo sorteio (quando ip_hash preenchido)
CREATE UNIQUE INDEX IF NOT EXISTS uq_giveaway_entries_giveaway_ip
    ON public.giveaway_entries (giveaway_id, ip_hash)
    WHERE ip_hash IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 4. Permissões de Acesso (Data API) e Row Level Security (RLS)
-- ------------------------------------------------------------------------------
GRANT SELECT ON public.giveaways TO anon, authenticated;
GRANT SELECT ON public.giveaway_entries TO anon, authenticated;
GRANT ALL ON public.giveaways TO service_role;
GRANT ALL ON public.giveaway_entries TO service_role;

ALTER TABLE public.giveaways ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.giveaway_entries ENABLE ROW LEVEL SECURITY;

-- Leitura pública para overlays OBS e páginas /sorteio/:id (apenas sorteios não-rascunho)
DROP POLICY IF EXISTS "giveaways leitura publica" ON public.giveaways;
CREATE POLICY "giveaways leitura publica"
    ON public.giveaways
    FOR SELECT
    TO anon, authenticated
    USING (status <> 'draft');

-- Escrita e gestão total exclusivamente via backend (service_role)
DROP POLICY IF EXISTS "giveaways service_role" ON public.giveaways;
CREATE POLICY "giveaways service_role"
    ON public.giveaways
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Leitura pública das entradas de sorteios não-rascunho (necessário para Realtime na roleta OBS)
DROP POLICY IF EXISTS "giveaway_entries leitura publica" ON public.giveaway_entries;
CREATE POLICY "giveaway_entries leitura publica"
    ON public.giveaway_entries
    FOR SELECT
    TO anon, authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.giveaways g
            WHERE g.id = giveaway_entries.giveaway_id
              AND g.status <> 'draft'
        )
    );

-- Inserção, desclassificação e gestão exclusivamente via backend (service_role)
DROP POLICY IF EXISTS "giveaway_entries service_role" ON public.giveaway_entries;
CREATE POLICY "giveaway_entries service_role"
    ON public.giveaway_entries
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 5. Habilitar Supabase Realtime nas tabelas de Sorteios
-- ------------------------------------------------------------------------------
ALTER TABLE public.giveaways REPLICA IDENTITY FULL;
ALTER TABLE public.giveaway_entries REPLICA IDENTITY FULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'giveaways'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.giveaways;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'giveaway_entries'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.giveaway_entries;
    END IF;
END $$;
