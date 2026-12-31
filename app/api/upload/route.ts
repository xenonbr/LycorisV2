import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import {
  isAdminRequest,
  resolveAdminSession,
  canAccessAdminModule,
  canAccessAnyPartnerStore,
  unauthorized,
  forbiddenMaster,
} from '@/lib/auth';
import {
  TCG_PRIVATE_BUCKET,
  TCG_PRIVATE_PREFIX,
  ensurePrivateTcgBucket,
  sanitizeStorageSegment,
} from '@/lib/tcgStorage';
import { AdminModuleKey } from '@/lib/types';

export const dynamic = 'force-dynamic';

const BUCKET_NAME = 'lycoris-media';
const ALLOWED_FOLDERS = new Set([
  'events',
  'gallery',
  'supporters',
  'sawvr',
  'homepage',
  'polls',
  'giveaways',
  'wheels',
  'overlays',
  'points',
  'tcg_cards',
]);
// Cada pasta de upload só pode ser usada por quem tem o módulo correspondente liberado
const FOLDER_MODULE: Record<string, AdminModuleKey> = {
  events: 'events',
  gallery: 'gallery',
  supporters: 'supporters',
  sawvr: 'sawvr',
  homepage: 'homepage',
  polls: 'polls',
  giveaways: 'giveaways',
  wheels: 'wheels',
  overlays: 'overlays',
  points: 'points',
  tcg_cards: 'points',
};

function detectMediaFormat(
  buf: Buffer
): 'webp' | 'png' | 'jpg' | 'gif' | 'mp3' | 'wav' | 'ogg' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return 'gif';
  }
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'webp';
  }
  // Áudio WAV (RIFF....WAVE)
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x41 &&
    buf[10] === 0x56 &&
    buf[11] === 0x45
  ) {
    return 'wav';
  }
  // Áudio OGG (OggS)
  if (buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53) {
    return 'ogg';
  }
  // Áudio MP3 (ID3 tag ou frame sync 0xFF 0xFB/0xF3/0xF2)
  if (
    (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) ||
    (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
  ) {
    return 'mp3';
  }
  return null;
}

async function ensureBucket() {
  if (!supabaseAdmin) return;
  const { data: buckets } = await supabaseAdmin.storage.listBuckets();
  const exists = buckets?.some((b) => b.name === BUCKET_NAME);
  if (!exists) {
    await supabaseAdmin.storage.createBucket(BUCKET_NAME, {
      public: true,
      fileSizeLimit: 10 * 1024 * 1024,
      allowedMimeTypes: [
        'image/webp',
        'image/jpeg',
        'image/png',
        'image/gif',
        'application/json',
      ],
    });
  }
}

export async function POST(request: Request) {
  if (!isAdminRequest(request)) return unauthorized();

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const rawFolder = String(formData.get('folder') || 'gallery').toLowerCase().trim();
    // Whitelist estrita de pastas para impedir escrita em settings/ ou path traversal
    const folder = ALLOWED_FOLDERS.has(rawFolder) ? rawFolder : 'gallery';

    if (folder === 'sawvr') {
      if (!(await canAccessAnyPartnerStore(request))) {
        return forbiddenMaster();
      }
    } else if (!(await canAccessAdminModule(request, FOLDER_MODULE[folder]))) {
      return forbiddenMaster();
    }

    if (!file) {
      return NextResponse.json({ error: 'Nenhum arquivo enviado.' }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'O arquivo excede o tamanho máximo de 10MB.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Validação real de magic bytes para impedir upload de scripts/HTML/SVG disfarçados
    const ext = detectMediaFormat(buffer);
    const isAudio = ext === 'mp3' || ext === 'wav' || ext === 'ogg';
    if (isAudio && buffer.length > 3 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'O áudio excede o limite de 3MB para alertas. Use um trecho mais curto ou MP3/OGG.' },
        { status: 400 }
      );
    }
    if (!ext || (isAudio && folder !== 'overlays')) {
      return NextResponse.json(
        {
          error:
            folder === 'overlays'
              ? 'Arquivo inválido. Aceitamos imagens (WebP, PNG, JPG, GIF) ou áudios (MP3, WAV, OGG).'
              : 'Arquivo inválido. Apenas imagens reais (WebP, PNG, JPG, GIF) são aceitas.',
        },
        { status: 400 }
      );
    }

    const mimeType =
      ext === 'webp'
        ? 'image/webp'
        : ext === 'png'
        ? 'image/png'
        : ext === 'gif'
        ? 'image/gif'
        : ext === 'mp3'
        ? 'audio/mpeg'
        : ext === 'wav'
        ? 'audio/wav'
        : ext === 'ogg'
        ? 'audio/ogg'
        : 'image/jpeg';

    if (isSupabaseConfigured && supabaseAdmin) {
      if (folder === 'tcg_cards') {
        const session = await resolveAdminSession(request);
        const safeOwner = sanitizeStorageSegment(session?.accountId || 'master');
        await ensurePrivateTcgBucket();

        const filePath = `${safeOwner}/${Date.now()}-${crypto.randomUUID().slice(0, 12)}.${ext}`;
        const { error: uploadError } = await supabaseAdmin.storage
          .from(TCG_PRIVATE_BUCKET)
          .upload(filePath, buffer, {
            contentType: mimeType,
            cacheControl: '31536000',
            upsert: false,
          });

        if (uploadError) {
          return NextResponse.json(
            { error: 'Falha ao salvar carta no cofre privado.' },
            { status: 400 }
          );
        }

        const { data: signedData } = await supabaseAdmin.storage
          .from(TCG_PRIVATE_BUCKET)
          .createSignedUrl(filePath, 3600);

        return NextResponse.json({
          url: `${TCG_PRIVATE_PREFIX}${filePath}`,
          previewUrl: signedData?.signedUrl || null,
          size: buffer.length,
          path: filePath,
        });
      }

      await ensureBucket();

      const filePath = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
      const { error: uploadError } = await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .upload(filePath, buffer, {
          contentType: mimeType,
          cacheControl: '31536000',
          upsert: false,
        });

      if (uploadError) {
        return NextResponse.json({ error: 'Falha ao salvar imagem no armazenamento.' }, { status: 400 });
      }

      const { data: publicUrlData } = supabaseAdmin.storage
        .from(BUCKET_NAME)
        .getPublicUrl(filePath);

      return NextResponse.json({
        url: publicUrlData.publicUrl,
        size: buffer.length,
        path: filePath,
      });
    }

    const base64 = buffer.toString('base64');
    return NextResponse.json({
      url: `data:${mimeType};base64,${base64}`,
      size: buffer.length,
    });
  } catch {
    return NextResponse.json(
      { error: 'Erro interno ao fazer upload da imagem.' },
      { status: 500 }
    );
  }
}
