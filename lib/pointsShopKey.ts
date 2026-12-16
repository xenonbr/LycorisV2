import { randomBytes } from 'crypto';
import { supabaseAdmin } from '@/lib/supabase';

const LEGACY_RANDOM_KEY_RE = /^lyc-[0-9a-f]{10}$/i;
const DRAFT_KEY_RE = /^rascunho-[0-9a-f]{8}$/i;

/**
 * Converte o nome da moeda (ex.: "Lycoris", "Pétalas", "Pratu Coins") em um slug limpo de URL
 * (ex.: "lycoris", "petalas", "pratu-coins").
 */
export function slugifyCurrencyShopKey(currencyName: string): string {
  const slug = String(currencyName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');

  return slug;
}

export function isLegacyRandomShopKey(shopKey?: string | null): boolean {
  return Boolean(shopKey && LEGACY_RANDOM_KEY_RE.test(shopKey.trim()));
}

export function isDraftShopKey(shopKey?: string | null): boolean {
  return Boolean(shopKey && DRAFT_KEY_RE.test(shopKey.trim()));
}

export function generateDraftShopKey(): string {
  return `rascunho-${randomBytes(4).toString('hex')}`;
}

/**
 * Encontra um `shop_key` único baseado no nome da moeda da conta (evitando colisões multi-tenant).
 * Se outra conta já usar "petalas", gera "petalas-2", "petalas-3", etc.
 */
export async function resolveUniqueShopKeyForCurrency(
  ownerId: string,
  currencyName: string
): Promise<string> {
  const baseSlug = slugifyCurrencyShopKey(currencyName);
  const fallbackSlug = `loja-${randomBytes(3).toString('hex')}`;
  const rootSlug = baseSlug || fallbackSlug;

  if (!supabaseAdmin) return rootSlug;

  const { data: existingRows } = await supabaseAdmin
    .from('points_shop_config')
    .select('owner_id, shop_key');

  const takenByOthers = new Set<string>();
  for (const row of existingRows || []) {
    if (row.owner_id !== ownerId && row.shop_key && !isDraftShopKey(row.shop_key)) {
      takenByOthers.add(String(row.shop_key).toLowerCase());
    }
  }

  if (!takenByOthers.has(rootSlug)) {
    return rootSlug;
  }

  for (let suffix = 2; suffix <= 999; suffix++) {
    const candidate = `${rootSlug.slice(0, 35)}-${suffix}`;
    if (!takenByOthers.has(candidate)) {
      return candidate;
    }
  }

  return `${rootSlug.slice(0, 32)}-${randomBytes(3).toString('hex')}`;
}

/**
 * Atualiza o `shop_key` da loja da conta para acompanhar o nome da moeda (salvando a chave
 * anterior em `previous_shop_key` apenas quando a loja já estava ativa com um link real).
 */
export async function syncShopKeyWithCurrency(
  ownerId: string,
  currencyName: string
): Promise<string | null> {
  if (!supabaseAdmin) return null;

  const { data: shop } = await supabaseAdmin
    .from('points_shop_config')
    .select('owner_id, shop_key, previous_shop_key, is_active')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (!shop) return null;

  const nextKey = await resolveUniqueShopKeyForCurrency(ownerId, currencyName);
  if (shop.shop_key === nextKey) return nextKey;

  const shouldRememberPrevious =
    Boolean(shop.is_active) &&
    Boolean(shop.shop_key) &&
    !isDraftShopKey(shop.shop_key) &&
    !isLegacyRandomShopKey(shop.shop_key);

  const { data: updated } = await supabaseAdmin
    .from('points_shop_config')
    .update({
      shop_key: nextKey,
      previous_shop_key: shouldRememberPrevious
        ? shop.shop_key
        : shop.previous_shop_key || null,
      updated_at: new Date().toISOString(),
    })
    .eq('owner_id', ownerId)
    .select('shop_key')
    .maybeSingle();

  return updated?.shop_key || nextKey;
}
