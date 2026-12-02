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
  endDateLabel: string;
  dayOffset: number;
  timeRangeLabel: string;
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
      endDateLabel: '',
      dayOffset: 0,
      timeRangeLabel: String(ev.time || '').trim(),
    };
  }

  // Interpreta sempre no fuso de Brasília (BRT, UTC-03:00)
  const startTimeShort = `${timeMatch[1]}:${timeMatch[2]}`;
  const startIso = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T${startTimeShort}:00-03:00`;
  const startMs = Date.parse(startIso);
  if (Number.isNaN(startMs)) {
    return {
      status: 'upcoming',
      startMs: null,
      endMs: null,
      durationMinutes,
      endTimeLabel: '',
      endDateLabel: '',
      dayOffset: 0,
      timeRangeLabel: String(ev.time || '').trim(),
    };
  }

  const endMs = startMs + durationMinutes * 60_000;

  // Calcula data/hora final em BRT (UTC-03:00 fixo)
  const BRT_OFFSET_MS = 3 * 60 * 60 * 1000;
  const startBrt = new Date(startMs - BRT_OFFSET_MS);
  const endBrt = new Date(endMs - BRT_OFFSET_MS);

  const eh = String(endBrt.getUTCHours()).padStart(2, '0');
  const em = String(endBrt.getUTCMinutes()).padStart(2, '0');
  const endTimeLabel = `${eh}:${em}`;

  const endDay = String(endBrt.getUTCDate()).padStart(2, '0');
  const endMonth = String(endBrt.getUTCMonth() + 1).padStart(2, '0');
  const endDateLabel = `${endDay}/${endMonth}`;

  const startDayNum = Math.floor(
    Date.UTC(startBrt.getUTCFullYear(), startBrt.getUTCMonth(), startBrt.getUTCDate()) /
      86_400_000
  );
  const endDayNum = Math.floor(
    Date.UTC(endBrt.getUTCFullYear(), endBrt.getUTCMonth(), endBrt.getUTCDate()) /
      86_400_000
  );
  const dayOffset = Math.max(0, endDayNum - startDayNum);

  const timeRangeLabel =
    dayOffset === 0
      ? `${startTimeShort} – ${endTimeLabel} BRT`
      : dayOffset === 1
      ? `${startTimeShort} BRT → ${endTimeLabel} (+1 dia)`
      : `${startTimeShort} BRT → ${endDateLabel} ${endTimeLabel}`;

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
    endDateLabel,
    dayOffset,
    timeRangeLabel,
  };
}

// Normaliza string de fechamento automático para "YYYY-MM-DDTHH:MM" (horário de Brasília BRT)
export function sanitizeRegistrationClosesAt(raw: unknown): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(trimmed);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const hh = Number(m[4]);
  const mm = Number(m[5]);
  if (y < 2024 || y > 2035 || mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) {
    return null;
  }
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
}

export function formatClosesAtShort(closesAt?: string | null): string {
  const clean = sanitizeRegistrationClosesAt(closesAt);
  if (!clean) return '';
  const [, mo, d, hh, mm] = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(clean) || [];
  if (!mo) return '';
  return `${d}/${mo} às ${hh}:${mm} BRT`;
}

export type EventRegistrationBlockReason = 'open' | 'ended' | 'paused' | 'deadline_passed';

export function getEventRegistrationState(
  ev: {
    date?: string;
    time?: string;
    duration_minutes?: number;
    registrations_paused?: boolean;
    registration_closes_at?: string | null;
  },
  nowMs: number = Date.now()
): {
  open: boolean;
  reason: EventRegistrationBlockReason;
  message: string;
  closesAtFormatted: string;
} {
  const win = getEventWindowStatus(ev, nowMs);
  const cleanClosesAt = sanitizeRegistrationClosesAt(ev.registration_closes_at);
  const closesAtFormatted = formatClosesAtShort(cleanClosesAt);

  if (win.status === 'ended') {
    return {
      open: false,
      reason: 'ended',
      message: 'Este evento já foi encerrado e não aceita novas inscrições.',
      closesAtFormatted,
    };
  }

  if (ev.registrations_paused) {
    return {
      open: false,
      reason: 'paused',
      message: 'As inscrições para este evento estão pausadas no momento.',
      closesAtFormatted,
    };
  }

  if (cleanClosesAt) {
    const closesMs = Date.parse(`${cleanClosesAt}:00-03:00`);
    if (!Number.isNaN(closesMs) && nowMs >= closesMs) {
      return {
        open: false,
        reason: 'deadline_passed',
        message: 'O prazo de inscrições para este evento foi encerrado.',
        closesAtFormatted,
      };
    }
  }

  return {
    open: true,
    reason: 'open',
    message: 'Inscrições abertas',
    closesAtFormatted,
  };
}
