import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import {
  isMasterAdminSessionValid,
  forbiddenMaster,
  checkRateLimit,
  tooManyRequests,
} from '@/lib/auth';
import { SupporterApplication } from '@/lib/types';

export const dynamic = 'force-dynamic';

const PRIVATE_BUCKET = 'lycoris-private';
const APPLICATIONS_PATH = 'settings/supporter-applications.json';

let localApplications: SupporterApplication[] = [];

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

async function getApplications(): Promise<SupporterApplication[]> {
  if (isSupabaseConfigured && supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin.storage
        .from(PRIVATE_BUCKET)
        .download(APPLICATIONS_PATH);
      if (!error && data) {
        const parsed = JSON.parse(await data.text());
        if (Array.isArray(parsed)) {
          localApplications = parsed;
          return parsed;
        }
      }
    } catch {
      // Arquivo ainda não existe
    }
  }
  return localApplications;
}

async function saveApplications(list: SupporterApplication[]): Promise<void> {
  localApplications = list;
  if (isSupabaseConfigured && supabaseAdmin) {
    const buffer = Buffer.from(JSON.stringify(list, null, 2), 'utf-8');
    await supabaseAdmin.storage
      .from(PRIVATE_BUCKET)
      .upload(APPLICATIONS_PATH, buffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true,
      });
  }
}

// GET (Exclusivo Admin Mestre): lista todas as solicitações de filiação pendentes
export async function GET(request: Request) {
  if (!(await isMasterAdminSessionValid(request))) return forbiddenMaster();
  const list = await getApplications();
  return NextResponse.json(list);
}

// POST (Público): criador envia questionário + pré-cadastro de apoiador
export async function POST(request: Request) {
  const rl = checkRateLimit(request, 'supporter-application', 5, 10 * 60_000);
  if (!rl.allowed) return tooManyRequests(rl.retryAfterSec);

  try {
    const body = await request.json();

    const how_found = String(body.how_found || '').trim().slice(0, 400);
    const why_join = String(body.why_join || '').trim().slice(0, 600);
    const will_help_grow = String(body.will_help_grow || '').trim().slice(0, 500);
    const name = String(body.name || '').trim().slice(0, 80);
    const url = String(body.url || '').trim().slice(0, 300);
    const role = String(body.role || 'Criador Parceiro').trim().slice(0, 60) || 'Criador Parceiro';
    const tagline = String(body.tagline || '').trim().slice(0, 180);
    const avatarRaw = String(body.avatar || '').trim().slice(0, 500);
    const bannerRaw = String(body.banner_url || '').trim().slice(0, 500);

    if (how_found.length < 2 || why_join.length < 3 || will_help_grow.length < 2) {
      return NextResponse.json(
        { error: 'Por favor, responda todas as 3 perguntas do questionário de filiação.' },
        { status: 400 }
      );
    }

    if (!name || !isValidHttpUrl(url)) {
      return NextResponse.json(
        { error: 'Informe seu nome e um link válido do projeto (começando com https://).' },
        { status: 400 }
      );
    }

    const avatar = avatarRaw && isValidHttpUrl(avatarRaw) ? avatarRaw : null;
    const banner_url = bannerRaw && isValidHttpUrl(bannerRaw) ? bannerRaw : null;

    const application: SupporterApplication = {
      id: crypto.randomUUID(),
      how_found,
      why_join,
      will_help_grow,
      name,
      url,
      role,
      tagline,
      avatar,
      banner_url,
      created_at: new Date().toISOString(),
    };

    const current = await getApplications();
    const updated = [application, ...current].slice(0, 200);
    await saveApplications(updated);

    return NextResponse.json(
      {
        success: true,
        id: application.id,
        message: 'Solicitação de filiação enviada com sucesso! O Administrador Mestre irá analisá-la em breve.',
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Erro ao enviar solicitação de filiação' },
      { status: 500 }
    );
  }
}

// DELETE (Exclusivo Admin Mestre): recusa ou remove solicitação concluída da fila
export async function DELETE(request: Request) {
  if (!(await isMasterAdminSessionValid(request))) return forbiddenMaster();

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'ID da solicitação é obrigatório.' }, { status: 400 });
  }

  const current = await getApplications();
  const next = current.filter((a) => a.id !== id);
  await saveApplications(next);

  return NextResponse.json({ success: true });
}
