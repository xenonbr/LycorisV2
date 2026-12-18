-- ============================================================================
-- Lycoris Garden VR — Grimório da Lycoris (Relíquias, Maldições & Overlay OBS)
-- ============================================================================
-- 100% multi-tenant por owner_id, com RLS restrito e RPCs atômicas (service_role).
-- ============================================================================

BEGIN;

-- 1) Configuração do Grimório por Streamer (owner_id)
CREATE TABLE IF NOT EXISTS public.grimoire_configs (
  owner_id text PRIMARY KEY,
  is_enabled boolean NOT NULL DEFAULT false,
  defense_window_hours integer NOT NULL DEFAULT 12 CHECK (defense_window_hours BETWEEN 1 AND 48),
  daily_attack_limit integer NOT NULL DEFAULT 3 CHECK (daily_attack_limit BETWEEN 1 AND 50),
  target_cooldown_hours integer NOT NULL DEFAULT 6 CHECK (target_cooldown_hours BETWEEN 0 AND 72),
  checkin_drop_enabled boolean NOT NULL DEFAULT true,
  checkin_drop_mode text NOT NULL DEFAULT 'streak_bonus' CHECK (checkin_drop_mode IN ('streak_bonus', 'every_n_days')),
  checkin_drop_every_days integer NOT NULL DEFAULT 3 CHECK (checkin_drop_every_days BETWEEN 1 AND 30),
  relics_settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2) Mochila / Inventário de Relíquias do Apoiador
CREATE TABLE IF NOT EXISTS public.supporter_relic_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  supporter_id uuid NOT NULL REFERENCES public.supporter_points(id) ON DELETE CASCADE,
  relic_key text NOT NULL,
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, supporter_id, relic_key)
);

CREATE INDEX IF NOT EXISTS idx_supporter_relic_inventory_owner_supporter
  ON public.supporter_relic_inventory (owner_id, supporter_id);

-- 3) Estado Ativo de Buffs / Proteções / Selos por Apoiador
CREATE TABLE IF NOT EXISTS public.supporter_grimoire_state (
  owner_id text NOT NULL,
  supporter_id uuid NOT NULL REFERENCES public.supporter_points(id) ON DELETE CASCADE,
  barrier_until timestamptz,
  mirror_armed boolean NOT NULL DEFAULT false,
  elixir_2x_active boolean NOT NULL DEFAULT false,
  fog_active boolean NOT NULL DEFAULT false,
  blood_seal_active boolean NOT NULL DEFAULT false,
  blood_seal_curse_id uuid,
  blood_seal_toll integer NOT NULL DEFAULT 0 CHECK (blood_seal_toll >= 0),
  blood_seal_attacker_id uuid REFERENCES public.supporter_points(id) ON DELETE SET NULL,
  blood_seal_attacker_nick text,
  last_eclipse_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, supporter_id)
);

-- 4) Maldições (pairando, aplicadas, purificadas, refletidas)
CREATE TABLE IF NOT EXISTS public.grimoire_curses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  relic_key text NOT NULL CHECK (relic_key IN ('reaper_streak', 'crimson_leech', 'fog_curse', 'blood_seal')),
  attacker_supporter_id uuid NOT NULL REFERENCES public.supporter_points(id) ON DELETE CASCADE,
  attacker_nick text NOT NULL,
  target_supporter_id uuid NOT NULL REFERENCES public.supporter_points(id) ON DELETE CASCADE,
  target_nick text NOT NULL,
  power_value integer NOT NULL DEFAULT 1 CHECK (power_value >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'purified', 'reflected', 'blocked')),
  is_reflected boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  resolved_at timestamptz,
  outcome_summary text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_grimoire_curses_owner_pending_expires
  ON public.grimoire_curses (owner_id, expires_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_grimoire_curses_owner_target_created
  ON public.grimoire_curses (owner_id, target_supporter_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_grimoire_curses_owner_attacker_created
  ON public.grimoire_curses (owner_id, attacker_supporter_id, created_at DESC);

-- 5) Crônicas do Jardim (Feed Público + Fonte do Overlay OBS em Tempo Real)
CREATE TABLE IF NOT EXISTS public.grimoire_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('cast', 'reflected', 'purified', 'blocked', 'applied', 'buff', 'freeze_saved', 'drop', 'seal_broken', 'test')),
  relic_key text NOT NULL,
  actor_nick text NOT NULL,
  target_nick text,
  headline text NOT NULL,
  detail text NOT NULL DEFAULT '',
  accent_color text NOT NULL DEFAULT '#E11D48',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_grimoire_events_owner_created
  ON public.grimoire_events (owner_id, created_at DESC);

-- 6) Widgets de Overlay OBS do Grimório
CREATE TABLE IF NOT EXISTS public.grimoire_overlay_widgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  title text NOT NULL DEFAULT 'Crônicas do Grimório',
  duration_seconds integer NOT NULL DEFAULT 7 CHECK (duration_seconds BETWEEN 3 AND 20),
  sound_url text,
  enable_sound boolean NOT NULL DEFAULT true,
  show_curses boolean NOT NULL DEFAULT true,
  show_defenses boolean NOT NULL DEFAULT true,
  show_buffs boolean NOT NULL DEFAULT true,
  is_enabled boolean NOT NULL DEFAULT true,
  theme_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_grimoire_overlay_widgets_owner
  ON public.grimoire_overlay_widgets (owner_id, created_at DESC);

-- ============================================================================
-- RLS & Privilégios (Menor privilégio + multi-tenant)
-- ============================================================================
ALTER TABLE public.grimoire_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supporter_relic_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supporter_grimoire_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grimoire_curses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grimoire_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grimoire_overlay_widgets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.grimoire_configs FROM anon, authenticated;
REVOKE ALL ON public.supporter_relic_inventory FROM anon, authenticated;
REVOKE ALL ON public.supporter_grimoire_state FROM anon, authenticated;
REVOKE ALL ON public.grimoire_curses FROM anon, authenticated;
REVOKE ALL ON public.grimoire_events FROM anon, authenticated;
REVOKE ALL ON public.grimoire_overlay_widgets FROM anon, authenticated;

-- Apenas grimoire_events (feed público de nicks e efeitos) permite SELECT para Supabase Realtime (Loja + Overlay OBS)
GRANT SELECT ON public.grimoire_events TO anon, authenticated;

DROP POLICY IF EXISTS "grimoire_events public read" ON public.grimoire_events;
CREATE POLICY "grimoire_events public read"
  ON public.grimoire_events
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Garante publicação no Realtime para grimoire_events
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'grimoire_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.grimoire_events;
  END IF;
END $$;

-- ============================================================================
-- Helper interno: Aplica o efeito imediato de uma maldição em um alvo
-- ============================================================================
CREATE OR REPLACE FUNCTION public._apply_grimoire_curse_effect(
  p_owner_id text,
  p_curse_id uuid,
  p_relic_key text,
  p_attacker_id uuid,
  p_attacker_nick text,
  p_target_id uuid,
  p_target_nick text,
  p_power integer
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target_wallet public.supporter_points%ROWTYPE;
  v_attacker_wallet public.supporter_points%ROWTYPE;
  v_stolen integer := 0;
  v_latest_checkin public.supporter_daily_checkins%ROWTYPE;
  v_new_streak integer := 0;
  v_summary text := '';
BEGIN
  -- Garante linha de estado do alvo
  INSERT INTO public.supporter_grimoire_state (owner_id, supporter_id)
  VALUES (p_owner_id, p_target_id)
  ON CONFLICT (owner_id, supporter_id) DO NOTHING;

  IF p_relic_key = 'reaper_streak' THEN
    SELECT * INTO v_latest_checkin
    FROM public.supporter_daily_checkins
    WHERE owner_id = p_owner_id
      AND supporter_id = p_target_id
    ORDER BY checkin_date DESC
    LIMIT 1
    FOR UPDATE;

    IF FOUND AND v_latest_checkin.streak_day > 0 THEN
      v_new_streak := GREATEST(0, v_latest_checkin.streak_day - GREATEST(1, p_power));
      UPDATE public.supporter_daily_checkins
      SET streak_day = v_new_streak
      WHERE id = v_latest_checkin.id;

      v_summary := format(
        'Ofensiva de %s cortada de %s para %s dia(s)!',
        p_target_nick,
        v_latest_checkin.streak_day,
        v_new_streak
      );
    ELSE
      v_summary := format('%s não tinha ofensiva ativa para ceifar.', p_target_nick);
    END IF;

  ELSIF p_relic_key = 'crimson_leech' THEN
    -- Lock determinístico em ordem de UUID
    PERFORM 1
    FROM public.supporter_points
    WHERE id IN (p_attacker_id, p_target_id)
    ORDER BY id
    FOR UPDATE;

    SELECT * INTO v_target_wallet
    FROM public.supporter_points
    WHERE id = p_target_id AND owner_id = p_owner_id;

    SELECT * INTO v_attacker_wallet
    FROM public.supporter_points
    WHERE id = p_attacker_id AND owner_id = p_owner_id;

    IF v_target_wallet.id IS NOT NULL AND v_attacker_wallet.id IS NOT NULL THEN
      v_stolen := LEAST(GREATEST(0, v_target_wallet.balance), GREATEST(1, p_power));
      IF v_stolen > 0 THEN
        UPDATE public.supporter_points
        SET
          balance = balance - v_stolen,
          total_spent = total_spent + v_stolen,
          last_activity_at = now()
        WHERE id = p_target_id AND owner_id = p_owner_id;

        UPDATE public.supporter_points
        SET
          balance = balance + v_stolen,
          total_earned = total_earned + v_stolen,
          last_activity_at = now()
        WHERE id = p_attacker_id AND owner_id = p_owner_id;

        INSERT INTO public.points_ledger (owner_id, supporter_id, display_nick, delta, reason, note)
        VALUES
          (p_owner_id, p_target_id, p_target_nick, -v_stolen, 'grimoire_curse', format('Sanguessuga Carmesim de %s (-%s)', p_attacker_nick, v_stolen)),
          (p_owner_id, p_attacker_id, p_attacker_nick, v_stolen, 'grimoire_curse', format('Sanguessuga Carmesim drenou +%s de %s', v_stolen, p_target_nick));

        v_summary := format('%s drenou %s pontos de %s!', p_attacker_nick, v_stolen, p_target_nick);
      ELSE
        v_summary := format('%s estava sem saldo para a Sanguessuga drenar.', p_target_nick);
      END IF;
    END IF;

  ELSIF p_relic_key = 'fog_curse' THEN
    UPDATE public.supporter_grimoire_state
    SET
      fog_active = true,
      updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = p_target_id;

    v_summary := format('O próximo check-in de %s renderá metade dos pontos (-50%%)!', p_target_nick);

  ELSIF p_relic_key = 'blood_seal' THEN
    UPDATE public.supporter_grimoire_state
    SET
      blood_seal_active = true,
      blood_seal_curse_id = p_curse_id,
      blood_seal_toll = GREATEST(5, p_power),
      blood_seal_attacker_id = p_attacker_id,
      blood_seal_attacker_nick = p_attacker_nick,
      updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = p_target_id;

    v_summary := format('Check-in de %s selado! Pedágio de %s pontos ou Purificação para liberar.', p_target_nick, GREATEST(5, p_power));
  END IF;

  RETURN v_summary;
END;
$$;

-- ============================================================================
-- RPC 1: Resolver maldições pairando cujo prazo expirou (lazy resolution)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.resolve_expired_grimoire_curses(p_owner_id text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_curse public.grimoire_curses%ROWTYPE;
  v_summary text;
  v_count integer := 0;
BEGIN
  FOR v_curse IN
    SELECT *
    FROM public.grimoire_curses
    WHERE owner_id = p_owner_id
      AND status = 'pending'
      AND expires_at <= now()
    ORDER BY expires_at ASC
    LIMIT 25
    FOR UPDATE SKIP LOCKED
  LOOP
    v_summary := public._apply_grimoire_curse_effect(
      p_owner_id,
      v_curse.id,
      v_curse.relic_key,
      v_curse.attacker_supporter_id,
      v_curse.attacker_nick,
      v_curse.target_supporter_id,
      v_curse.target_nick,
      v_curse.power_value
    );

    UPDATE public.grimoire_curses
    SET
      status = 'applied',
      resolved_at = now(),
      outcome_summary = v_summary
    WHERE id = v_curse.id;

    INSERT INTO public.grimoire_events (
      owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
    ) VALUES (
      p_owner_id,
      'applied',
      v_curse.relic_key,
      v_curse.attacker_nick,
      v_curse.target_nick,
      format('Maldição executada em %s!', v_curse.target_nick),
      v_summary,
      '#DC2626'
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- ============================================================================
-- RPC 2: Comprar uma relíquia para a mochila
-- ============================================================================
CREATE OR REPLACE FUNCTION public.buy_grimoire_relic(
  p_owner_id text,
  p_account_id uuid,
  p_relic_key text,
  p_cost integer,
  p_relic_label text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_acc public.supporter_accounts%ROWTYPE;
  v_wallet public.supporter_points%ROWTYPE;
  v_new_balance integer := 0;
  v_new_qty integer := 0;
  v_shop_active boolean := false;
BEGIN
  SELECT COALESCE(is_active, false) INTO v_shop_active
  FROM public.points_shop_config
  WHERE owner_id = p_owner_id;

  IF NOT COALESCE(v_shop_active, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Esta loja está offline no momento.');
  END IF;

  IF p_cost IS NULL OR p_cost < 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Preço inválido.');
  END IF;

  SELECT * INTO v_acc
  FROM public.supporter_accounts
  WHERE id = p_account_id AND owner_id = p_owner_id
  FOR UPDATE;

  IF NOT FOUND OR v_acc.is_blocked OR v_acc.link_status <> 'linked' OR v_acc.supporter_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Carteira vinculada obrigatória para usar o Grimório.');
  END IF;

  SELECT * INTO v_wallet
  FROM public.supporter_points
  WHERE id = v_acc.supporter_id AND owner_id = p_owner_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Carteira não encontrada.');
  END IF;

  IF v_wallet.balance < p_cost THEN
    RETURN jsonb_build_object('ok', false, 'error', format('Saldo insuficiente! Você precisa de %s pontos.', p_cost));
  END IF;

  IF p_cost > 0 THEN
    UPDATE public.supporter_points
    SET
      balance = balance - p_cost,
      total_spent = total_spent + p_cost,
      last_activity_at = now()
    WHERE id = v_wallet.id AND owner_id = p_owner_id
    RETURNING balance INTO v_new_balance;

    INSERT INTO public.points_ledger (owner_id, supporter_id, display_nick, delta, reason, note)
    VALUES (
      p_owner_id,
      v_wallet.id,
      v_wallet.display_nick,
      -p_cost,
      'grimoire_buy',
      format('Grimório: comprou %s', p_relic_label)
    );
  ELSE
    v_new_balance := v_wallet.balance;
  END IF;

  INSERT INTO public.supporter_relic_inventory (owner_id, supporter_id, relic_key, quantity, updated_at)
  VALUES (p_owner_id, v_wallet.id, p_relic_key, 1, now())
  ON CONFLICT (owner_id, supporter_id, relic_key)
  DO UPDATE SET
    quantity = public.supporter_relic_inventory.quantity + 1,
    updated_at = now()
  RETURNING quantity INTO v_new_qty;

  RETURN jsonb_build_object(
    'ok', true,
    'new_balance', v_new_balance,
    'quantity', v_new_qty
  );
END;
$$;

-- ============================================================================
-- RPC 3: Ativar Buff ou Equipar Defesa (da mochila ou comprando na hora)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.activate_grimoire_self_relic(
  p_owner_id text,
  p_account_id uuid,
  p_relic_key text,
  p_cost integer,
  p_power integer,
  p_relic_label text,
  p_use_inventory boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_acc public.supporter_accounts%ROWTYPE;
  v_wallet public.supporter_points%ROWTYPE;
  v_state public.supporter_grimoire_state%ROWTYPE;
  v_inv_qty integer := 0;
  v_paid_from_inv boolean := false;
  v_new_balance integer := 0;
  v_latest_checkin public.supporter_daily_checkins%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_headline text := '';
  v_detail text := '';
  v_accent text := '#DAAF37';
  v_shop_active boolean := false;
BEGIN
  SELECT COALESCE(is_active, false) INTO v_shop_active
  FROM public.points_shop_config
  WHERE owner_id = p_owner_id;

  IF NOT COALESCE(v_shop_active, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Esta loja está offline no momento.');
  END IF;

  PERFORM public.resolve_expired_grimoire_curses(p_owner_id);

  SELECT * INTO v_acc
  FROM public.supporter_accounts
  WHERE id = p_account_id AND owner_id = p_owner_id
  FOR UPDATE;

  IF NOT FOUND OR v_acc.is_blocked OR v_acc.link_status <> 'linked' OR v_acc.supporter_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Carteira vinculada obrigatória.');
  END IF;

  SELECT * INTO v_wallet
  FROM public.supporter_points
  WHERE id = v_acc.supporter_id AND owner_id = p_owner_id
  FOR UPDATE;

  INSERT INTO public.supporter_grimoire_state (owner_id, supporter_id)
  VALUES (p_owner_id, v_wallet.id)
  ON CONFLICT (owner_id, supporter_id) DO NOTHING;

  SELECT * INTO v_state
  FROM public.supporter_grimoire_state
  WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id
  FOR UPDATE;

  -- Validações específicas por relíquia antes de cobrar
  IF p_relic_key = 'lycoris_mirror' AND v_state.mirror_armed THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Você já está com um Espelho de Lycoris equipado!');
  END IF;

  IF p_relic_key = 'crimson_elixir' AND v_state.elixir_2x_active THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Você já tem um Elixir Carmesim (2x) ativo para o próximo check-in!');
  END IF;

  IF p_relic_key = 'eclipse_flower' THEN
    IF v_state.last_eclipse_at IS NOT NULL AND v_state.last_eclipse_at > now() - interval '7 days' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'A Flor do Eclipse só pode ser usada 1 vez a cada 7 dias.');
    END IF;
    SELECT * INTO v_latest_checkin
    FROM public.supporter_daily_checkins
    WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id
    ORDER BY checkin_date DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND OR v_latest_checkin.checkin_date < (v_today - 1) OR v_latest_checkin.streak_day <= 0 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Faça pelo menos 1 check-in ativo antes de usar a Flor do Eclipse!');
    END IF;
  END IF;

  -- Verifica inventário ou cobra pontos
  IF p_use_inventory THEN
    SELECT quantity INTO v_inv_qty
    FROM public.supporter_relic_inventory
    WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id AND relic_key = p_relic_key
    FOR UPDATE;
  END IF;

  IF COALESCE(v_inv_qty, 0) > 0 THEN
    UPDATE public.supporter_relic_inventory
    SET quantity = quantity - 1, updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id AND relic_key = p_relic_key;
    v_paid_from_inv := true;
    v_new_balance := v_wallet.balance;
  ELSE
    IF v_wallet.balance < p_cost THEN
      RETURN jsonb_build_object('ok', false, 'error', format('Saldo insuficiente! Precisa de %s pontos.', p_cost));
    END IF;

    IF p_cost > 0 THEN
      UPDATE public.supporter_points
      SET
        balance = balance - p_cost,
        total_spent = total_spent + p_cost,
        last_activity_at = now()
      WHERE id = v_wallet.id AND owner_id = p_owner_id
      RETURNING balance INTO v_new_balance;

      INSERT INTO public.points_ledger (owner_id, supporter_id, display_nick, delta, reason, note)
      VALUES (
        p_owner_id,
        v_wallet.id,
        v_wallet.display_nick,
        -p_cost,
        'grimoire_use',
        format('Grimório: ativou %s', p_relic_label)
      );
    ELSE
      v_new_balance := v_wallet.balance;
    END IF;
  END IF;

  -- Aplica efeito
  IF p_relic_key = 'lycoris_mirror' THEN
    UPDATE public.supporter_grimoire_state
    SET mirror_armed = true, updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id;
    v_headline := format('%s equipou Espelho de Lycoris!', v_wallet.display_nick);
    v_detail := 'O próximo ataque contra esta carteira será refletido na hora!';
    v_accent := '#38BDF8';

  ELSIF p_relic_key = 'petal_barrier' THEN
    UPDATE public.supporter_grimoire_state
    SET
      barrier_until = GREATEST(COALESCE(barrier_until, now()), now()) + make_interval(hours => GREATEST(1, p_power)),
      updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id;
    v_headline := format('%s ergueu Barreira de Pétalas!', v_wallet.display_nick);
    v_detail := format('Imune a maldições pelas próximas %s horas.', GREATEST(1, p_power));
    v_accent := '#10B981';

  ELSIF p_relic_key = 'crimson_elixir' THEN
    UPDATE public.supporter_grimoire_state
    SET elixir_2x_active = true, updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id;
    v_headline := format('%s bebeu Elixir Carmesim (2x)!', v_wallet.display_nick);
    v_detail := 'Seu próximo check-in diário renderá o DOBRO de pontos!';
    v_accent := '#DAAF37';

  ELSIF p_relic_key = 'eclipse_flower' THEN
    UPDATE public.supporter_daily_checkins
    SET streak_day = streak_day + GREATEST(1, p_power)
    WHERE id = v_latest_checkin.id;

    UPDATE public.supporter_grimoire_state
    SET last_eclipse_at = now(), updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id;

    v_headline := format('%s ativou Flor do Eclipse!', v_wallet.display_nick);
    v_detail := format('Avançou +%s dia(s) na ofensiva (agora em %s dias)!', GREATEST(1, p_power), v_latest_checkin.streak_day + GREATEST(1, p_power));
    v_accent := '#F59E0B';
  ELSE
    RETURN jsonb_build_object('ok', false, 'error', 'Relíquia inválida para ativação pessoal.');
  END IF;

  INSERT INTO public.grimoire_events (
    owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
  ) VALUES (
    p_owner_id, 'buff', p_relic_key, v_wallet.display_nick, NULL, v_headline, v_detail, v_accent
  );

  RETURN jsonb_build_object(
    'ok', true,
    'used_inventory', v_paid_from_inv,
    'new_balance', v_new_balance,
    'message', v_detail
  );
END;
$$;

-- ============================================================================
-- RPC 4: Lançar Maldição contra outro Participante (com Pairar / Auto-Espelho / Barreira)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cast_grimoire_curse(
  p_owner_id text,
  p_account_id uuid,
  p_target_supporter_id uuid,
  p_relic_key text,
  p_cost integer,
  p_power integer,
  p_relic_label text,
  p_defense_window_hours integer DEFAULT 12,
  p_daily_attack_limit integer DEFAULT 3,
  p_target_cooldown_hours integer DEFAULT 6,
  p_use_inventory boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_acc public.supporter_accounts%ROWTYPE;
  v_attacker public.supporter_points%ROWTYPE;
  v_target public.supporter_points%ROWTYPE;
  v_target_state public.supporter_grimoire_state%ROWTYPE;
  v_inv_qty integer := 0;
  v_used_inv boolean := false;
  v_new_balance integer := 0;
  v_today_start timestamptz;
  v_casts_today integer := 0;
  v_recent_target_curse boolean := false;
  v_same_pending boolean := false;
  v_curse_id uuid;
  v_reflected_summary text;
  v_expires_at timestamptz;
  v_shop_active boolean := false;
BEGIN
  SELECT COALESCE(is_active, false) INTO v_shop_active
  FROM public.points_shop_config
  WHERE owner_id = p_owner_id;

  IF NOT COALESCE(v_shop_active, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Esta loja está offline no momento.');
  END IF;

  IF p_relic_key NOT IN ('reaper_streak', 'crimson_leech', 'fog_curse', 'blood_seal') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Maldição desconhecida.');
  END IF;

  PERFORM public.resolve_expired_grimoire_curses(p_owner_id);

  SELECT * INTO v_acc
  FROM public.supporter_accounts
  WHERE id = p_account_id AND owner_id = p_owner_id
  FOR UPDATE;

  IF NOT FOUND OR v_acc.is_blocked OR v_acc.link_status <> 'linked' OR v_acc.supporter_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vincule sua carteira para lançar maldições.');
  END IF;

  IF v_acc.supporter_id = p_target_supporter_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Você não pode lançar uma maldição em si mesmo!');
  END IF;

  -- Lock determinístico nas duas carteiras
  PERFORM 1
  FROM public.supporter_points
  WHERE id IN (v_acc.supporter_id, p_target_supporter_id)
  ORDER BY id
  FOR UPDATE;

  SELECT * INTO v_attacker
  FROM public.supporter_points
  WHERE id = v_acc.supporter_id AND owner_id = p_owner_id;

  SELECT * INTO v_target
  FROM public.supporter_points
  WHERE id = p_target_supporter_id AND owner_id = p_owner_id;

  IF NOT FOUND OR v_attacker.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Alvo não encontrado nesta loja.');
  END IF;

  -- Limite diário de ataques do atacante (dia BRT)
  v_today_start := date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
  SELECT COUNT(*) INTO v_casts_today
  FROM public.grimoire_curses
  WHERE owner_id = p_owner_id
    AND attacker_supporter_id = v_attacker.id
    AND is_reflected = false
    AND created_at >= v_today_start;

  IF v_casts_today >= GREATEST(1, p_daily_attack_limit) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', format('Você atingiu o limite de %s maldições hoje. Volte amanhã!', p_daily_attack_limit)
    );
  END IF;

  -- Evita mesma maldição já pairando no alvo
  SELECT EXISTS (
    SELECT 1 FROM public.grimoire_curses
    WHERE owner_id = p_owner_id
      AND target_supporter_id = v_target.id
      AND relic_key = p_relic_key
      AND status = 'pending'
  ) INTO v_same_pending;

  IF v_same_pending THEN
    RETURN jsonb_build_object('ok', false, 'error', format('%s já está sob efeito desta maldição pairando!', v_target.display_nick));
  END IF;

  -- Cooldown de descanso do alvo
  IF COALESCE(p_target_cooldown_hours, 0) > 0 THEN
    SELECT EXISTS (
      SELECT 1 FROM public.grimoire_curses
      WHERE owner_id = p_owner_id
        AND target_supporter_id = v_target.id
        AND is_reflected = false
        AND created_at > now() - make_interval(hours => p_target_cooldown_hours)
    ) INTO v_recent_target_curse;

    IF v_recent_target_curse THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error', format('%s sofreu uma maldição recentemente e está protegido por descanso (%sh).', v_target.display_nick, p_target_cooldown_hours)
      );
    END IF;
  END IF;

  -- Garante linha de estado do alvo
  INSERT INTO public.supporter_grimoire_state (owner_id, supporter_id)
  VALUES (p_owner_id, v_target.id)
  ON CONFLICT (owner_id, supporter_id) DO NOTHING;

  SELECT * INTO v_target_state
  FROM public.supporter_grimoire_state
  WHERE owner_id = p_owner_id AND supporter_id = v_target.id
  FOR UPDATE;

  -- Consome do inventário ou desconta pontos do atacante
  IF p_use_inventory THEN
    SELECT quantity INTO v_inv_qty
    FROM public.supporter_relic_inventory
    WHERE owner_id = p_owner_id AND supporter_id = v_attacker.id AND relic_key = p_relic_key
    FOR UPDATE;
  END IF;

  IF COALESCE(v_inv_qty, 0) > 0 THEN
    UPDATE public.supporter_relic_inventory
    SET quantity = quantity - 1, updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_attacker.id AND relic_key = p_relic_key;
    v_used_inv := true;
    v_new_balance := v_attacker.balance;
  ELSE
    IF v_attacker.balance < p_cost THEN
      RETURN jsonb_build_object('ok', false, 'error', format('Saldo insuficiente! Precisa de %s pontos para lançar %s.', p_cost, p_relic_label));
    END IF;

    IF p_cost > 0 THEN
      UPDATE public.supporter_points
      SET
        balance = balance - p_cost,
        total_spent = total_spent + p_cost,
        last_activity_at = now()
      WHERE id = v_attacker.id AND owner_id = p_owner_id
      RETURNING balance INTO v_new_balance;

      INSERT INTO public.points_ledger (owner_id, supporter_id, display_nick, delta, reason, note)
      VALUES (
        p_owner_id,
        v_attacker.id,
        v_attacker.display_nick,
        -p_cost,
        'grimoire_curse',
        format('Grimório: lançou %s em %s', p_relic_label, v_target.display_nick)
      );
    ELSE
      v_new_balance := v_attacker.balance;
    END IF;
  END IF;

  -- CASO A: Alvo possui Barreira de Pétalas ativa -> BLOQUEADO!
  IF v_target_state.barrier_until IS NOT NULL AND v_target_state.barrier_until > now() THEN
    INSERT INTO public.grimoire_curses (
      owner_id, relic_key, attacker_supporter_id, attacker_nick,
      target_supporter_id, target_nick, power_value, status,
      expires_at, resolved_at, outcome_summary
    ) VALUES (
      p_owner_id, p_relic_key, v_attacker.id, v_attacker.display_nick,
      v_target.id, v_target.display_nick, p_power, 'blocked',
      now(), now(), format('Bloqueado pela Barreira de Pétalas de %s!', v_target.display_nick)
    )
    RETURNING id INTO v_curse_id;

    INSERT INTO public.grimoire_events (
      owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
    ) VALUES (
      p_owner_id, 'blocked', p_relic_key, v_target.display_nick, v_attacker.display_nick,
      format('Barreira bloqueou %s!', v_attacker.display_nick),
      format('%s tentou lançar %s, mas a Barreira de Pétalas de %s anulou o golpe!', v_attacker.display_nick, p_relic_label, v_target.display_nick),
      '#10B981'
    );

    RETURN jsonb_build_object(
      'ok', true,
      'outcome', 'blocked',
      'curse_id', v_curse_id,
      'used_inventory', v_used_inv,
      'new_balance', v_new_balance,
      'message', format('🛡️ A Barreira de Pétalas de %s bloqueou sua %s!', v_target.display_nick, p_relic_label)
    );
  END IF;

  -- CASO B: Alvo estava com Espelho de Lycoris equipado -> REFLETE NA HORA!
  IF v_target_state.mirror_armed THEN
    UPDATE public.supporter_grimoire_state
    SET mirror_armed = false, updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_target.id;

    INSERT INTO public.grimoire_curses (
      owner_id, relic_key, attacker_supporter_id, attacker_nick,
      target_supporter_id, target_nick, power_value, status,
      is_reflected, expires_at, resolved_at
    ) VALUES (
      p_owner_id, p_relic_key, v_target.id, v_target.display_nick,
      v_attacker.id, v_attacker.display_nick, p_power, 'reflected',
      true, now(), now()
    )
    RETURNING id INTO v_curse_id;

    v_reflected_summary := public._apply_grimoire_curse_effect(
      p_owner_id,
      v_curse_id,
      p_relic_key,
      v_target.id,
      v_target.display_nick,
      v_attacker.id,
      v_attacker.display_nick,
      p_power
    );

    UPDATE public.grimoire_curses
    SET outcome_summary = v_reflected_summary
    WHERE id = v_curse_id;

    INSERT INTO public.grimoire_events (
      owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
    ) VALUES (
      p_owner_id, 'reflected', 'lycoris_mirror', v_target.display_nick, v_attacker.display_nick,
      format('REVIDE! Espelho de %s refletiu %s!', v_target.display_nick, v_attacker.display_nick),
      format('%s lançou %s, mas o Espelho de Lycoris devolveu o golpe: %s', v_attacker.display_nick, p_relic_label, v_reflected_summary),
      '#38BDF8'
    );

    SELECT balance INTO v_new_balance
    FROM public.supporter_points
    WHERE id = v_attacker.id AND owner_id = p_owner_id;

    RETURN jsonb_build_object(
      'ok', true,
      'outcome', 'reflected',
      'curse_id', v_curse_id,
      'used_inventory', v_used_inv,
      'new_balance', v_new_balance,
      'message', format('🪞 ARMADILHA! %s tinha Espelho de Lycoris equipado e devolveu sua %s em você! %s', v_target.display_nick, p_relic_label, v_reflected_summary)
    );
  END IF;

  -- CASO C: Maldição entra em estado PAIRANDO (Janela de Revide para o alvo)
  v_expires_at := now() + make_interval(hours => GREATEST(1, COALESCE(p_defense_window_hours, 12)));

  INSERT INTO public.grimoire_curses (
    owner_id, relic_key, attacker_supporter_id, attacker_nick,
    target_supporter_id, target_nick, power_value, status,
    is_reflected, expires_at
  ) VALUES (
    p_owner_id, p_relic_key, v_attacker.id, v_attacker.display_nick,
    v_target.id, v_target.display_nick, p_power, 'pending',
    false, v_expires_at
  )
  RETURNING id INTO v_curse_id;

  INSERT INTO public.grimoire_events (
    owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
  ) VALUES (
    p_owner_id, 'cast', p_relic_key, v_attacker.display_nick, v_target.display_nick,
    format('%s lançou %s em %s!', v_attacker.display_nick, p_relic_label, v_target.display_nick),
    format('A maldição está pairando sobre %s por %sh — tempo para purificar ou revidar!', v_target.display_nick, GREATEST(1, COALESCE(p_defense_window_hours, 12))),
    '#E11D48'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'outcome', 'pending',
    'curse_id', v_curse_id,
    'expires_at', v_expires_at,
    'used_inventory', v_used_inv,
    'new_balance', v_new_balance,
    'message', format('🩸 %s lançada! Ela está pairando sobre %s por %sh.', p_relic_label, v_target.display_nick, GREATEST(1, COALESCE(p_defense_window_hours, 12)))
  );
END;
$$;

-- ============================================================================
-- RPC 5: Responder a uma Maldição Pairando (Revidar com Espelho / Purificar / Quebrar Selo)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.respond_grimoire_curse(
  p_owner_id text,
  p_account_id uuid,
  p_curse_id uuid,
  p_action text, -- 'reflect' | 'purify' | 'pay_seal'
  p_defense_cost integer,
  p_barrier_hours integer DEFAULT 24
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_acc public.supporter_accounts%ROWTYPE;
  v_target public.supporter_points%ROWTYPE;
  v_attacker public.supporter_points%ROWTYPE;
  v_curse public.grimoire_curses%ROWTYPE;
  v_state public.supporter_grimoire_state%ROWTYPE;
  v_defense_relic text;
  v_inv_qty integer := 0;
  v_used_inv boolean := false;
  v_new_balance integer := 0;
  v_summary text := '';
  v_toll integer := 0;
  v_shop_active boolean := false;
BEGIN
  SELECT COALESCE(is_active, false) INTO v_shop_active
  FROM public.points_shop_config
  WHERE owner_id = p_owner_id;

  IF NOT COALESCE(v_shop_active, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Esta loja está offline no momento.');
  END IF;

  IF p_action NOT IN ('reflect', 'purify', 'pay_seal') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ação de resposta inválida.');
  END IF;

  PERFORM public.resolve_expired_grimoire_curses(p_owner_id);

  SELECT * INTO v_acc
  FROM public.supporter_accounts
  WHERE id = p_account_id AND owner_id = p_owner_id
  FOR UPDATE;

  IF NOT FOUND OR v_acc.is_blocked OR v_acc.link_status <> 'linked' OR v_acc.supporter_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Carteira vinculada obrigatória.');
  END IF;

  -- Ação especial: pagar pedágio ou purificar Selo de Sangue já aplicado
  IF p_action = 'pay_seal' THEN
    INSERT INTO public.supporter_grimoire_state (owner_id, supporter_id)
    VALUES (p_owner_id, v_acc.supporter_id)
    ON CONFLICT (owner_id, supporter_id) DO NOTHING;

    SELECT * INTO v_state
    FROM public.supporter_grimoire_state
    WHERE owner_id = p_owner_id AND supporter_id = v_acc.supporter_id
    FOR UPDATE;

    IF NOT v_state.blood_seal_active THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Você não tem nenhum Selo de Sangue ativo.');
    END IF;

    v_toll := GREATEST(0, v_state.blood_seal_toll);

    PERFORM 1
    FROM public.supporter_points
    WHERE id IN (v_acc.supporter_id, COALESCE(v_state.blood_seal_attacker_id, v_acc.supporter_id))
    ORDER BY id
    FOR UPDATE;

    SELECT * INTO v_target
    FROM public.supporter_points
    WHERE id = v_acc.supporter_id AND owner_id = p_owner_id;

    IF v_target.balance < v_toll THEN
      RETURN jsonb_build_object('ok', false, 'error', format('Saldo insuficiente para pagar o pedágio (%s pontos).', v_toll));
    END IF;

    IF v_toll > 0 THEN
      UPDATE public.supporter_points
      SET balance = balance - v_toll, total_spent = total_spent + v_toll, last_activity_at = now()
      WHERE id = v_target.id AND owner_id = p_owner_id
      RETURNING balance INTO v_new_balance;

      INSERT INTO public.points_ledger (owner_id, supporter_id, display_nick, delta, reason, note)
      VALUES (p_owner_id, v_target.id, v_target.display_nick, -v_toll, 'grimoire_seal', 'Pedágio pago para quebrar Selo de Sangue');

      IF v_state.blood_seal_attacker_id IS NOT NULL THEN
        UPDATE public.supporter_points
        SET balance = balance + v_toll, total_earned = total_earned + v_toll, last_activity_at = now()
        WHERE id = v_state.blood_seal_attacker_id AND owner_id = p_owner_id;

        INSERT INTO public.points_ledger (owner_id, supporter_id, display_nick, delta, reason, note)
        VALUES (
          p_owner_id,
          v_state.blood_seal_attacker_id,
          COALESCE(v_state.blood_seal_attacker_nick, 'Atacante'),
          v_toll,
          'grimoire_seal',
          format('Pedágio de Selo de Sangue recebido de %s', v_target.display_nick)
        );
      END IF;
    ELSE
      v_new_balance := v_target.balance;
    END IF;

    UPDATE public.supporter_grimoire_state
    SET
      blood_seal_active = false,
      blood_seal_curse_id = NULL,
      blood_seal_toll = 0,
      blood_seal_attacker_id = NULL,
      blood_seal_attacker_nick = NULL,
      updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_target.id;

    INSERT INTO public.grimoire_events (
      owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
    ) VALUES (
      p_owner_id, 'seal_broken', 'blood_seal', v_target.display_nick, v_state.blood_seal_attacker_nick,
      format('%s quebrou o Selo de Sangue!', v_target.display_nick),
      format('Pagou %s pontos de pedágio e liberou o check-in diário.', v_toll),
      '#F59E0B'
    );

    RETURN jsonb_build_object(
      'ok', true,
      'action', 'pay_seal',
      'new_balance', v_new_balance,
      'message', '⛓️ Selo de Sangue quebrado! Seu check-in diário está liberado.'
    );
  END IF;

  -- Purificação direta do Selo de Sangue se p_curse_id for NULL
  IF p_action = 'purify' AND p_curse_id IS NULL THEN
    INSERT INTO public.supporter_grimoire_state (owner_id, supporter_id)
    VALUES (p_owner_id, v_acc.supporter_id)
    ON CONFLICT (owner_id, supporter_id) DO NOTHING;

    SELECT * INTO v_state
    FROM public.supporter_grimoire_state
    WHERE owner_id = p_owner_id AND supporter_id = v_acc.supporter_id
    FOR UPDATE;

    IF NOT v_state.blood_seal_active AND NOT v_state.fog_active THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Não há nenhum efeito negativo ativo para purificar.');
    END IF;

    SELECT * INTO v_target
    FROM public.supporter_points
    WHERE id = v_acc.supporter_id AND owner_id = p_owner_id
    FOR UPDATE;

    SELECT quantity INTO v_inv_qty
    FROM public.supporter_relic_inventory
    WHERE owner_id = p_owner_id AND supporter_id = v_target.id AND relic_key = 'petal_barrier'
    FOR UPDATE;

    IF COALESCE(v_inv_qty, 0) > 0 THEN
      UPDATE public.supporter_relic_inventory
      SET quantity = quantity - 1, updated_at = now()
      WHERE owner_id = p_owner_id AND supporter_id = v_target.id AND relic_key = 'petal_barrier';
      v_used_inv := true;
      v_new_balance := v_target.balance;
    ELSE
      IF v_target.balance < p_defense_cost THEN
        RETURN jsonb_build_object('ok', false, 'error', format('Saldo insuficiente! Purificação custa %s pontos.', p_defense_cost));
      END IF;
      IF p_defense_cost > 0 THEN
        UPDATE public.supporter_points
        SET balance = balance - p_defense_cost, total_spent = total_spent + p_defense_cost, last_activity_at = now()
        WHERE id = v_target.id AND owner_id = p_owner_id
        RETURNING balance INTO v_new_balance;

        INSERT INTO public.points_ledger (owner_id, supporter_id, display_nick, delta, reason, note)
        VALUES (p_owner_id, v_target.id, v_target.display_nick, -p_defense_cost, 'grimoire_defense', 'Barreira de Pétalas: purificou efeito negativo');
      ELSE
        v_new_balance := v_target.balance;
      END IF;
    END IF;

    UPDATE public.supporter_grimoire_state
    SET
      blood_seal_active = false,
      blood_seal_curse_id = NULL,
      blood_seal_toll = 0,
      blood_seal_attacker_id = NULL,
      blood_seal_attacker_nick = NULL,
      fog_active = false,
      barrier_until = GREATEST(COALESCE(barrier_until, now()), now()) + make_interval(hours => GREATEST(1, p_barrier_hours)),
      updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_target.id;

    INSERT INTO public.grimoire_events (
      owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
    ) VALUES (
      p_owner_id, 'purified', 'petal_barrier', v_target.display_nick, NULL,
      format('%s purificou os efeitos negativos!', v_target.display_nick),
      format('Usou Barreira de Pétalas e garantiu %sh de imunidade.', GREATEST(1, p_barrier_hours)),
      '#10B981'
    );

    RETURN jsonb_build_object(
      'ok', true,
      'action', 'purify',
      'used_inventory', v_used_inv,
      'new_balance', v_new_balance,
      'message', format('🛡️ Efeitos purificados + Barreira de %sh ativada!', GREATEST(1, p_barrier_hours))
    );
  END IF;

  -- Resposta a uma maldição específica PAIRANDO ('pending')
  SELECT * INTO v_curse
  FROM public.grimoire_curses
  WHERE id = p_curse_id
    AND owner_id = p_owner_id
    AND target_supporter_id = v_acc.supporter_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Maldição não encontrada.');
  END IF;

  IF v_curse.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Esta maldição já foi resolvida ou expirou.');
  END IF;

  -- Lock determinístico nas duas carteiras
  PERFORM 1
  FROM public.supporter_points
  WHERE id IN (v_curse.target_supporter_id, v_curse.attacker_supporter_id)
  ORDER BY id
  FOR UPDATE;

  SELECT * INTO v_target
  FROM public.supporter_points
  WHERE id = v_curse.target_supporter_id AND owner_id = p_owner_id;

  SELECT * INTO v_attacker
  FROM public.supporter_points
  WHERE id = v_curse.attacker_supporter_id AND owner_id = p_owner_id;

  v_defense_relic := CASE WHEN p_action = 'reflect' THEN 'lycoris_mirror' ELSE 'petal_barrier' END;

  SELECT quantity INTO v_inv_qty
  FROM public.supporter_relic_inventory
  WHERE owner_id = p_owner_id AND supporter_id = v_target.id AND relic_key = v_defense_relic
  FOR UPDATE;

  IF COALESCE(v_inv_qty, 0) > 0 THEN
    UPDATE public.supporter_relic_inventory
    SET quantity = quantity - 1, updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_target.id AND relic_key = v_defense_relic;
    v_used_inv := true;
    v_new_balance := v_target.balance;
  ELSE
    IF v_target.balance < p_defense_cost THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error', format('Saldo insuficiente! Você precisa de %s pontos para usar esta defesa agora.', p_defense_cost)
      );
    END IF;

    IF p_defense_cost > 0 THEN
      UPDATE public.supporter_points
      SET balance = balance - p_defense_cost, total_spent = total_spent + p_defense_cost, last_activity_at = now()
      WHERE id = v_target.id AND owner_id = p_owner_id
      RETURNING balance INTO v_new_balance;

      INSERT INTO public.points_ledger (owner_id, supporter_id, display_nick, delta, reason, note)
      VALUES (
        p_owner_id,
        v_target.id,
        v_target.display_nick,
        -p_defense_cost,
        'grimoire_defense',
        CASE WHEN p_action = 'reflect'
          THEN format('Espelho de Lycoris: revidou ataque de %s', v_curse.attacker_nick)
          ELSE format('Barreira de Pétalas: purificou ataque de %s', v_curse.attacker_nick)
        END
      );
    ELSE
      v_new_balance := v_target.balance;
    END IF;
  END IF;

  INSERT INTO public.supporter_grimoire_state (owner_id, supporter_id)
  VALUES (p_owner_id, v_target.id)
  ON CONFLICT (owner_id, supporter_id) DO NOTHING;

  IF p_action = 'purify' THEN
    v_summary := format('%s purificou a maldição de %s e ativou Barreira por %sh!', v_target.display_nick, v_curse.attacker_nick, GREATEST(1, p_barrier_hours));

    UPDATE public.grimoire_curses
    SET status = 'purified', resolved_at = now(), outcome_summary = v_summary
    WHERE id = v_curse.id;

    UPDATE public.supporter_grimoire_state
    SET
      barrier_until = GREATEST(COALESCE(barrier_until, now()), now()) + make_interval(hours => GREATEST(1, p_barrier_hours)),
      updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_target.id;

    INSERT INTO public.grimoire_events (
      owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
    ) VALUES (
      p_owner_id, 'purified', 'petal_barrier', v_target.display_nick, v_curse.attacker_nick,
      format('%s purificou o ataque de %s!', v_target.display_nick, v_curse.attacker_nick),
      v_summary,
      '#10B981'
    );

    RETURN jsonb_build_object(
      'ok', true,
      'action', 'purify',
      'used_inventory', v_used_inv,
      'new_balance', v_new_balance,
      'message', format('🛡️ Maldição purificada! Você também ganhou %sh de imunidade.', GREATEST(1, p_barrier_hours))
    );
  ELSE
    -- REVIDE IMEDIATO COM ESPELHO DE LYCORIS!
    v_summary := public._apply_grimoire_curse_effect(
      p_owner_id,
      v_curse.id,
      v_curse.relic_key,
      v_target.id,
      v_target.display_nick,
      v_curse.attacker_supporter_id,
      v_curse.attacker_nick,
      v_curse.power_value
    );

    UPDATE public.grimoire_curses
    SET status = 'reflected', resolved_at = now(), outcome_summary = v_summary
    WHERE id = v_curse.id;

    INSERT INTO public.grimoire_events (
      owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
    ) VALUES (
      p_owner_id, 'reflected', 'lycoris_mirror', v_target.display_nick, v_curse.attacker_nick,
      format('REVIDE! %s devolveu o golpe em %s!', v_target.display_nick, v_curse.attacker_nick),
      v_summary,
      '#38BDF8'
    );

    SELECT balance INTO v_new_balance
    FROM public.supporter_points
    WHERE id = v_target.id AND owner_id = p_owner_id;

    RETURN jsonb_build_object(
      'ok', true,
      'action', 'reflect',
      'used_inventory', v_used_inv,
      'new_balance', v_new_balance,
      'message', format('🪞 REVIDE ÉPICO! Você devolveu o golpe em %s! %s', v_curse.attacker_nick, v_summary)
    );
  END IF;
END;
$$;

-- ============================================================================
-- RPC 6: Upgrade de claim_daily_checkin com suporte total ao Grimório
-- (Selo de Sangue, Pétala Congelada, Elixir 2x, Névoa -50%, Drop de Relíquia)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.claim_daily_checkin(p_owner_id text, p_account_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_acc public.supporter_accounts%ROWTYPE;
  v_wallet public.supporter_points%ROWTYPE;
  v_cfg public.points_config%ROWTYPE;
  v_gcfg public.grimoire_configs%ROWTYPE;
  v_gstate public.supporter_grimoire_state%ROWTYPE;
  v_shop_active boolean := false;
  v_today date;
  v_yesterday date;
  v_two_days_ago date;
  v_last_date date;
  v_prev_streak integer := 0;
  v_streak integer := 1;
  v_base integer := 0;
  v_target integer := 7;
  v_bonus_cfg integer := 0;
  v_already_got_bonus boolean := false;
  v_hit_bonus boolean := false;
  v_bonus integer := 0;
  v_total integer := 0;
  v_new_balance integer := 0;
  v_note text;
  v_freeze_qty integer := 0;
  v_freeze_used boolean := false;
  v_elixir_used boolean := false;
  v_fog_applied boolean := false;
  v_should_drop boolean := false;
  v_drop_pool text[] := ARRAY[]::text[];
  v_dropped_relic text := NULL;
  v_key text;
  v_relic_cfg jsonb;
  v_all_relics text[] := ARRAY[
    'reaper_streak','crimson_leech','fog_curse','blood_seal',
    'lycoris_mirror','petal_barrier','frozen_petal','crimson_elixir','eclipse_flower'
  ];
BEGIN
  -- 0) Garante que a loja esteja online
  SELECT COALESCE(is_active, false) INTO v_shop_active
  FROM public.points_shop_config
  WHERE owner_id = p_owner_id
  LIMIT 1;

  IF NOT COALESCE(v_shop_active, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Esta loja está offline no momento.');
  END IF;

  -- Resolve maldições vencidas antes de validar o check-in
  PERFORM public.resolve_expired_grimoire_curses(p_owner_id);

  -- 1) Bloqueia a conta autenticada
  SELECT * INTO v_acc
  FROM public.supporter_accounts
  WHERE id = p_account_id AND owner_id = p_owner_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Conta não encontrada.');
  END IF;
  IF v_acc.is_blocked THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sua conta está bloqueada pelo streamer.');
  END IF;
  IF v_acc.link_status <> 'linked' OR v_acc.supporter_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vincule sua carteira antes de fazer check-in diário.');
  END IF;

  -- 2) Bloqueia a carteira de pontos do apoiador
  SELECT * INTO v_wallet
  FROM public.supporter_points
  WHERE id = v_acc.supporter_id AND owner_id = p_owner_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Carteira de pontos não encontrada.');
  END IF;

  -- 2b) Verifica estado do Grimório (Selo de Sangue / Elixir / Névoa)
  INSERT INTO public.supporter_grimoire_state (owner_id, supporter_id)
  VALUES (p_owner_id, v_wallet.id)
  ON CONFLICT (owner_id, supporter_id) DO NOTHING;

  SELECT * INTO v_gstate
  FROM public.supporter_grimoire_state
  WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id
  FOR UPDATE;

  IF COALESCE(v_gstate.blood_seal_active, false) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'blood_seal_locked', true,
      'blood_seal_toll', COALESCE(v_gstate.blood_seal_toll, 30),
      'error', format(
        '⛓️ Seu check-in está trancado por um Selo de Sangue lançado por %s! Pague o pedágio (%s pontos) ou use Barreira de Pétalas no Grimório para liberar.',
        COALESCE(v_gstate.blood_seal_attacker_nick, 'um rival'),
        COALESCE(v_gstate.blood_seal_toll, 30)
      )
    );
  END IF;

  -- 3) Carrega configuração de check-in do streamer
  SELECT * INTO v_cfg
  FROM public.points_config
  WHERE owner_id = p_owner_id;

  IF NOT FOUND OR NOT COALESCE(v_cfg.checkin_enabled, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'O check-in diário não está ativado nesta loja.');
  END IF;

  -- Carrega configuração do Grimório (opcional)
  SELECT * INTO v_gcfg
  FROM public.grimoire_configs
  WHERE owner_id = p_owner_id;

  -- 4) Data oficial de hoje EXCLUSIVAMENTE pelo servidor PostgreSQL (America/Sao_Paulo)
  v_today := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_yesterday := v_today - 1;
  v_two_days_ago := v_today - 2;

  -- 5) Impede duplo check-in no mesmo dia
  SELECT MAX(checkin_date) INTO v_last_date
  FROM public.supporter_daily_checkins
  WHERE owner_id = p_owner_id
    AND (supporter_id = v_wallet.id OR account_id = v_acc.id);

  IF v_last_date IS NOT NULL AND v_last_date >= v_today THEN
    RETURN jsonb_build_object(
      'ok', false,
      'already_claimed', true,
      'checkin_date', v_today,
      'error', 'Você já fez seu check-in hoje! Volte amanhã para manter sua ofensiva.'
    );
  END IF;

  -- 6) Calcula ofensiva (streak) de ontem OU salva com Pétala Congelada se faltou apenas ontem
  SELECT streak_day INTO v_prev_streak
  FROM public.supporter_daily_checkins
  WHERE owner_id = p_owner_id
    AND supporter_id = v_wallet.id
    AND checkin_date = v_yesterday
  LIMIT 1;

  IF FOUND AND v_prev_streak IS NOT NULL AND v_prev_streak >= 1 THEN
    v_streak := v_prev_streak + 1;
  ELSE
    -- Tenta salvar com Pétala Congelada se fez anteontem com streak >= 1
    SELECT streak_day INTO v_prev_streak
    FROM public.supporter_daily_checkins
    WHERE owner_id = p_owner_id
      AND supporter_id = v_wallet.id
      AND checkin_date = v_two_days_ago
    LIMIT 1;

    IF FOUND AND v_prev_streak IS NOT NULL AND v_prev_streak >= 1 THEN
      SELECT quantity INTO v_freeze_qty
      FROM public.supporter_relic_inventory
      WHERE owner_id = p_owner_id
        AND supporter_id = v_wallet.id
        AND relic_key = 'frozen_petal'
      FOR UPDATE;

      IF COALESCE(v_freeze_qty, 0) > 0 THEN
        UPDATE public.supporter_relic_inventory
        SET quantity = quantity - 1, updated_at = now()
        WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id AND relic_key = 'frozen_petal';

        v_streak := v_prev_streak + 1;
        v_freeze_used := true;

        INSERT INTO public.grimoire_events (
          owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
        ) VALUES (
          p_owner_id,
          'freeze_saved',
          'frozen_petal',
          v_wallet.display_nick,
          NULL,
          format('Pétala Congelada salvou %s!', v_wallet.display_nick),
          format('A ofensiva foi preservada e avançou para %s dias seguidos!', v_streak),
          '#38BDF8'
        );
      ELSE
        v_streak := 1;
      END IF;
    ELSE
      v_streak := 1;
    END IF;
  END IF;

  -- 7) Calcula recompensa base + modificadores do Grimório (Elixir 2x / Névoa -50%) + bônus de ofensiva
  v_base := GREATEST(0, COALESCE(v_cfg.checkin_daily_points, 10));

  IF COALESCE(v_gstate.elixir_2x_active, false) THEN
    v_base := v_base * 2;
    v_elixir_used := true;
    UPDATE public.supporter_grimoire_state
    SET elixir_2x_active = false, updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id;
  END IF;

  IF COALESCE(v_gstate.fog_active, false) THEN
    v_base := FLOOR(v_base * 0.5)::integer;
    v_fog_applied := true;
    UPDATE public.supporter_grimoire_state
    SET fog_active = false, updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_wallet.id;
  END IF;

  v_target := GREATEST(2, COALESCE(v_cfg.checkin_streak_days, 7));
  v_bonus_cfg := GREATEST(0, COALESCE(v_cfg.checkin_streak_bonus, 0));

  IF v_bonus_cfg > 0 THEN
    IF COALESCE(v_cfg.checkin_repeat_bonus, true) THEN
      v_hit_bonus := (v_streak % v_target = 0);
    ELSE
      SELECT EXISTS (
        SELECT 1
        FROM public.supporter_daily_checkins
        WHERE owner_id = p_owner_id
          AND (supporter_id = v_wallet.id OR account_id = v_acc.id)
          AND bonus_points > 0
      ) INTO v_already_got_bonus;

      v_hit_bonus := (NOT v_already_got_bonus) AND (v_streak = v_target);
    END IF;
  END IF;

  v_bonus := CASE WHEN v_hit_bonus THEN v_bonus_cfg ELSE 0 END;
  v_total := v_base + v_bonus;

  -- 8) Registra o check-in diário
  BEGIN
    INSERT INTO public.supporter_daily_checkins (
      owner_id, account_id, supporter_id, checkin_date,
      streak_day, base_points, bonus_points, total_points
    ) VALUES (
      p_owner_id, v_acc.id, v_wallet.id, v_today,
      v_streak, v_base, v_bonus, v_total
    );
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object(
      'ok', false,
      'already_claimed', true,
      'checkin_date', v_today,
      'error', 'Você já fez seu check-in hoje! Volte amanhã para manter sua ofensiva.'
    );
  END;

  -- 9) Credita os pontos na carteira + registra no extrato
  IF v_total > 0 THEN
    UPDATE public.supporter_points
    SET
      balance = balance + v_total,
      total_earned = total_earned + v_total,
      last_activity_at = now()
    WHERE id = v_wallet.id AND owner_id = p_owner_id
    RETURNING balance INTO v_new_balance;

    v_note := CASE
      WHEN v_hit_bonus THEN format('Check-in Diário (Ofensiva Dia %s + Bônus de +%s!)', v_streak, v_bonus)
      ELSE format('Check-in Diário (Ofensiva Dia %s)', v_streak)
    END;
    IF v_elixir_used THEN
      v_note := v_note || ' [Elixir 2x]';
    END IF;
    IF v_fog_applied THEN
      v_note := v_note || ' [Névoa -50%]';
    END IF;

    INSERT INTO public.points_ledger (
      owner_id, supporter_id, display_nick, delta, reason, note
    ) VALUES (
      p_owner_id, v_wallet.id, v_wallet.display_nick, v_total, 'daily_checkin', v_note
    );
  ELSE
    v_new_balance := v_wallet.balance;
  END IF;

  -- 10) Drop automático de Relíquia pelo Check-in/Ofensiva (se ativado pelo streamer)
  IF v_gcfg.owner_id IS NOT NULL AND COALESCE(v_gcfg.is_enabled, false) AND COALESCE(v_gcfg.checkin_drop_enabled, false) THEN
    IF v_gcfg.checkin_drop_mode = 'every_n_days' THEN
      v_should_drop := (v_streak % GREATEST(1, COALESCE(v_gcfg.checkin_drop_every_days, 3)) = 0);
    ELSE
      v_should_drop := v_hit_bonus OR (v_streak % v_target = 0);
    END IF;

    IF v_should_drop THEN
      FOREACH v_key IN ARRAY v_all_relics LOOP
        v_relic_cfg := COALESCE(v_gcfg.relics_settings -> v_key, '{}'::jsonb);
        IF COALESCE((v_relic_cfg ->> 'enabled')::boolean, true)
           AND COALESCE((v_relic_cfg ->> 'droppable')::boolean, true) THEN
          v_drop_pool := array_append(v_drop_pool, v_key);
        END IF;
      END LOOP;

      IF COALESCE(array_length(v_drop_pool, 1), 0) > 0 THEN
        v_dropped_relic := v_drop_pool[1 + floor(random() * array_length(v_drop_pool, 1))::integer];

        INSERT INTO public.supporter_relic_inventory (owner_id, supporter_id, relic_key, quantity, updated_at)
        VALUES (p_owner_id, v_wallet.id, v_dropped_relic, 1, now())
        ON CONFLICT (owner_id, supporter_id, relic_key)
        DO UPDATE SET
          quantity = public.supporter_relic_inventory.quantity + 1,
          updated_at = now();

        INSERT INTO public.grimoire_events (
          owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
        ) VALUES (
          p_owner_id,
          'drop',
          v_dropped_relic,
          v_wallet.display_nick,
          NULL,
          format('%s ganhou uma relíquia na ofensiva!', v_wallet.display_nick),
          format('Recompensa de Check-in (Dia %s) entregue na mochila do Grimório.', v_streak),
          '#DAAF37'
        );
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'checkin_date', v_today,
    'streak_day', v_streak,
    'base_points', v_base,
    'bonus_points', v_bonus,
    'total_points', v_total,
    'hit_bonus', v_hit_bonus,
    'new_balance', v_new_balance,
    'freeze_used', v_freeze_used,
    'elixir_used', v_elixir_used,
    'fog_applied', v_fog_applied,
    'dropped_relic', v_dropped_relic
  );
END;
$function$;

-- Restringe execução de todas as RPCs exclusivamente para service_role
REVOKE ALL ON FUNCTION public._apply_grimoire_curse_effect(text, uuid, text, uuid, text, uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resolve_expired_grimoire_curses(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.buy_grimoire_relic(text, uuid, text, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.activate_grimoire_self_relic(text, uuid, text, integer, integer, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cast_grimoire_curse(text, uuid, uuid, text, integer, integer, text, integer, integer, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.respond_grimoire_curse(text, uuid, uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_daily_checkin(text, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public._apply_grimoire_curse_effect(text, uuid, text, uuid, text, uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.resolve_expired_grimoire_curses(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.buy_grimoire_relic(text, uuid, text, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.activate_grimoire_self_relic(text, uuid, text, integer, integer, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.cast_grimoire_curse(text, uuid, uuid, text, integer, integer, text, integer, integer, integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.respond_grimoire_curse(text, uuid, uuid, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_daily_checkin(text, uuid) TO service_role;

COMMIT;
