import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { CheckinHistoryItem, StreakRankEntry } from '@/lib/types';

function getBrazilDateString(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export interface StreakRankResult {
  today: string;
  yesterday: string;
  activeRanking: StreakRankEntry[];
  history: CheckinHistoryItem[];
  totalActiveCount: number;
  claimedTodayCount: number;
}

/**
 * Calcula o ranking oficial de ofensiva ativa (quem fez check-in hoje ou ontem no fuso de Brasília)
 * e o histórico recente de resgates de check-in de um streamer específico (`ownerId`).
 */
export async function getStreakRankForOwner(
  ownerId: string,
  options?: { historyLimit?: number; rankLimit?: number }
): Promise<StreakRankResult> {
  const today = getBrazilDateString();
  const yesterday = shiftIsoDate(today, -1);

  if (!isSupabaseConfigured || !supabaseAdmin) {
    return {
      today,
      yesterday,
      activeRanking: [],
      history: [],
      totalActiveCount: 0,
      claimedTodayCount: 0,
    };
  }

  const historyLimit = Math.min(200, Math.max(10, options?.historyLimit ?? 80));

  const [checkinsRes, supportersRes] = await Promise.all([
    supabaseAdmin
      .from('supporter_daily_checkins')
      .select('id, supporter_id, checkin_date, streak_day, base_points, bonus_points, total_points, created_at')
      .eq('owner_id', ownerId)
      .order('checkin_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(2000),
    supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick, balance')
      .eq('owner_id', ownerId)
      .limit(1000),
  ]);

  const nickMap = new Map<string, { display_nick: string; balance: number }>();
  for (const s of supportersRes.data || []) {
    nickMap.set(s.id, {
      display_nick: String(s.display_nick || 'Apoiador'),
      balance: Number(s.balance || 0),
    });
  }

  const rows = (checkinsRes.data || []) as {
    id: string;
    supporter_id: string;
    checkin_date: string;
    streak_day: number;
    base_points: number;
    bonus_points: number;
    total_points: number;
    created_at: string;
  }[];

  interface Acc {
    supporter_id: string;
    display_nick: string;
    today_streak: number | null;
    yesterday_streak: number | null;
    best_streak: number;
    total_checkins: number;
    total_points_earned: number;
    last_checkin_date: string;
    last_checkin_at: string;
  }

  const bySupporter = new Map<string, Acc>();

  for (const r of rows) {
    const sup = nickMap.get(r.supporter_id);
    const displayNick = sup?.display_nick || 'Apoiador';
    let acc = bySupporter.get(r.supporter_id);
    if (!acc) {
      acc = {
        supporter_id: r.supporter_id,
        display_nick: displayNick,
        today_streak: null,
        yesterday_streak: null,
        best_streak: 0,
        total_checkins: 0,
        total_points_earned: 0,
        last_checkin_date: r.checkin_date,
        last_checkin_at: r.created_at,
      };
      bySupporter.set(r.supporter_id, acc);
    }

    const sDay = Number(r.streak_day || 1);
    if (r.checkin_date === today) {
      acc.today_streak = Math.max(acc.today_streak ?? 0, sDay);
    } else if (r.checkin_date === yesterday) {
      acc.yesterday_streak = Math.max(acc.yesterday_streak ?? 0, sDay);
    }

    acc.best_streak = Math.max(acc.best_streak, sDay);
    acc.total_checkins += 1;
    acc.total_points_earned += Number(r.total_points || 0);
    if (r.checkin_date > acc.last_checkin_date) {
      acc.last_checkin_date = r.checkin_date;
      acc.last_checkin_at = r.created_at;
    }
  }

  const activeAll: StreakRankEntry[] = [];
  let claimedTodayCount = 0;

  bySupporter.forEach((acc) => {
    const claimedToday = acc.today_streak !== null;
    const currentStreak = claimedToday
      ? acc.today_streak || 1
      : acc.yesterday_streak !== null
      ? acc.yesterday_streak || 1
      : 0;

    if (claimedToday) claimedTodayCount += 1;

    if (currentStreak > 0) {
      activeAll.push({
        supporter_id: acc.supporter_id,
        display_nick: acc.display_nick,
        current_streak: currentStreak,
        best_streak: acc.best_streak,
        total_checkins: acc.total_checkins,
        total_points_earned: acc.total_points_earned,
        claimed_today: claimedToday,
        last_checkin_date: acc.last_checkin_date,
      });
    }
  });

  activeAll.sort((a, b) => {
    if (b.current_streak !== a.current_streak) return b.current_streak - a.current_streak;
    if (a.claimed_today !== b.claimed_today) return a.claimed_today ? -1 : 1;
    if (b.best_streak !== a.best_streak) return b.best_streak - a.best_streak;
    if (b.total_checkins !== a.total_checkins) return b.total_checkins - a.total_checkins;
    return a.display_nick.localeCompare(b.display_nick);
  });

  const activeRanking =
    options?.rankLimit && options.rankLimit > 0 ? activeAll.slice(0, options.rankLimit) : activeAll;

  const history: CheckinHistoryItem[] = rows.slice(0, historyLimit).map((r) => ({
    id: r.id,
    supporter_id: r.supporter_id,
    display_nick: nickMap.get(r.supporter_id)?.display_nick || 'Apoiador',
    checkin_date: r.checkin_date,
    streak_day: Number(r.streak_day || 1),
    base_points: Number(r.base_points || 0),
    bonus_points: Number(r.bonus_points || 0),
    total_points: Number(r.total_points || 0),
    created_at: r.created_at,
  }));

  return {
    today,
    yesterday,
    activeRanking,
    history,
    totalActiveCount: activeAll.length,
    claimedTodayCount,
  };
}
