export type PublishStatus = 'draft' | 'published';

export interface VRChatEvent {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  vrchat_world: string;
  world_url?: string;
  image_url?: string;
  category?: string;
  status?: PublishStatus;
  is_external?: boolean;
  external_platform?: string;
  duration_minutes?: number;
  registrations_paused?: boolean;
  registration_closes_at?: string | null;
  created_by_id?: string;
  created_by_label?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CommentItem {
  id: string;
  image_id: string;
  author_name: string;
  content: string;
  created_at: string;
  admin_seen_at?: string | null;
  ip_tag?: string;
  ip_blocked?: boolean;
}

export interface CommentIdentityBinding {
  ipHash: string;
  ipTag: string;
  authorName: string;
  normalizedName: string;
  updatedAt: string;
  blocked?: boolean;
}

export interface GalleryImage {
  id: string;
  title: string;
  url: string;
  author: string;
  vrchat_world?: string;
  likes: number;
  created_at: string;
  comments?: CommentItem[];
  hidden?: boolean;
  sort_order?: number;
}

export type SupporterCrystalStyle =
  | 'none'
  | 'crimson'
  | 'gold'
  | 'purple'
  | 'blue'
  | 'pink'
  | 'custom';

export type SupporterBadgeIcon =
  | 'none'
  | 'crown'
  | 'sparkles'
  | 'flame'
  | 'heart'
  | 'gem'
  | 'palette'
  | 'video'
  | 'music'
  | 'shield'
  | 'shopping'
  | 'users';

export interface Supporter {
  id?: string;
  name: string;
  url: string;
  tagline: string;
  role: string;
  avatar?: string | null;
  banner_url?: string | null;
  sort_order?: number;
  is_owner?: boolean;
  is_gold_crystal?: boolean;
  crystal_style?: SupporterCrystalStyle;
  crystal_color?: string;
  badge_icon?: SupporterBadgeIcon;
}

export interface SupporterApplication {
  id: string;
  how_found: string;
  why_join: string;
  will_help_grow: string;
  name: string;
  url: string;
  role?: string;
  tagline?: string;
  avatar?: string | null;
  banner_url?: string | null;
  created_at: string;
}

export interface EventRegistration {
  id: string;
  event_id: string;
  name: string;
  username: string;
  notes?: string | null;
  archived?: boolean;
  created_at: string;
}

export interface HeroStat {
  id?: string;
  value: string;
  label: string;
  color?: 'lycoris-400' | 'gothic-gold' | 'white' | 'lycoris-500';
}

export interface HomePageContent {
  // Banner Principal (Hero)
  heroBadge: string;
  heroQuote: string;
  heroBullets: string[];
  heroInviteQuote: string;
  heroCtaText: string;
  heroCtaUrl: string;
  // Seção Sobre / Manifesto da Comunidade
  aboutBadge: string;
  aboutTitleStart: string;
  aboutTitleHighlight: string;
  aboutTitleEnd: string;
  aboutDescription: string;
  block1Title: string;
  block1Description: string;
  block2Title: string;
  block2Description: string;
  brandImageUrl: string;
  brandEyebrow: string;
  brandTitle: string;
  brandSubtitle: string;
}

export interface PartnerStore {
  id: string;
  slug: string;
  name: string;
  badge: string;
  tagline: string;
  description: string;
  logo_url?: string;
  banner_url?: string;
  contact_url: string;
  contact_label: string;
  item_contact_label?: string;
  crystal_style?: SupporterCrystalStyle;
  status?: PublishStatus;
  sort_order?: number;
  created_at: string;
}

export interface SawCatalogItem {
  id: string;
  store_id?: string;
  title: string;
  description: string;
  price: string;
  category: string;
  condition: string;
  image_url: string;
  contact_url: string;
  available: boolean;
  featured?: boolean;
  created_at: string;
}

export interface PendingGalleryPost {
  id: string;
  title: string;
  url: string;
  storage_path?: string;
  author: string;
  vrchat_world: string;
  created_at: string;
}

export type AdminModuleKey =
  | 'events'
  | 'gallery'
  | 'registrations'
  | 'polls'
  | 'giveaways'
  | 'wheels'
  | 'pix_messages'
  | 'points'
  | 'overlays'
  | 'chat_commands'
  | 'supporters'
  | 'stats'
  | 'homepage'
  | 'sawvr'
  | 'submissions'
  | 'comments'
  | 'users'
  | `store:${string}`;

export interface WheelSlice {
  id: string;
  label: string;
  weight: number; // % de chance configurada pelo usuário (> 0)
  bg_color: string;
  bg_image_url?: string;
  bg_image_fit?: 'cover' | 'contain';
  bg_image_rotate?: number; // graus (0–360)
  bg_image_zoom?: number; // porcentagem (50–250, padrão 100)
  bg_image_offset_x?: number; // -120 a 120
  bg_image_offset_y?: number; // -120 a 120
  text_color?: string;
  is_bronze_prize?: boolean;
  is_grand_prize?: boolean; // Ganho Ouro
  is_diamond_prize?: boolean;
  is_legendary_prize?: boolean; // Ganho Legendary (Camaleão)
  points_delta?: number; // pontos ganhos (+) ou perdidos (-) quando cair via PIX
  locked?: boolean; // trava a % da fatia ao usar Nivelar %
}

export interface WheelConfig {
  id: string;
  title: string;
  accent_color: string;
  slices: WheelSlice[];
  webhook_token?: string;
  livepix_enabled: boolean;
  livepix_min_amount: number;
  livepix_multi_spin: boolean;
  livepix_client_id?: string | null;
  livepix_has_secret?: boolean;
  created_by: string;
  created_by_id?: string | null;
  created_at: string;
}

export type WheelDeliveryStatus = 'pending' | 'preparing' | 'shipped' | 'delivered';

export interface WheelSpinRecord {
  id: string;
  wheel_id: string;
  slice_index: number;
  slice_label: string;
  slice_color: string;
  trigger_source: 'manual' | 'livepix' | 'test' | 'shop_redeem' | 'admin_gift';
  donor_name?: string | null;
  amount_brl?: number | null;
  external_event_id?: string | null;
  prize_tier?: 'bronze' | 'gold' | 'diamond' | 'legendary' | null;
  delivery_status?: WheelDeliveryStatus | null;
  delivery_updated_at?: string | null;
  admin_archived?: boolean | null;
  admin_archived_at?: string | null;
  status: 'queued' | 'completed' | 'cancelled';
  created_at: string;
}

export interface PixMessageRecord {
  id: string;
  owner_id: string;
  external_id?: string | null;
  sender_nick: string;
  message: string;
  amount_brl?: number | null;
  source: 'livepix' | 'wheel_webhook' | 'sync' | 'test';
  flagged?: boolean;
  created_at: string;
}

export interface PixIntegrationConfig {
  owner_id: string;
  webhook_token: string;
  livepix_client_id: string;
  livepix_has_secret: boolean;
  inherited_from_wheel?: boolean;
}

export interface PointsConfig {
  owner_id: string;
  currency_name: string;
  currency_symbol: string;
  currency_icon_url?: string | null;
  points_per_brl: number;
  min_pix_amount: number;
  bonus_multiplier: number;
  auto_award_enabled: boolean;
  checkin_enabled?: boolean;
  checkin_daily_points?: number;
  checkin_streak_days?: number;
  checkin_streak_bonus?: number;
  checkin_repeat_bonus?: boolean;
  checkin_streak_progression_enabled?: boolean;
  checkin_streak_step_percent?: number;
  checkin_streak_max_bonus_percent?: number;
  checkin_secret_enabled?: boolean;
  checkin_secret_riddle?: string;
  checkin_secret_answer?: string;
  checkin_secret_bonus?: number;
  checkin_secret_round_id?: string;
  checkin_secret_activated_at?: string | null;
  updated_at?: string;
}

export interface WalletCheckinState {
  enabled: boolean;
  daily_points: number;
  streak_days: number;
  streak_bonus: number;
  repeat_bonus: boolean;
  is_nitro_booster?: boolean;
  progression_enabled?: boolean;
  progression_step_percent?: number;
  progression_max_bonus_percent?: number;
  streak_buff_days?: number;
  progression_bonus_percent?: number;
  progression_week?: number;
  secret_enabled?: boolean;
  secret_riddle?: string;
  secret_bonus?: number;
  secret_unlocked?: boolean;
  secret_round_id?: string;
  today: string;
  claimed_today: boolean;
  current_streak: number;
  best_streak: number;
  total_checkins: number;
  days_until_bonus: number;
  has_earned_bonus?: boolean;
  history_dates: string[];
  bonus_dates: string[];
  drop_dates?: string[];
}

export interface AdminWalletNotification {
  id: string;
  kind:
    | 'points_bonus'
    | 'points_deduct'
    | 'relic_gift'
    | 'ticket_gift'
    | 'transfer_received'
    | 'shop_refund'
    | 'tcg_pack_gift'
    | 'tcg_card_gift';
  title: string;
  message: string;
  points_delta: number;
  relic_key?: string | null;
  quantity?: number;
  discount_percent?: number | null;
  tcg_pack_image_url?: string | null;
  tcg_set_name?: string | null;
  created_at: string;
}

export type SupporterWalletLinkState = 'linked' | 'blocked' | 'pending' | 'unlinked';

export interface SupporterPointsRecord {
  id: string;
  owner_id: string;
  nick_normalized: string;
  display_nick: string;
  balance: number;
  total_earned: number;
  total_spent: number;
  total_brl: number;
  pix_count: number;
  is_nitro_booster?: boolean;
  wallet_link_status?: SupporterWalletLinkState;
  wallet_link_username?: string | null;
  last_activity_at: string;
  created_at: string;
}

export interface PointsLedgerEntry {
  id: string;
  owner_id: string;
  supporter_id: string;
  display_nick: string;
  delta: number;
  reason:
    | 'pix'
    | 'manual_add'
    | 'manual_remove'
    | 'shop_redeem'
    | 'shop_refund'
    | 'daily_checkin'
    | 'transfer_in'
    | 'transfer_out'
    | 'transfer_reversal'
    | 'backfill'
    | 'reset'
    | 'wheel_win'
    | 'wheel_loss'
    | 'grimoire_buy'
    | 'grimoire_use'
    | 'grimoire_curse'
    | 'grimoire_defense'
    | 'grimoire_seal'
    | 'jar_break';
  note: string;
  amount_brl?: number | null;
  external_event_id?: string | null;
  created_at: string;
}

export interface PointsJarConfig {
  owner_id: string;
  enabled: boolean;
  jar_name: string;
  inactivity_days: number;
  break_target_points: number;
  auto_break_enabled: boolean;
  current_points: number;
  total_collected_points: number;
  total_recycled_wallets: number;
  total_breaks: number;
  last_sweep_at: string | null;
  last_break_at: string | null;
  updated_at?: string;
}

export interface PointsJarEntry {
  id: string;
  owner_id?: string;
  source: 'expired_wallet' | 'manual_deposit' | 'grimoire_encounter';
  source_nick?: string | null;
  points_added: number;
  note: string;
  created_at: string;
}

export interface PointsJarBreakRecord {
  id: string;
  owner_id?: string;
  trigger_mode: 'auto' | 'manual';
  total_pool_before: number;
  distributed_total: number;
  recipients_count: number;
  points_per_recipient: number;
  remainder_points: number;
  jar_name: string;
  created_at: string;
}

export interface PointsJarAtRiskWallet {
  id: string;
  display_nick: string;
  balance: number;
  last_activity_at: string;
  days_inactive: number;
  days_remaining: number;
  is_expired: boolean;
}

export interface PublicPointsJarSummary {
  enabled: boolean;
  jar_name: string;
  current_points: number;
  break_target_points: number;
  fill_percent: number;
  auto_break_enabled: boolean;
  inactivity_days: number;
  linked_wallets_count: number;
  estimated_per_user: number;
  total_recycled_wallets: number;
  total_breaks: number;
  last_break_at: string | null;
  recent_entries: Array<{
    id: string;
    source: 'expired_wallet' | 'manual_deposit' | 'grimoire_encounter';
    points_added: number;
    created_at: string;
  }>;
  recent_breaks: PointsJarBreakRecord[];
}

export interface OverlayThemeConfig {
  primary_color: string;
  secondary_color: string;
  card_bg_color: string;
  card_opacity: number; // 0 a 100
  text_primary: string;
  text_secondary: string;
  completion_sound_url?: string;
  is_enabled?: boolean;
  show_donor_name?: boolean;
  last_sim_id?: string;
  last_sim_donor?: string;
  last_sim_amount?: number;
  periodic_enabled?: boolean;
  periodic_interval_seconds?: number; // de quanto em quanto tempo aparece (ex: 300 = 5 min)
  periodic_duration_seconds?: number; // quantos segundos fica visível na tela (ex: 15s)
}

export const DEFAULT_OVERLAY_THEME: OverlayThemeConfig = {
  primary_color: '#E11D48',
  secondary_color: '#DAAF37',
  card_bg_color: '#09090D',
  card_opacity: 88,
  text_primary: '#FFFFFF',
  text_secondary: '#A1A1AA',
};

export interface PixGoal {
  id: string;
  owner_id: string;
  title: string;
  target_amount: number;
  current_amount: number;
  manual_offset: number;
  auto_sync_livepix: boolean;
  started_at: string;
  status: 'active' | 'paused' | 'completed';
  theme_config: OverlayThemeConfig;
  created_at: string;
}

export interface PixathonTimer {
  id: string;
  owner_id: string;
  title: string;
  remaining_seconds: number;
  status: 'idle' | 'running' | 'paused' | 'ended';
  seconds_per_brl: number;
  min_pix_amount: number;
  max_cap_seconds?: number | null;
  last_added_seconds?: number | null;
  last_donor_name?: string | null;
  last_event_id?: string | null;
  last_updated_at: string;
  theme_config: OverlayThemeConfig;
  created_at: string;
}

export interface PixAlertRule {
  id: string;
  owner_id: string;
  name: string;
  min_amount: number;
  max_amount?: number | null;
  sound_url?: string | null;
  media_url?: string | null;
  duration_seconds: number;
  enable_tts: boolean;
  tts_min_amount: number;
  tts_voice?: string | null;
  tts_rate: number;
  trigger_wheel_id?: string | null;
  theme_config: OverlayThemeConfig;
  is_active: boolean;
  created_at: string;
}

export interface PixAlertEvent {
  id: string;
  owner_id: string;
  rule_id?: string | null;
  sender_nick: string;
  amount_brl: number;
  message: string;
  sound_url?: string | null;
  media_url?: string | null;
  duration_seconds: number;
  enable_tts: boolean;
  tts_voice?: string | null;
  tts_rate: number;
  theme_config: OverlayThemeConfig;
  is_test: boolean;
  created_at: string;
}

export interface SupporterWidget {
  id: string;
  owner_id: string;
  title: string;
  mode: 'last_pix' | 'top_supporters' | 'ticker';
  period: 'today' | '7d' | '30d' | 'all';
  limit_items: number;
  ticker_speed: number;
  theme_config: OverlayThemeConfig;
  created_at: string;
}

export interface PointsRankWidget {
  id: string;
  owner_id: string;
  title: string;
  sort_by: 'balance' | 'total_earned';
  limit_items: number;
  is_enabled: boolean;
  theme_config: OverlayThemeConfig;
  created_at: string;
}

export interface StreakRankWidget {
  id: string;
  owner_id: string;
  title: string;
  limit_items: number;
  is_enabled: boolean;
  theme_config: OverlayThemeConfig;
  created_at: string;
}

export interface StreakRankEntry {
  supporter_id: string;
  display_nick: string;
  current_streak: number;
  best_streak: number;
  total_checkins: number;
  total_points_earned: number;
  claimed_today: boolean;
  last_checkin_date: string;
}

export interface CheckinHistoryItem {
  id: string;
  supporter_id: string;
  display_nick: string;
  checkin_date: string;
  streak_day: number;
  base_points: number;
  bonus_points: number;
  total_points: number;
  created_at: string;
}

export interface WalletPrizeDeliveryItem {
  id: string;
  source: 'wheel' | 'shop';
  prize_name: string;
  image_url?: string | null;
  prize_tier?: 'legendary' | 'diamond' | 'gold' | 'bronze' | 'shop' | null;
  wheel_title?: string | null;
  delivery_status: 'pending' | 'preparing' | 'shipped' | 'delivered' | 'refunded';
  delivery_updated_at?: string | null;
  delivery_code?: string | null;
  note?: string | null;
  quantity?: number;
  archived?: boolean;
  created_at: string;
}

export type GiveawayStatus = 'draft' | 'open' | 'closed' | 'finished';
export type GiveawaySpinState = 'idle' | 'spinning' | 'revealed';
export type GiveawayEntryStatus = 'eligible' | 'winner' | 'disqualified';

export interface Giveaway {
  id: string;
  title: string;
  prize_description: string;
  accent_color: string;
  secret_keyword?: string | null;
  requires_keyword?: boolean;
  status: GiveawayStatus;
  created_by: string;
  created_by_id?: string | null;
  spin_id: string | null;
  spin_state: GiveawaySpinState;
  winner_entry_id: string | null;
  winner_index: number | null;
  spin_started_at: string | null;
  created_at: string;
  entries_count?: number;
  eligible_count?: number;
  winner_nick?: string | null;
}

export interface GiveawayEntry {
  id: string;
  giveaway_id: string;
  participant_nick: string;
  ip_hash?: string | null;
  status: GiveawayEntryStatus;
  created_at: string;
}

export interface PollOption {
  id: string;
  label: string;
}

export interface PollVoteRecord {
  id: string;
  poll_id: string;
  option_id: string;
  voter_name: string;
  ip_hash: string;
  ip_tag: string;
  created_at: string;
}

export interface CommunityPoll {
  id: string;
  title: string;
  description?: string;
  options: PollOption[];
  active: boolean;
  show_on_home?: boolean;
  status?: PublishStatus;
  show_results_before_vote?: boolean;
  banner_url?: string;
  logo_url?: string;
  accent_color?: string;
  created_by_id?: string;
  created_by_label?: string;
  created_at: string;
  closes_at?: string | null;
}

export interface AdminAccount {
  id: string;
  label: string;
  password: string;
  modules: Record<AdminModuleKey, boolean>;
  password_changed_by_user?: boolean;
  password_version?: number;
  created_at: string;
}

// Config de acesso: apenas a senha mestra + contas individuais, cada uma com seus próprios módulos liberados
export interface AdminAccessConfig {
  level2Password: string;
  level2PasswordVersion?: number;
  accounts: AdminAccount[];
}

export interface TikTokCommandsConfig {
  points_cmd: string;
  rank_cmd: string;
  cooldown_sec: number;
  display_sec: number;
  wake_rank_overlay: boolean;
  show_user_card: boolean;
}

export interface TikTokIntegrationConfig {
  owner_id: string;
  tiktok_username: string;
  worker_url: string;
  worker_secret: string;
  webhook_token: string;
  is_connected: boolean;
  connection_status: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'offline' | 'error';
  last_error?: string | null;
  last_connected_at?: string | null;
  last_event_at?: string | null;
  commands_config: TikTokCommandsConfig;
  central_worker_enabled?: boolean;
  updated_at?: string;
}

export interface TikTokOverlayEvent {
  id: string;
  owner_id: string;
  event_type: 'rank_wake' | 'points_lookup' | 'chat_command';
  command: string;
  tiktok_user: string;
  tiktok_nickname?: string | null;
  tiktok_avatar?: string | null;
  matched_nick?: string | null;
  points_balance?: number | null;
  points_rank?: number | null;
  display_sec: number;
  created_at: string;
}

export interface PublicShopWheel {
  id: string;
  title: string;
  accent_color: string;
  slices: WheelSlice[];
  livepix_enabled: boolean;
  livepix_min_amount: number;
}

export interface PointsShopConfig {
  owner_id: string;
  shop_key: string;
  previous_shop_key?: string | null;
  shop_title: string;
  shop_subtitle: string;
  redeem_instructions: string;
  banner_url?: string | null;
  accent_color: string;
  is_active: boolean;
  show_ranking: boolean;
  show_super_wins: boolean;
  show_wheel_showcase?: boolean;
  show_feedbacks?: boolean;
  featured_wheel_id?: string | null;
  transfers_enabled?: boolean;
  self_redeem_enabled?: boolean;
  allow_self_create_wallet?: boolean;
  self_create_wallet_requires_approval?: boolean;
  transfer_min_amount?: number;
  transfer_daily_limit?: number;
  transfer_fee_percent?: number;
  livepix_url?: string | null;
  livepix_instructions?: string | null;
  discord_invite_url?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface PointsShopFeedback {
  id: string;
  owner_id: string;
  winner_nick: string;
  prize_name: string;
  prize_tier?: 'legendary' | 'diamond' | 'gold' | 'bronze' | 'shop' | null;
  comment: string;
  image_url: string;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

export interface PointsShopItemVariant {
  id: string;
  label: string;
  price_points: number;
  stock?: number | null;
}

export interface PointsShopItem {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  price_points: number;
  image_url?: string | null;
  badge_label?: string | null;
  stock?: number | null;
  daily_limit?: number | null;
  daily_used_today?: number;
  daily_remaining_today?: number | null;
  variants?: PointsShopItemVariant[];
  reward_type?: 'item' | 'wheel_spin';
  wheel_id?: string | null;
  spin_count?: number;
  allow_merchant_seal?: boolean;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export type PointsShopRedemptionStatus = 'pending' | 'delivered' | 'cancelled';

export interface PointsShopRedemption {
  id: string;
  owner_id: string;
  supporter_nick: string;
  item_id?: string | null;
  item_name: string;
  item_image_url?: string | null;
  price_points: number;
  original_price_points?: number | null;
  discount_percent?: number;
  quantity?: number;
  spins_count?: number;
  variant_id?: string | null;
  variant_label?: string | null;
  status: PointsShopRedemptionStatus;
  note?: string | null;
  delivery_code?: string | null;
  account_id?: string | null;
  supporter_id?: string | null;
  source?: 'admin' | 'self_service';
  refunded_at?: string | null;
  delivered_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export type SupporterLinkStatus = 'unlinked' | 'pending' | 'linked' | 'rejected';

export interface SupporterAccountAdminItem {
  id: string;
  owner_id: string;
  username: string;
  display_name: string;
  supporter_id?: string | null;
  linked_nick?: string | null;
  linked_balance?: number | null;
  linked_is_nitro_booster?: boolean;
  requested_supporter_id?: string | null;
  requested_nick?: string | null;
  requested_balance?: number | null;
  link_status: SupporterLinkStatus;
  is_blocked: boolean;
  last_login_at?: string | null;
  created_at: string;
  ip_tag?: string | null;
  same_ip_count?: number;
  has_device_tracking?: boolean;
}

export interface ShopBanRecord {
  id: string;
  owner_id: string;
  banned_username: string;
  banned_display_name?: string | null;
  banned_wallet_nick?: string | null;
  purged_balance: number;
  ip_tags: string[];
  has_device_cookie: boolean;
  has_fingerprint: boolean;
  reason: string;
  is_active: boolean;
  unbanned_at?: string | null;
  created_at: string;
}

export interface SupporterLinkCodeRecord {
  id: string;
  owner_id: string;
  supporter_id: string;
  supporter_nick?: string | null;
  code: string;
  used_by_account_id?: string | null;
  expires_at: string;
  used_at?: string | null;
  created_at: string;
}

export interface PointsTransferRecord {
  id: string;
  owner_id: string;
  from_supporter_id: string;
  to_supporter_id: string;
  from_account_id?: string | null;
  from_nick: string;
  to_nick: string;
  gross_amount: number;
  fee_amount: number;
  net_amount: number;
  message: string;
  status: 'completed' | 'reversed';
  reversed_at?: string | null;
  created_at: string;
}

export interface GrimoireOverlayWidget {
  id: string;
  owner_id: string;
  title: string;
  duration_seconds: number;
  sound_url?: string | null;
  enable_sound: boolean;
  show_curses: boolean;
  show_defenses: boolean;
  show_buffs: boolean;
  is_enabled: boolean;
  theme_config: OverlayThemeConfig;
  created_at: string;
  updated_at?: string;
}
