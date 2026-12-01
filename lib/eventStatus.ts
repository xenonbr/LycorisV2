export const DEFAULT_EVENT_DURATION_MINUTES = 120;

export const EVENT_DURATION_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 30, label: '30 minutos' },
  { minutes: 60, label: '1 hora' },
  { minutes: 90, label: '1h 30min' },
  { minutes: 120, label: '2 horas (Padrão)' },
  { minutes: 180, label: '3 horas' },
  { minutes: 240, label: '4 horas' },
  { minutes: 360, label: '6 horas' },
  { minutes: 480, label: '8 horas' },
  { minutes: 720, label: '12 horas' },
  { minutes: 1440, label: '24 horas' },
];

export type EventWindowState = 'live' | 'upcoming' | 'ended';

export function sanitizeDurationMinutes(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 15) return DEFAULT_EVENT_DURATION_MINUTES;
  return Math.min(1440, Math.round(n));
}

export function formatDurationLabel(minutes?: number): string {
  const m = sanitizeDurationMinutes(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}min` : `${h}h`;
}

export function getEventWindowStatus(
  ev: { date?: string; time?: string; duration_minutes?: number },
  nowMs: number = Date.now()
): {
  status: EventWindowState;
  startMs: number | null;
  endMs: number | null;
  durationMinutes: number;
  endTimeLabel: string;
} {
  const durationMinutes = sanitizeDurationMinutes(ev.duration_minutes);
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ev.date || '').trim());
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)/.exec(String(ev.time || '').trim());

  if (!dateMatch || !timeMatch) {
    return {
      status: 'upcoming',
      startMs: null,
      endMs: null,
      durationMinutes,
      endTimeLabel: '',
    };
  }

  // Interpreta sempre no fuso de Brasília (BRT, UTC-03:00)
  const startIso = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T${timeMatch[1]}:${timeMatch[2]}:00-03:00`;
  const startMs = Date.parse(startIso);
  if (Number.isNaN(startMs)) {
    return {
      status: 'upcoming',
      startMs: null,
      endMs: null,
      durationMinutes,
      endTimeLabel: '',
    };
  }

  const endMs = startMs + durationMinutes * 60_000;

  let endTimeLabel = '';
  try {
    endTimeLabel = new Date(endMs).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    });
  } catch {
    const endMinutesOfDay = (Number(timeMatch[1]) * 60 + Number(timeMatch[2]) + durationMinutes) % 1440;
    const eh = String(Math.floor(endMinutesOfDay / 60)).padStart(2, '0');
    const em = String(endMinutesOfDay % 60).padStart(2, '0');
    endTimeLabel = `${eh}:${em}`;
  }

  let status: EventWindowState = 'upcoming';
  if (nowMs >= startMs && nowMs <= endMs) {
    status = 'live';
  } else if (nowMs > endMs) {
    status = 'ended';
  }

  return {
    status,
    startMs,
    endMs,
    durationMinutes,
    endTimeLabel,
  };
}
