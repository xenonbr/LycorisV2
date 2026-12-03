-- ==============================================================================
-- MIGRAÇÃO: Suite Completa de Overlays OBS (Metas PIX, Timer Pixathon,
-- Alertas por Faixa + TTS, Widgets de Apoiadores/Letreiro + Realtime + Storage)
-- Execute no SQL Editor do Supabase (idempotente — seguro rodar mais de uma vez).
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. Barras de Meta PIX (public.pix_goals)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pix_goals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id TEXT NOT NULL DEFAULT 'master',
    title TEXT NOT NULL,
    target_amount NUMERIC(10, 2) NOT NULL DEFAULT 100.00,
    current_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    manual_offset NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    auto_sync_livepix BOOLEAN NOT NULL DEFAULT true,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW()),
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'paused', 'completed')),
    theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

-- ------------------------------------------------------------------------------
-- 2. Timer de Pixathon / Subathon (public.pixathon_timers)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pixathon_timers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id TEXT NOT NULL DEFAULT 'master',
    title TEXT NOT NULL,
    remaining_seconds INTEGER NOT NULL DEFAULT 3600,
    status TEXT NOT NULL DEFAULT 'idle'
        CHECK (status IN ('idle', 'running', 'paused', 'ended')),
    seconds_per_brl NUMERIC(10, 2) NOT NULL DEFAULT 30.00,
    min_pix_amount NUMERIC(10, 2) NOT NULL DEFAULT 1.00,
    max_cap_seconds INTEGER,
    last_added_seconds INTEGER,
    last_donor_name TEXT,
    last_event_id UUID,
    last_updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW()),
    theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

-- ------------------------------------------------------------------------------
-- 3. Regras de Alertas por Faixa de PIX + TTS (public.pix_alert_rules)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pix_alert_rules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id TEXT NOT NULL DEFAULT 'master',
    name TEXT NOT NULL,
    min_amount NUMERIC(10, 2) NOT NULL DEFAULT 1.00,
    max_amount NUMERIC(10, 2),
    sound_url TEXT,
    media_url TEXT,
    duration_seconds INTEGER NOT NULL DEFAULT 6,
    enable_tts BOOLEAN NOT NULL DEFAULT true,
    tts_min_amount NUMERIC(10, 2) NOT NULL DEFAULT 5.00,
    tts_voice TEXT,
    tts_rate NUMERIC(4, 2) NOT NULL DEFAULT 1.00,
    trigger_wheel_id UUID REFERENCES public.wheel_configs(id) ON DELETE SET NULL,
    theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

-- Fila de eventos disparados para o overlay /overlay/alertas/:ownerId
CREATE TABLE IF NOT EXISTS public.pix_alert_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id TEXT NOT NULL DEFAULT 'master',
    rule_id UUID REFERENCES public.pix_alert_rules(id) ON DELETE SET NULL,
    sender_nick TEXT NOT NULL,
    amount_brl NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    message TEXT NOT NULL DEFAULT '',
    sound_url TEXT,
    media_url TEXT,
    duration_seconds INTEGER NOT NULL DEFAULT 6,
    enable_tts BOOLEAN NOT NULL DEFAULT true,
    tts_voice TEXT,
    tts_rate NUMERIC(4, 2) NOT NULL DEFAULT 1.00,
    theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_test BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

-- ------------------------------------------------------------------------------
-- 4. Widgets "Último / Top Apoiador" & Letreiro (public.supporter_widgets)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.supporter_widgets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id TEXT NOT NULL DEFAULT 'master',
    title TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'top_supporters'
        CHECK (mode IN ('last_pix', 'top_supporters', 'ticker')),
    period TEXT NOT NULL DEFAULT '30d'
        CHECK (period IN ('today', '7d', '30d', 'all')),
    limit_items INTEGER NOT NULL DEFAULT 5,
    ticker_speed INTEGER NOT NULL DEFAULT 30,
    theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

-- ------------------------------------------------------------------------------
-- 5. Índices de Performance
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_pix_goals_owner ON public.pix_goals (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pixathon_timers_owner ON public.pixathon_timers (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pix_alert_rules_owner ON public.pix_alert_rules (owner_id, min_amount ASC);
CREATE INDEX IF NOT EXISTS idx_pix_alert_events_owner_created ON public.pix_alert_events (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_supporter_widgets_owner ON public.supporter_widgets (owner_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 6. Permissões e Row Level Security (RLS)
-- ------------------------------------------------------------------------------
GRANT SELECT ON public.pix_goals, public.pixathon_timers, public.pix_alert_events, public.supporter_widgets TO anon, authenticated;
GRANT ALL ON public.pix_goals, public.pixathon_timers, public.pix_alert_rules, public.pix_alert_events, public.supporter_widgets TO service_role;

ALTER TABLE public.pix_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pixathon_timers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pix_alert_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pix_alert_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supporter_widgets ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    -- pix_goals
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='pix_goals' AND policyname='pix_goals leitura publica') THEN
        CREATE POLICY "pix_goals leitura publica" ON public.pix_goals FOR SELECT TO anon, authenticated USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='pix_goals' AND policyname='pix_goals service_role') THEN
        CREATE POLICY "pix_goals service_role" ON public.pix_goals FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    -- pixathon_timers
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='pixathon_timers' AND policyname='pixathon_timers leitura publica') THEN
        CREATE POLICY "pixathon_timers leitura publica" ON public.pixathon_timers FOR SELECT TO anon, authenticated USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='pixathon_timers' AND policyname='pixathon_timers service_role') THEN
        CREATE POLICY "pixathon_timers service_role" ON public.pixathon_timers FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    -- pix_alert_rules (somente backend/admin)
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='pix_alert_rules' AND policyname='pix_alert_rules service_role') THEN
        CREATE POLICY "pix_alert_rules service_role" ON public.pix_alert_rules FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    -- pix_alert_events (leitura pública para Realtime do overlay /overlay/alertas/:ownerId)
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='pix_alert_events' AND policyname='pix_alert_events leitura publica') THEN
        CREATE POLICY "pix_alert_events leitura publica" ON public.pix_alert_events FOR SELECT TO anon, authenticated USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='pix_alert_events' AND policyname='pix_alert_events service_role') THEN
        CREATE POLICY "pix_alert_events service_role" ON public.pix_alert_events FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    -- supporter_widgets
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='supporter_widgets' AND policyname='supporter_widgets leitura publica') THEN
        CREATE POLICY "supporter_widgets leitura publica" ON public.supporter_widgets FOR SELECT TO anon, authenticated USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='supporter_widgets' AND policyname='supporter_widgets service_role') THEN
        CREATE POLICY "supporter_widgets service_role" ON public.supporter_widgets FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 7. Habilitar Supabase Realtime em todas as tabelas de Overlays
-- ------------------------------------------------------------------------------
ALTER TABLE public.pix_goals REPLICA IDENTITY FULL;
ALTER TABLE public.pixathon_timers REPLICA IDENTITY FULL;
ALTER TABLE public.pix_alert_events REPLICA IDENTITY FULL;
ALTER TABLE public.supporter_widgets REPLICA IDENTITY FULL;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['pix_goals', 'pixathon_timers', 'pix_alert_events', 'supporter_widgets']
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        END IF;
    END LOOP;
END $$;

-- ------------------------------------------------------------------------------
-- 8. Storage: Liberar áudios (.mp3, .wav, .ogg) e GIFs no bucket público lycoris-media
-- ------------------------------------------------------------------------------
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
    'image/webp',
    'image/jpeg',
    'image/png',
    'image/gif',
    'audio/mpeg',
    'audio/wav',
    'audio/x-wav',
    'audio/ogg',
    'application/json'
]
WHERE id = 'lycoris-media';
