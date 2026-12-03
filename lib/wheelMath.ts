import { WheelSlice } from '@/lib/types';

export function sanitizeHexColor(raw: unknown, fallback = '#E11D48'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

export function sanitizeImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 600);
  if (!trimmed || trimmed.startsWith('//')) return '';
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) return trimmed;
  return '';
}

const DEFAULT_SLICE_COLORS = [
  '#E11D48',
  '#181822',
  '#DAAF37',
  '#4C0519',
  '#9333EA',
  '#1F1622',
];

export function sanitizeSlices(raw: unknown): WheelSlice[] {
  if (!Array.isArray(raw)) return [];
  const out: WheelSlice[] = [];
  for (let i = 0; i < Math.min(raw.length, 24); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const label = String(item.label || '').trim().slice(0, 80);
    if (!label) continue;
    const parsedWeight = Number(item.weight);
    const weight =
      Number.isFinite(parsedWeight) && parsedWeight > 0
        ? Math.min(10000, Math.round(parsedWeight * 100) / 100)
        : 10;
    const bg_color = sanitizeHexColor(
      item.bg_color,
      DEFAULT_SLICE_COLORS[i % DEFAULT_SLICE_COLORS.length]
    );
    const text_color = sanitizeHexColor(item.text_color, '#FFFFFF');
    const bg_image_url = sanitizeImageUrl(item.bg_image_url);

    out.push({
      id:
        typeof item.id === 'string' && item.id.trim().length > 0
          ? item.id.trim().slice(0, 64)
          : crypto.randomUUID(),
      label,
      weight,
      bg_color,
      text_color,
      ...(bg_image_url ? { bg_image_url } : {}),
    });
  }
  return out;
}

// Float uniforme criptograficamente justo em [0, 1) com 53 bits de entropia
function secureUniformFloat(): number {
  const buf = new Uint32Array(2);
  crypto.getRandomValues(buf);
  const high = buf[0] >>> 5; // 27 bits
  const low = buf[1] >>> 6; // 26 bits
  return (high * 67108864 + low) / 9007199254740992; // 2^53
}

// Sorteio ponderado respeitando a % (weight) configurada de cada fatia
export function pickWeightedSliceIndex(slices: WheelSlice[]): number {
  if (slices.length <= 1) return 0;
  const totalWeight = slices.reduce(
    (sum, s) => sum + (Number.isFinite(s.weight) && s.weight > 0 ? s.weight : 0),
    0
  );
  if (totalWeight <= 0) {
    return Math.floor(secureUniformFloat() * slices.length);
  }
  let r = secureUniformFloat() * totalWeight;
  for (let i = 0; i < slices.length; i++) {
    const w = Number.isFinite(slices[i].weight) && slices[i].weight > 0 ? slices[i].weight : 0;
    if (r < w) return i;
    r -= w;
  }
  return slices.length - 1;
}
