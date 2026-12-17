import { NextResponse } from 'next/server';
import {
  getAdminAccessConfig,
  saveAdminAccessConfig,
  resolveAdminSession,
  isMasterAdminSessionValid,
  createAdminToken,
  createMasterToken,
  unauthorized,
  forbiddenMaster,
  buildModules,
  safeEqual,
  checkRateLimit,
  tooManyRequests,
} from '@/lib/auth';
import { AdminAccount } from '@/lib/types';

export const dynamic = 'force-dynamic';

// GET:
// - Admin mestre: retorna a senha mestra + todas as contas individuais com seus módulos
// - Conta individual: retorna apenas os módulos liberados para ela (nunca expõe senhas)
export async function GET(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session) return unauthorized();

  if (!session.isMaster) {
    const config = await getAdminAccessConfig();
    const myAcc = config.accounts.find((a) => a.id === session.accountId);
    return NextResponse.json({
      myModules: session.modules,
      label: session.label,
      accountId: session.accountId,
      isMaster: false,
      needsPasswordChange: !Boolean(myAcc?.password_changed_by_user),
    });
  }

  const config = await getAdminAccessConfig();
  return NextResponse.json({
    ...config,
    myModules: session.modules,
    label: session.label,
    accountId: session.accountId,
    isMaster: true,
  });
}

// PUT: apenas o Admin mestre altera a senha mestra e gerencia contas/permissões individuais
export async function PUT(request: Request) {
  if (!(await isMasterAdminSessionValid(request))) return forbiddenMaster();

  try {
    const body = await request.json();
    const current = await getAdminAccessConfig();

    const nextMaster =
      typeof body.level2Password === 'string' && body.level2Password.trim().length >= 3
        ? body.level2Password.trim()
        : current.level2Password;
    const masterPasswordChanged = !safeEqual(nextMaster, current.level2Password || '');
    const nextMasterVersion = masterPasswordChanged
      ? (current.level2PasswordVersion || 1) + 1
      : current.level2PasswordVersion || 1;

    let nextAccounts: AdminAccount[] = current.accounts;

    if (Array.isArray(body.accounts)) {
      const cleaned: AdminAccount[] = [];
      const seenPasswords = new Set<string>([nextMaster]);

      for (const item of body.accounts) {
        const password = String(item?.password || '').trim();
        const label = String(item?.label || '').trim().slice(0, 60);

        if (!label) {
          return NextResponse.json(
            { error: 'Toda conta precisa de um nome de identificação.' },
            { status: 400 }
          );
        }
        if (password.length < 3) {
          return NextResponse.json(
            { error: `A senha da conta "${label}" precisa ter pelo menos 3 caracteres.` },
            { status: 400 }
          );
        }
        if (seenPasswords.has(password)) {
          return NextResponse.json(
            {
              error: `A senha da conta "${label}" já está em uso (outra conta ou a senha mestra). Escolha uma senha diferente.`,
            },
            { status: 409 }
          );
        }
        seenPasswords.add(password);

        const existingAcc = current.accounts.find((a) => a.id === String(item?.id || ''));
        const passwordWasResetByAdmin = !existingAcc || !safeEqual(existingAcc.password, password);
        const nextVersion = existingAcc
          ? passwordWasResetByAdmin
            ? (existingAcc.password_version || 1) + 1
            : existingAcc.password_version || 1
          : 1;

        cleaned.push({
          id: String(item?.id || crypto.randomUUID()),
          label,
          password,
          modules: buildModules(item?.modules, false),
          password_changed_by_user: passwordWasResetByAdmin
            ? false
            : Boolean(existingAcc?.password_changed_by_user),
          password_version: nextVersion,
          created_at: item?.created_at || new Date().toISOString(),
        });
      }
      nextAccounts = cleaned;
    }

    const saved = await saveAdminAccessConfig({
      level2Password: nextMaster,
      level2PasswordVersion: nextMasterVersion,
      accounts: nextAccounts,
    });

    return NextResponse.json({
      ...saved,
      ...(masterPasswordChanged
        ? {
            token: createAdminToken('master', nextMasterVersion),
            masterToken: createMasterToken(nextMasterVersion),
          }
        : {}),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Erro ao salvar configurações de acesso' },
      { status: 500 }
    );
  }
}

// PATCH: permite que o próprio usuário (criado pelo Admin Principal) troque sua senha pessoal
// A nova senha continua visível e gerenciável normalmente pelo Admin Principal.
export async function PATCH(request: Request) {
  const rl = checkRateLimit(request, 'self-password-change', 5, 60_000);
  if (!rl.allowed) return tooManyRequests(rl.retryAfterSec);

  const session = await resolveAdminSession(request);
  if (!session) return unauthorized();
  if (session.isMaster) {
    return NextResponse.json(
      { error: 'O Administrador Principal altera a senha mestra na aba Acessos & Senhas.' },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();
    const currentPassword = String(body.currentPassword || '').trim();
    const newPassword = String(body.newPassword || '').trim();

    if (!currentPassword) {
      return NextResponse.json(
        { error: 'Informe sua senha atual.' },
        { status: 400 }
      );
    }
    if (newPassword.length < 4 || newPassword.length > 60) {
      return NextResponse.json(
        { error: 'A nova senha deve ter entre 4 e 60 caracteres.' },
        { status: 400 }
      );
    }

    const config = await getAdminAccessConfig();
    const myAccount = config.accounts.find((a) => a.id === session.accountId);
    if (!myAccount) {
      return unauthorized('Conta não encontrada.');
    }

    if (!safeEqual(currentPassword, myAccount.password)) {
      return NextResponse.json(
        { error: 'A senha atual informada está incorreta.' },
        { status: 403 }
      );
    }

    if (safeEqual(newPassword, myAccount.password)) {
      return NextResponse.json(
        { error: 'Escolha uma nova senha diferente da senha atual.' },
        { status: 400 }
      );
    }

    // Impede colisão com a senha mestra ou senha de outro usuário (pois o login identifica a conta pela senha)
    const collidesWithMaster = Boolean(config.level2Password) && safeEqual(newPassword, config.level2Password);
    const collidesWithOther = config.accounts.some(
      (a) => a.id !== myAccount.id && safeEqual(newPassword, a.password)
    );
    if (collidesWithMaster || collidesWithOther) {
      return NextResponse.json(
        { error: 'Não foi possível definir essa senha. Escolha uma combinação mais forte e única.' },
        { status: 400 }
      );
    }

    const nextVersion = (myAccount.password_version || 1) + 1;
    const nextAccounts = config.accounts.map((a) =>
      a.id === myAccount.id
        ? {
            ...a,
            password: newPassword,
            password_changed_by_user: true,
            password_version: nextVersion,
          }
        : a
    );

    await saveAdminAccessConfig({
      level2Password: config.level2Password,
      level2PasswordVersion: config.level2PasswordVersion || 1,
      accounts: nextAccounts,
    });

    return NextResponse.json({
      success: true,
      needsPasswordChange: false,
      token: createAdminToken(myAccount.id, nextVersion),
      message: 'Sua senha foi atualizada com sucesso!',
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Erro ao alterar sua senha.' },
      { status: 500 }
    );
  }
}
