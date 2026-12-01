import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { checkRateLimit, tooManyRequests } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const BUCKET_NAME = 'lycoris-media';
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = new Set([
  'image/webp',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/avif',
]);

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

    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: 'Formato inválido. Envie apenas imagens PNG, JPG ou WebP.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'Imagem muito grande (máximo 5 MB).' },
        { status: 400 }
      );
    }

    const ext =
      file.type === 'image/webp'
        ? 'webp'
        : file.type === 'image/png'
        ? 'png'
        : file.type === 'image/gif'
        ? 'gif'
        : 'jpg';
    const path = `supporters/applications/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(path, buffer, {
        contentType: file.type,
        cacheControl: '31536000',
        upsert: false,
      });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const { data: pub } = supabaseAdmin.storage.from(BUCKET_NAME).getPublicUrl(path);
    return NextResponse.json({ url: pub.publicUrl }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Erro ao fazer upload da imagem.' },
      { status: 500 }
    );
  }
}
