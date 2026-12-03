-- ==============================================================================
-- MIGRAÇÃO: Wheel of Fortune (Roleta Personalizada + Integração LivePix Webhook)
-- Execute no SQL Editor do Supabase (idempotente — seguro rodar mais de uma vez).
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Tabela de Configurações de Roletas (public.wheel_configs)
CREATE TABLE IF NOT EXISTS public.wheel_configs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    accent_color TEXT NOT NULL DEFAULT '#E11D48',
    slices JSONB NOT NULL DEFAULT '[]'::jsonb,
    webhook_token TEXT NOT NULL,
    livepix_enabled BOOLEAN NOT NULL DEFAULT false,
    livepix_min_amount NUMERIC(10, 2) NOT NULL DEFAULT 5.00,
    livepix_multi_spin BOOLEAN NOT NULL DEFAULT false,
    livepix_client_id TEXT,
    livepix_client_secret TEXT,
    created_by TEXT NOT NULL DEFAULT 'Administrador Principal',
    created_by_id TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 2. Tabela de Fila / Histórico de Giros (public.wheel_spins)
CREATE TABLE IF NOT EXISTS public.wheel_spins (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wheel_id UUID NOT NULL REFERENCES public.wheel_configs(id) ON DELETE CASCADE,
    slice_index INTEGER NOT NULL,
    slice_label TEXT NOT NULL,
    slice_color TEXT NOT NULL DEFAULT '#E11D48',
    trigger_source TEXT NOT NULL DEFAULT 'manual'
        CHECK (trigger_source IN ('manual', 'livepix', 'test')),
    donor_name TEXT,
    amount_brl NUMERIC(10, 2),
    external_event_id TEXT,
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'completed', 'cancelled')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 3. Índices de Performance e Deduplicação de Webhooks
CREATE INDEX IF NOT EXISTS idx_wheel_configs_created_at
    ON public.wheel_configs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wheel_spins_wheel_created
    ON public.wheel_spins (wheel_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_wheel_spins_external_event
    ON public.wheel_spins (wheel_id, external_event_id)
    WHERE external_event_id IS NOT NULL;

-- 4. Permissões e RLS
-- wheel_configs contém credenciais sensíveis (webhook_token, livepix_client_secret):
-- acesso EXCLUSIVO via service_role (backend).
REVOKE ALL ON public.wheel_configs FROM anon, authenticated;
GRANT ALL ON public.wheel_configs TO service_role;

-- wheel_spins possui leitura pública para o overlay OBS receber eventos via Realtime.
GRANT SELECT ON public.wheel_spins TO anon, authenticated;
GRANT ALL ON public.wheel_spins TO service_role;

ALTER TABLE public.wheel_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wheel_spins ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'wheel_configs' AND policyname = 'wheel_configs service_role'
    ) THEN
        CREATE POLICY "wheel_configs service_role"
            ON public.wheel_configs FOR ALL TO service_role
            USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'wheel_spins' AND policyname = 'wheel_spins leitura publica'
    ) THEN
        CREATE POLICY "wheel_spins leitura publica"
            ON public.wheel_spins FOR SELECT TO anon, authenticated
            USING (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'wheel_spins' AND policyname = 'wheel_spins service_role'
    ) THEN
        CREATE POLICY "wheel_spins service_role"
            ON public.wheel_spins FOR ALL TO service_role
            USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 5. Habilitar Supabase Realtime na fila de giros (public.wheel_spins)
ALTER TABLE public.wheel_spins REPLICA IDENTITY FULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'wheel_spins'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.wheel_spins;
    END IF;
END $$;
