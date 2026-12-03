import { randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { fetchLivePixMessages, recordPixMessage } from '@/lib/livepix';

export const dynamic = 'force-dynamic';

async function getOrCreateIntegration(ownerId: string) {
  if (!supabaseAdmin) return null;
  const { data: existing } = await supabaseAdmin
    .from('pix_integrations')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (existing) return existing;

  const token = randomBytes(18).toString('hex');
  const { data: created } = await supabaseAdmin
    .from('pix_integrations')
    .insert({
      owner_id: ownerId,
      webhook_token: token,
    })
    .select('*')
    .single();

  return created || null;
}

// Busca credenciais LivePix da conta (ou herda automaticamente da Wheel of Fortune se já configurada)
async function resolveOwnerLivePixCredentials(ownerId: string, isMaster: boolean) {
  if (!supabaseAdmin) return null;

  const { data: integration } = await supabaseAdmin
    .from('pix_integrations')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (
    integration?.livepix_client_id &&
    integration?.livepix_client_secret &&
    integration.livepix_client_id.trim() &&
    integration.livepix_client_secret.trim()
  ) {
    return {
      clientId: integration.livepix_client_id.trim(),
      clientSecret: integration.livepix_client_secret.trim(),
      inheritedFromWheel: false,
    };
  }

  let wheelQuery = supabaseAdmin
    .from('wheel_configs')
    .select('livepix_client_id, livepix_client_secret, created_by_id')
    .not('livepix_client_id', 'is', null)
    .not('livepix_client_secret', 'is', null)
    .order('created_at', { ascending: false })
    .limit(5);

  if (!isMaster) {
    wheelQuery = wheelQuery.eq('created_by_id', ownerId);
  }

  const { data: wheels } = await wheelQuery;
  const match = (wheels || []).find(
    (w) =>
      typeof w.livepix_client_id === 'string' &&
      w.livepix_client_id.trim() &&
      typeof w.livepix_client_secret === 'string' &&
      w.livepix_client_secret.trim()
  );

  if (match) {
    return {
      clientId: match.livepix_client_id.trim(),
      clientSecret: match.livepix_client_secret.trim(),
      inheritedFromWheel: true,
    };
  }

  return null;
}

export async function GET(request: Request) {
  const session = await resolveAdminSession(request);
  if (
    !session ||
    (!session.isMaster && !session.modules.pix_messages && !session.modules.wheels)
  ) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const ownerId = session.accountId || 'master';
  const integration = await getOrCreateIntegration(ownerId);
  const creds = await resolveOwnerLivePixCredentials(ownerId, session.isMaster);

  let msgQuery = supabaseAdmin
    .from('pix_messages')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(120);

  if (!session.isMaster) {
    msgQuery = msgQuery.eq('owner_id', ownerId);
  }

  const { data: messages, error } = await msgQuery;
  if (error) {
    return NextResponse.json(
      { error: 'Erro ao carregar mensagens PIX.', details: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({
    messages: messages || [],
    integration: {
      owner_id: ownerId,
      webhook_token: integration?.webhook_token || '',
      livepix_client_id:
        integration?.livepix_client_id || (creds?.inheritedFromWheel ? creds.clientId : ''),
      livepix_has_secret: Boolean(
        integration?.livepix_client_secret || creds?.clientSecret
      ),
      inherited_from_wheel: Boolean(
        !integration?.livepix_client_secret && creds?.inheritedFromWheel
      ),
    },
  });
}

export async function POST(request: Request) {
  const session = await resolveAdminSession(request);
  if (
    !session ||
    (!session.isMaster && !session.modules.pix_messages && !session.modules.wheels)
  ) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const ownerId = session.accountId || 'master';

  try {
    const body = await request.json();
    const action = String(body.action || 'sync').trim();

    if (action === 'save_config') {
      await getOrCreateIntegration(ownerId);
      const patch: Record<string, unknown> = {};
      if (body.livepix_client_id !== undefined) {
        patch.livepix_client_id =
          String(body.livepix_client_id || '').trim().slice(0, 160) || null;
      }
      if (body.clear_secret === true) {
        patch.livepix_client_secret = null;
      } else if (
        typeof body.livepix_client_secret === 'string' &&
        body.livepix_client_secret.trim().length > 0
      ) {
        patch.livepix_client_secret = body.livepix_client_secret.trim().slice(0, 240);
      }

      const { error } = await supabaseAdmin
        .from('pix_integrations')
        .update(patch)
        .eq('owner_id', ownerId);

      if (error) {
        return NextResponse.json(
          { error: 'Erro ao salvar credenciais LivePix.' },
          { status: 500 }
        );
      }
      return NextResponse.json({ saved: true });
    }

    if (action === 'test') {
      const senderNick = String(body.sender_nick || 'Apoiador_Teste').trim().slice(0, 80);
      const message = String(
        body.message || 'Salve Lycoris Garden! Testando o registro de Mensagens PIX ao vivo!'
      )
        .trim()
        .slice(0, 600);
      const amountRaw = Number(body.amount_brl ?? 10);
      const amountBrl =
        Number.isFinite(amountRaw) && amountRaw > 0
          ? Math.round(amountRaw * 100) / 100
          : 10;

      await recordPixMessage({
        ownerId,
        senderNick,
        message,
        amountBrl,
        source: 'test',
      });

      return NextResponse.json({ ok: true }, { status: 201 });
    }

    if (action === 'sync') {
      const creds = await resolveOwnerLivePixCredentials(ownerId, session.isMaster);
      if (!creds) {
        return NextResponse.json(
          {
            error:
              'Configure seu LivePix Client ID e Client Secret (aqui ou na Wheel of Fortune) para sincronizar mensagens recentes.',
          },
          { status: 400 }
        );
      }

      const { messages, error } = await fetchLivePixMessages(
        creds.clientId,
        creds.clientSecret,
        40
      );
      if (error) {
        return NextResponse.json({ error }, { status: 400 });
      }

      let imported = 0;
      for (const m of messages) {
        const inserted = await recordPixMessage({
          ownerId,
          externalId: m.id,
          senderNick: m.username,
          message: m.message,
          amountBrl: m.amountBrl,
          source: 'sync',
          flagged: m.flagged,
          createdAt: m.createdAt,
        });
        if (inserted) imported++;
      }

      return NextResponse.json({
        synced: true,
        fetched: messages.length,
        imported,
      });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Erro ao processar solicitação.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.pix_messages)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const id = String(url.searchParams.get('id') || '').trim();
  const clearAll = url.searchParams.get('all') === '1';
  const ownerId = session.accountId || 'master';

  if (clearAll) {
    let q = supabaseAdmin.from('pix_messages').delete();
    if (!session.isMaster) {
      q = q.eq('owner_id', ownerId);
    } else {
      q = q.neq('id', '00000000-0000-0000-0000-000000000000');
    }
    await q;
    return NextResponse.json({ cleared: true });
  }

  if (!id) {
    return NextResponse.json({ error: 'ID da mensagem é obrigatório.' }, { status: 400 });
  }

  let q = supabaseAdmin.from('pix_messages').delete().eq('id', id);
  if (!session.isMaster) {
    q = q.eq('owner_id', ownerId);
  }
  const { error } = await q;
  if (error) {
    return NextResponse.json({ error: 'Erro ao excluir mensagem.' }, { status: 500 });
  }

  return NextResponse.json({ deletedId: id });
}
