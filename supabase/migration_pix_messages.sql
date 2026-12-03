-- ==============================================================================
-- MIGRAÇÃO: Mensagens PIX (Histórico de Nickname, Valor e Mensagens via LivePix)
-- Execute no SQL Editor do Supabase (idempotente — seguro rodar mais de uma vez).
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Tabela de Mensagens PIX (public.pix_messages)
CREATE TABLE IF NOT EXISTS public.pix_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id TEXT NOT NULL DEFAULT 'master',
    external_id TEXT,
    sender_nick TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    amount_brl NUMERIC(10, 2),
    source TEXT NOT NULL DEFAULT 'livepix'
        CHECK (source IN ('livepix', 'wheel_webhook', 'sync', 'test')),
    flagged BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 2. Configuração opcional dedicada de LivePix por conta admin (public.pix_integrations)
CREATE TABLE IF NOT EXISTS public.pix_integrations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id TEXT NOT NULL UNIQUE,
    webhook_token TEXT NOT NULL,
    livepix_client_id TEXT,
    livepix_client_secret TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 3. Índices de Performance e Deduplicação
CREATE INDEX IF NOT EXISTS idx_pix_messages_owner_created
    ON public.pix_messages (owner_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pix_messages_owner_external
    ON public.pix_messages (owner_id, external_id)
    WHERE external_id IS NOT NULL;

-- 4. Permissões e RLS (exclusivo backend / service_role — protege credenciais e dados privados)
REVOKE ALL ON public.pix_messages FROM anon, authenticated;
REVOKE ALL ON public.pix_integrations FROM anon, authenticated;
GRANT ALL ON public.pix_messages TO service_role;
GRANT ALL ON public.pix_integrations TO service_role;

ALTER TABLE public.pix_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pix_integrations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'pix_messages' AND policyname = 'pix_messages service_role'
    ) THEN
        CREATE POLICY "pix_messages service_role"
            ON public.pix_messages FOR ALL TO service_role
            USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'pix_integrations' AND policyname = 'pix_integrations service_role'
    ) THEN
        CREATE POLICY "pix_integrations service_role"
            ON public.pix_integrations FOR ALL TO service_role
            USING (true) WITH CHECK (true);
    END IF;
END $$;
