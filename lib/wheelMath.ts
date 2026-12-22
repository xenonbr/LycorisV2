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
      Number.isFinite(parsedWeight) && parsedWeight >= 0
        ? Math.min(10000, Math.round(parsedWeight * 10000) / 10000)
        : 10;
    const bg_color = sanitizeHexColor(
      item.bg_color,
      DEFAULT_SLICE_COLORS[i % DEFAULT_SLICE_COLORS.length]
    );
    const text_color = sanitizeHexColor(item.text_color, '#FFFFFF');
    const bg_image_url = sanitizeImageUrl(item.bg_image_url);
    const bg_image_fit = item.bg_image_fit === 'contain' ? 'contain' : 'cover';
    const rawRot = Number(item.bg_image_rotate);
    const bg_image_rotate = Number.isFinite(rawRot) ? ((Math.round(rawRot) % 360) + 360) % 360 : 0;
    const rawZoom = Number(item.bg_image_zoom);
    const bg_image_zoom = Number.isFinite(rawZoom)
      ? Math.min(250, Math.max(50, Math.round(rawZoom)))
      : 100;
    const rawOffX = Number(item.bg_image_offset_x);
    const bg_image_offset_x = Number.isFinite(rawOffX)
      ? Math.min(120, Math.max(-120, Math.round(rawOffX)))
      : 0;
    const rawOffY = Number(item.bg_image_offset_y);
    const bg_image_offset_y = Number.isFinite(rawOffY)
      ? Math.min(120, Math.max(-120, Math.round(rawOffY)))
      : 0;
    const is_legendary_prize = Boolean(item.is_legendary_prize);
    const is_diamond_prize = !is_legendary_prize && Boolean(item.is_diamond_prize);
    const is_grand_prize = !is_legendary_prize && !is_diamond_prize && Boolean(item.is_grand_prize);
    const is_bronze_prize =
      !is_legendary_prize && !is_diamond_prize && !is_grand_prize && Boolean(item.is_bronze_prize);
    const locked = Boolean(item.locked);
    const rawPtsDelta = Number(item.points_delta);
    const points_delta =
      Number.isFinite(rawPtsDelta) && Math.trunc(rawPtsDelta) !== 0
        ? Math.max(-1000000, Math.min(1000000, Math.trunc(rawPtsDelta)))
        : 0;

    out.push({
      id:
        typeof item.id === 'string' && item.id.trim().length > 0
          ? item.id.trim().slice(0, 64)
          : crypto.randomUUID(),
      label,
      weight,
      bg_color,
      text_color,
      ...(is_legendary_prize ? { is_legendary_prize: true } : {}),
      ...(is_diamond_prize ? { is_diamond_prize: true } : {}),
      ...(is_grand_prize ? { is_grand_prize: true } : {}),
      ...(is_bronze_prize ? { is_bronze_prize: true } : {}),
      ...(locked ? { locked: true } : {}),
      ...(points_delta !== 0 ? { points_delta } : {}),
      ...(bg_image_url
        ? {
            bg_image_url,
            bg_image_fit,
            bg_image_rotate,
            bg_image_zoom,
            bg_image_offset_x,
            bg_image_offset_y,
          }
        : {}),
    });
  }
  return out;
}

export function getSlicePrizeTier(
  slice?: Partial<WheelSlice> | null
): 'bronze' | 'gold' | 'diamond' | 'legendary' | null {
  if (!slice) return null;
  if (slice.is_legendary_prize) return 'legendary';
  if (slice.is_diamond_prize) return 'diamond';
  if (slice.is_grand_prize) return 'gold';
  if (slice.is_bronze_prize) return 'bronze';
  return null;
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
  let lastPositiveIdx = 0;
  for (let i = 0; i < slices.length; i++) {
    const w = Number.isFinite(slices[i].weight) && slices[i].weight > 0 ? slices[i].weight : 0;
    if (w <= 0) continue; // fatias com 0% absoluto NUNCA são sorteadas
    lastPositiveIdx = i;
    if (r < w) return i;
    r -= w;
  }
  return lastPositiveIdx;
}

// Renderiza a imagem personalizada dentro da cunha (fatia) já recortada no Canvas,
// respeitando Preencher (cover), Ajustar para caber (contain), Rotação, Zoom e Posição X/Y.
export function drawSliceImageInWedge(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  slice: WheelSlice,
  cx: number,
  cy: number,
  radius: number,
  midA: number,
  sliceAngle: number
) {
  if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;

  const fit = slice.bg_image_fit === 'contain' ? 'contain' : 'cover';
  const zoom = Math.min(2.5, Math.max(0.5, (Number(slice.bg_image_zoom) || 100) / 100));
  const rotRad = ((Number(slice.bg_image_rotate) || 0) * Math.PI) / 180;
  const offX = (Number(slice.bg_image_offset_x) || 0) * (radius / 250);
  const offY = (Number(slice.bg_image_offset_y) || 0) * (radius / 250);

  const boxW = radius * 0.92;
  const chordH = 2 * radius * Math.sin(Math.min(Math.PI / 2, sliceAngle / 2));
  const boxH = Math.max(radius * 0.42, chordH);

  const baseScale =
    fit === 'contain'
      ? Math.min((boxW * 0.78) / img.naturalWidth, (boxH * 0.85) / img.naturalHeight)
      : Math.max(boxW / img.naturalWidth, boxH / img.naturalHeight);

  const drawW = img.naturalWidth * baseScale * zoom;
  const drawH = img.naturalHeight * baseScale * zoom;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(midA);

  // Centro visual da fatia (entre o medalhão central e a borda externa)
  const anchorX = radius * 0.56 + offX;
  const anchorY = offY;

  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.rotate(rotRad);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  // Véu escuro suave para manter o texto da fatia sempre legível
  const grad = ctx.createLinearGradient(0, 0, radius, 0);
  grad.addColorStop(0, 'rgba(8, 8, 12, 0.65)');
  grad.addColorStop(0.55, 'rgba(8, 8, 12, 0.28)');
  grad.addColorStop(1, 'rgba(8, 8, 12, 0.52)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, -radius, radius, radius * 2);

  ctx.restore();
}
