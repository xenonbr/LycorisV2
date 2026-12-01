import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { checkRateLimit, tooManyRequests } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const BUCKET_NAME = 'lycoris-media';
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

// Validação real de assinatura binária (magic bytes) para impedir upload de HTML/SVG/scripts disfarçados
function detectImageFormat(buf: Buffer): 'webp' | 'png' | 'jpg' | 'gif' | null {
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
  return null;
}

// Upload público restrito para logo/banner de solicitações de filiação de criadores
export async function POST(request: Request) {
  const rl = checkRateLimit(request, 'supporter-app-upload', 10, 60_000);
  if (!rl.allowed) return tooManyRequests(rl.retryAfterSec);

  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json(
      { error: 'Armazenamento de imagens indisponível no momento.' },
      { status: 503 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Nenhum arquivo de imagem enviado.' }, { status: 400 });
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'Imagem muito grande (máximo 5 MB).' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = detectImageFormat(buffer);
    if (!detected) {
      return NextResponse.json(
        { error: 'Arquivo inválido. Apenas imagens reais (WebP, PNG, JPG ou GIF) são aceitas.' },
        { status: 400 }
      );
    }

    const mimeType =
      detected === 'webp'
        ? 'image/webp'
        : detected === 'png'
        ? 'image/png'
        : detected === 'gif'
        ? 'image/gif'
        : 'image/jpeg';

    const path = `supporters/applications/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${detected}`;

    const { error } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(path, buffer, {
        contentType: mimeType,
        cacheControl: '31536000',
        upsert: false,
      });

    if (error) {
      return NextResponse.json({ error: 'Falha ao salvar imagem no armazenamento.' }, { status: 400 });
    }

    const { data: pub } = supabaseAdmin.storage.from(BUCKET_NAME).getPublicUrl(path);
    return NextResponse.json({ url: pub.publicUrl }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Erro interno ao fazer upload da imagem.' },
      { status: 500 }
    );
  }
}
