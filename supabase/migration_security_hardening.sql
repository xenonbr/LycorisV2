-- ============================================================================
-- Lycoris Garden VR — Endurecimento de Segurança (Parte A: Aplicação Imediata)
-- ============================================================================
-- Seguro para aplicar IMEDIATAMENTE (zero dependência de deploy do frontend).
-- 100% idempotente: pode ser reexecutado sem efeitos colaterais.
--
-- O que esta migração corrige:
--   1. [LIVE-CRIT-1] Remove INSERT público direto em public.comments via PostgREST,
--      garantindo que todos os comentários passem obrigatoriamente por /api/comments
--      (rate limit, banimento de IP, filtro de palavrões/links e limite por usuário).
--      A leitura pública de comentários permanece intacta.
--   2. [LIVE-LOW-1] Revoga privilégios excessivos (TRUNCATE, REFERENCES, TRIGGER)
--      de anon e authenticated em todas as tabelas do schema public.
--   3. [LIVE-MED-1] Adiciona verificação de loja ativa (v_shop.is_active) dentro da
--      RPC execute_supporter_transfer, mantendo 100% da assinatura e lógica atual,
--      e reforça GRANT EXECUTE exclusivamente para service_role.
-- ============================================================================

BEGIN;

-- 1. Bloquear INSERT direto de anon/authenticated na tabela public.comments
DROP POLICY IF EXISTS "comments insert" ON public.comments;
REVOKE INSERT ON public.comments FROM anon, authenticated;

-- 2. Princípio do menor privilégio em todas as tabelas públicas
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- 3. Garantir checagem de loja ativa (is_active) na RPC de transferência de pontos
CREATE OR REPLACE FUNCTION public.execute_supporter_transfer(
  p_owner_id text,
  p_from_account_id uuid,
  p_to_supporter_id uuid,
  p_amount integer,
  p_message text DEFAULT ''::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_shop public.points_shop_config%ROWTYPE;
  v_account public.supporter_accounts%ROWTYPE;
  v_from_wallet public.supporter_points%ROWTYPE;
  v_to_wallet public.supporter_points%ROWTYPE;
  v_daily_used integer := 0;
  v_fee_pct integer := 0;
  v_fee integer := 0;
  v_net integer := 0;
  v_clean_msg text := left(trim(coalesce(p_message, '')), 120);
  v_transfer_id uuid;
  v_now timestamptz := now();
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Informe uma quantidade válida de pontos.');
  END IF;

  SELECT * INTO v_shop
  FROM public.points_shop_config
  WHERE owner_id = p_owner_id;

  IF NOT FOUND OR NOT COALESCE(v_shop.is_active, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Esta loja está pausada no momento.');
  END IF;

  IF NOT v_shop.transfers_enabled THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Transferências entre apoiadores estão desativadas nesta loja.');
  END IF;

  SELECT * INTO v_account
  FROM public.supporter_accounts
  WHERE id = p_from_account_id AND owner_id = p_owner_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Conta não encontrada.');
  END IF;

  IF v_account.is_blocked THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sua conta está temporariamente bloqueada pelo streamer.');
  END IF;

  IF v_account.link_status <> 'linked' OR v_account.supporter_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sua conta ainda não possui uma carteira vinculada aprovada.');
  END IF;

  IF v_account.supporter_id = p_to_supporter_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Você não pode transferir pontos para a própria carteira.');
  END IF;

  IF v_shop.transfer_min_amount > 0 AND p_amount < v_shop.transfer_min_amount THEN
    RETURN jsonb_build_object('ok', false, 'error', format('O valor mínimo por transferência é %s pontos.', v_shop.transfer_min_amount));
  END IF;

  -- Lock determinístico em ordem de UUID para evitar deadlocks e corrida de saldo
  PERFORM 1
  FROM public.supporter_points
  WHERE id IN (v_account.supporter_id, p_to_supporter_id)
  ORDER BY id
  FOR UPDATE;

  SELECT * INTO v_from_wallet
  FROM public.supporter_points
  WHERE id = v_account.supporter_id AND owner_id = p_owner_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Carteira de origem não encontrada.');
  END IF;

  SELECT * INTO v_to_wallet
  FROM public.supporter_points
  WHERE id = p_to_supporter_id AND owner_id = p_owner_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Destinatário não encontrado nesta loja.');
  END IF;

  IF v_from_wallet.balance < p_amount THEN
    RETURN jsonb_build_object('ok', false, 'error', format('Saldo insuficiente. Você tem %s pontos disponíveis.', v_from_wallet.balance));
  END IF;

  IF v_shop.transfer_daily_limit > 0 THEN
    SELECT coalesce(sum(gross_amount), 0)::integer INTO v_daily_used
    FROM public.points_transfers
    WHERE owner_id = p_owner_id
      AND from_supporter_id = v_from_wallet.id
      AND status = 'completed'
      AND created_at >= v_now - interval '24 hours';

    IF (v_daily_used + p_amount) > v_shop.transfer_daily_limit THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error', format('Limite diário excedido. Você ainda pode enviar até %s pontos hoje.', greatest(0, v_shop.transfer_daily_limit - v_daily_used))
      );
    END IF;
  END IF;

  v_fee_pct := greatest(0, least(50, coalesce(v_shop.transfer_fee_percent, 0)));
  v_fee := floor((p_amount::numeric * v_fee_pct) / 100)::integer;
  v_net := p_amount - v_fee;

  IF v_net <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Valor líquido da transferência precisa ser maior que zero.');
  END IF;

  -- Atualiza apenas balance (NÃO infla total_earned nem total_spent para evitar farm falso de ranking)
  UPDATE public.supporter_points
  SET balance = balance - p_amount,
      last_activity_at = v_now
  WHERE id = v_from_wallet.id;

  UPDATE public.supporter_points
  SET balance = balance + v_net,
      last_activity_at = v_now
  WHERE id = v_to_wallet.id;

  INSERT INTO public.points_transfers (
    owner_id, from_supporter_id, to_supporter_id, from_account_id,
    from_nick, to_nick, gross_amount, fee_amount, net_amount, message, status, created_at
  ) VALUES (
    p_owner_id, v_from_wallet.id, v_to_wallet.id, v_account.id,
    v_from_wallet.display_nick, v_to_wallet.display_nick,
    p_amount, v_fee, v_net, v_clean_msg, 'completed', v_now
  ) RETURNING id INTO v_transfer_id;

  INSERT INTO public.points_ledger (
    owner_id, supporter_id, display_nick, delta, reason, note, created_at
  ) VALUES (
    p_owner_id,
    v_from_wallet.id,
    v_from_wallet.display_nick,
    -p_amount,
    'transfer_out',
    CASE
      WHEN v_clean_msg <> '' THEN format('Enviado para %s%s: %s', v_to_wallet.display_nick, CASE WHEN v_fee > 0 THEN format(' (taxa %s)', v_fee) ELSE '' END, v_clean_msg)
      ELSE format('Enviado para %s%s', v_to_wallet.display_nick, CASE WHEN v_fee > 0 THEN format(' (taxa %s)', v_fee) ELSE '' END)
    END,
    v_now
  );

  INSERT INTO public.points_ledger (
    owner_id, supporter_id, display_nick, delta, reason, note, created_at
  ) VALUES (
    p_owner_id,
    v_to_wallet.id,
    v_to_wallet.display_nick,
    v_net,
    'transfer_in',
    CASE
      WHEN v_clean_msg <> '' THEN format('Recebido de %s: %s', v_from_wallet.display_nick, v_clean_msg)
      ELSE format('Recebido de %s', v_from_wallet.display_nick)
    END,
    v_now
  );

  RETURN jsonb_build_object(
    'ok', true,
    'transfer_id', v_transfer_id,
    'from_nick', v_from_wallet.display_nick,
    'to_nick', v_to_wallet.display_nick,
    'gross_amount', p_amount,
    'fee_amount', v_fee,
    'net_amount', v_net,
    'new_balance', v_from_wallet.balance - p_amount
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.execute_supporter_transfer(text, uuid, uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.execute_supporter_transfer(text, uuid, uuid, integer, text) TO service_role;

COMMIT;
