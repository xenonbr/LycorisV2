"use client";

import React, { useState } from 'react';
import { KeyRound, Plus, Shield, Eye, EyeOff, Trash2, ChevronDown } from 'lucide-react';
import { AdminAccount, AdminModuleKey, PartnerStore } from '@/lib/types';
import {
  ACCESS_MODULE_DEFS,
  AdminCategoryName,
  api,
  isStoreEnabledInModules,
  MASTER_TOKEN_KEY,
  TOKEN_KEY,
} from './adminApi';

interface AccessTabProps {
  accounts: AdminAccount[];
  setAccounts: React.Dispatch<React.SetStateAction<AdminAccount[]>>;
  level2PasswordEdit: string;
  setLevel2PasswordEdit: React.Dispatch<React.SetStateAction<string>>;
  partnerStores: PartnerStore[];
  onReload: () => Promise<void> | void;
  showToast: (msg: string) => void;
}

export default function AccessTab({
  accounts,
  setAccounts,
  level2PasswordEdit,
  setLevel2PasswordEdit,
  partnerStores,
  onReload,
  showToast,
}: AccessTabProps) {
  const [newAccountForm, setNewAccountForm] = useState({ label: '', password: '' });
  const [revealedAccountIds, setRevealedAccountIds] = useState<Record<string, boolean>>({});
  const [expandedAccountIds, setExpandedAccountIds] = useState<Record<string, boolean>>({});
  const [savingAccess, setSavingAccess] = useState(false);

  const toggleAccountExpanded = (accountId: string) => {
    setExpandedAccountIds((prev) => ({ ...prev, [accountId]: !prev[accountId] }));
  };

  const setAllAccountsExpanded = (open: boolean) => {
    const next: Record<string, boolean> = {};
    accounts.forEach((a) => {
      next[a.id] = open;
    });
    setExpandedAccountIds(next);
  };

  const allPermissionDefs: {
    key: AdminModuleKey;
    title: string;
    desc: string;
    category: AdminCategoryName;
    storeId?: string;
  }[] = [
    ...ACCESS_MODULE_DEFS,
    ...partnerStores.map((st) => ({
      key: `store:${st.id}` as AdminModuleKey,
      title: `Loja: ${st.name}`,
      desc: `Editar o bloco de informações e gerenciar os produtos exclusivos da loja ${st.name}.`,
      category: 'Lojas' as AdminCategoryName,
      storeId: st.id,
    })),
  ];

  const saveAccessSettings = async (
    next: { level2Password?: string; accounts?: AdminAccount[] },
    toastMessage = 'Configurações de acesso atualizadas!'
  ): Promise<boolean> => {
    setSavingAccess(true);
    try {
      const res = await api('/api/access', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          level2Password: next.level2Password ?? level2PasswordEdit,
          accounts: next.accounts ?? accounts,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (typeof data.token === 'string' && data.token) {
          try {
            sessionStorage.setItem(TOKEN_KEY, data.token);
          } catch {
            // ignora
          }
        }
        if (typeof data.masterToken === 'string' && data.masterToken) {
          try {
            sessionStorage.setItem(MASTER_TOKEN_KEY, data.masterToken);
          } catch {
            // ignora
          }
        }
        if (Array.isArray(data.accounts)) setAccounts(data.accounts);
        if (typeof data.level2Password === 'string') setLevel2PasswordEdit(data.level2Password);
        showToast(toastMessage);
        return true;
      }
      showToast(data.error || 'Erro ao salvar configurações de acesso');
      onReload();
      return false;
    } catch {
      showToast('Erro de conexão ao salvar acessos');
      onReload();
      return false;
    } finally {
      setSavingAccess(false);
    }
  };

  const handleToggleAccountModule = async (accountId: string, modKey: AdminModuleKey) => {
    const updated = accounts.map((a) => {
      if (a.id !== accountId) return a;
      const currentVal = modKey.startsWith('store:')
        ? isStoreEnabledInModules(a.modules, modKey.slice(6))
        : Boolean(a.modules[modKey]);
      const nextVal = !currentVal;
      const nextModules: Record<AdminModuleKey, boolean> = {
        ...a.modules,
        [modKey]: nextVal,
      };
      if (modKey === 'store:sawvr') {
        nextModules.sawvr = nextVal;
      }
      return { ...a, modules: nextModules };
    });
    setAccounts(updated);
    const acc = updated.find((a) => a.id === accountId);
    const def = allPermissionDefs.find((d) => d.key === modKey);
    await saveAccessSettings(
      { accounts: updated },
      acc?.modules[modKey]
        ? `"${def?.title || modKey}" liberado para "${acc?.label}"!`
        : `"${def?.title || modKey}" removido de "${acc?.label}"!`
    );
  };

  const handleSetAllAccountModules = async (accountId: string, value: boolean) => {
    const updated = accounts.map((a) =>
      a.id === accountId
        ? {
            ...a,
            modules: allPermissionDefs.reduce(
              (acc, d) => ({ ...acc, [d.key]: value }),
              { sawvr: value } as Record<AdminModuleKey, boolean>
            ),
          }
        : a
    );
    setAccounts(updated);
    await saveAccessSettings(
      { accounts: updated },
      value ? 'Todos os módulos liberados para esta conta!' : 'Todos os módulos removidos desta conta!'
    );
  };

  const handleSaveMasterPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (level2PasswordEdit.trim().length < 3) {
      showToast('A senha mestra deve ter pelo menos 3 caracteres.');
      return;
    }
    await saveAccessSettings(
      { level2Password: level2PasswordEdit.trim() },
      'Senha mestra atualizada com sucesso!'
    );
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newAccountForm.label.trim();
    const password = newAccountForm.password.trim();
    if (!label || password.length < 3) {
      showToast('Informe um nome e uma senha com pelo menos 3 caracteres.');
      return;
    }
    const newAccount: AdminAccount = {
      id: crypto.randomUUID(),
      label,
      password,
      modules: {
        events: true,
        gallery: true,
        registrations: true,
        polls: false,
        giveaways: false,
        wheels: false,
        pix_messages: false,
        points: false,
        overlays: false,
        chat_commands: false,
        supporters: false,
        stats: false,
        homepage: false,
        sawvr: false,
        submissions: false,
        comments: false,
        users: false,
      },
      created_at: new Date().toISOString(),
    };
    const nextList = [newAccount, ...accounts];
    const ok = await saveAccessSettings(
      { accounts: nextList },
      `Conta "${label}" criada! Ajuste os módulos abaixo.`
    );
    if (ok) {
      setNewAccountForm({ label: '', password: '' });
      setExpandedAccountIds((prev) => ({ ...prev, [newAccount.id]: true }));
    }
  };

  const handleChangeAccountPassword = async (account: AdminAccount) => {
    const typed = window.prompt(`Nova senha para "${account.label}" (mínimo 3 caracteres):`, '');
    if (typed === null) return;
    const password = typed.trim();
    if (password.length < 3) {
      showToast('A senha deve ter pelo menos 3 caracteres.');
      return;
    }
    const updated = accounts.map((a) => (a.id === account.id ? { ...a, password } : a));
    await saveAccessSettings({ accounts: updated }, `Senha de "${account.label}" atualizada!`);
  };

  const handleDeleteAccount = async (account: AdminAccount) => {
    if (
      !confirm(
        `Revogar e excluir a conta "${account.label}"? Quem estiver logado com ela perde o acesso na hora.`
      )
    ) {
      return;
    }
    const updated = accounts.filter((a) => a.id !== account.id);
    await saveAccessSettings({ accounts: updated }, `Conta "${account.label}" removida.`);
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Senha Mestra */}
        <div className="lg:col-span-5 p-6 rounded-2xl bg-zinc-950/90 border border-gothic-gold/30 backdrop-blur-md space-y-4 h-fit">
          <div>
            <h3 className="font-serif text-lg font-bold text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-gothic-gold" />
              Senha Mestra
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Acesso total a todas as abas e a este painel de contas. É a única senha que gerencia as demais.
            </p>
          </div>

          <form onSubmit={handleSaveMasterPassword} className="space-y-3">
            <input
              type="text"
              required
              minLength={3}
              value={level2PasswordEdit}
              onChange={(e) => setLevel2PasswordEdit(e.target.value)}
              placeholder="Senha mestra"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-gothic-gold/50 text-white text-xs font-mono focus:outline-none focus:border-gothic-gold"
            />
            <button
              type="submit"
              disabled={savingAccess}
              className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lycoris-glow transition-all"
            >
              {savingAccess ? 'Salvando...' : 'Salvar Senha Mestra'}
            </button>
          </form>
        </div>

        {/* Criar nova conta */}
        <div className="lg:col-span-7 p-6 rounded-2xl bg-zinc-950/90 border border-zinc-800/90 backdrop-blur-md space-y-4 h-fit">
          <div>
            <h3 className="font-serif text-lg font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-lycoris-500" />
              Nova Conta de Acesso
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Cada senha criada é uma conta independente, com seus próprios módulos liberados. A conta nasce com Eventos, Galeria e Inscrições; ajuste as permissões na lista abaixo.
            </p>
          </div>

          <form
            onSubmit={handleAddAccount}
            className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-4 rounded-xl bg-zinc-900/60 border border-zinc-800"
          >
            <div className="sm:col-span-5">
              <label className="block text-[11px] text-zinc-400 mb-1">Nome / Identificação</label>
              <input
                type="text"
                required
                maxLength={60}
                placeholder="Ex: Loja SawVR"
                value={newAccountForm.label}
                onChange={(e) => setNewAccountForm({ ...newAccountForm, label: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-[11px] text-zinc-400 mb-1">Senha</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={60}
                placeholder="Digite a senha..."
                value={newAccountForm.password}
                onChange={(e) => setNewAccountForm({ ...newAccountForm, password: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs font-mono focus:outline-none focus:border-lycoris-500"
              />
            </div>
            <div className="sm:col-span-3 flex items-end">
              <button
                type="submit"
                disabled={savingAccess}
                className="w-full py-2 px-3 rounded-lg bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                Criar Conta
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Lista de contas e permissões individuais */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-lg font-bold text-white flex items-center gap-2">
              <Shield className="w-5 h-5 text-lycoris-400" />
              Contas e Permissões ({accounts.length})
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Clique na seta de cada conta para expandir ou recolher as divisões de permissões. O salvamento é imediato.
            </p>
          </div>
          {accounts.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAllAccountsExpanded(true)}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-[11px] font-semibold transition-colors"
              >
                Expandir todos
              </button>
              <button
                type="button"
                onClick={() => setAllAccountsExpanded(false)}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 text-[11px] font-semibold transition-colors"
              >
                Recolher todos
              </button>
            </div>
          )}
        </div>

        {accounts.length === 0 ? (
          <div className="p-8 rounded-2xl bg-zinc-950/60 border border-zinc-800/80 text-center text-xs text-zinc-500">
            Nenhuma conta criada. Apenas a senha mestra consegue entrar no painel.
          </div>
        ) : (
          <div className="space-y-3">
            {accounts.map((acc) => {
              const isDefEnabledForAcc = (def: (typeof allPermissionDefs)[number]) =>
                def.storeId
                  ? isStoreEnabledInModules(acc.modules, def.storeId)
                  : Boolean(acc.modules[def.key]);
              const enabledCount = allPermissionDefs.filter(isDefEnabledForAcc).length;
              const revealed = Boolean(revealedAccountIds[acc.id]);
              const isExpanded = Boolean(expandedAccountIds[acc.id]);
              return (
                <div
                  key={acc.id}
                  className="rounded-2xl bg-zinc-950/90 border border-zinc-800/90 backdrop-blur-md overflow-hidden transition-colors hover:border-zinc-700/90"
                >
                  <div
                    className={`p-4 sm:px-5 bg-zinc-900/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                      isExpanded ? 'border-b border-zinc-800' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleAccountExpanded(acc.id)}
                        aria-expanded={isExpanded}
                        title={isExpanded ? 'Ocultar divisões de permissões' : 'Mostrar divisões de permissões'}
                        className={`mt-0.5 w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 transition-all ${
                          isExpanded
                            ? 'bg-lycoris-600/20 border-lycoris-500/70 text-lycoris-300 shadow-lycoris-glow'
                            : 'bg-zinc-950/80 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-200 ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      <div className="min-w-0 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => toggleAccountExpanded(acc.id)}
                            className="font-serif font-bold text-base text-white hover:text-lycoris-300 transition-colors text-left"
                          >
                            {acc.label}
                          </button>
                          <span className="px-2 py-0.5 rounded-full bg-lycoris-950 border border-lycoris-800 text-lycoris-300 text-[10px] font-bold">
                            {enabledCount}/{allPermissionDefs.length} módulos
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-zinc-400">
                          <span>Senha:</span>
                          <code className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-200 font-mono text-[11px]">
                            {revealed ? acc.password : '••••••••'}
                          </code>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedAccountIds((prev) => ({ ...prev, [acc.id]: !prev[acc.id] }))
                            }
                            className="p-1 rounded text-zinc-500 hover:text-white"
                            title={revealed ? 'Ocultar senha' : 'Mostrar senha'}
                          >
                            {revealed ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      <button
                        type="button"
                        disabled={savingAccess}
                        onClick={() => handleSetAllAccountModules(acc.id, true)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900 border border-emerald-800/80 text-emerald-200 text-[11px] font-semibold transition-colors"
                      >
                        Liberar tudo
                      </button>
                      <button
                        type="button"
                        disabled={savingAccess}
                        onClick={() => handleSetAllAccountModules(acc.id, false)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-[11px] font-semibold transition-colors"
                      >
                        Bloquear tudo
                      </button>
                      <button
                        type="button"
                        disabled={savingAccess}
                        onClick={() => handleChangeAccountPassword(acc)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-[11px] font-semibold transition-colors"
                      >
                        Trocar senha
                      </button>
                      <button
                        type="button"
                        disabled={savingAccess}
                        onClick={() => handleDeleteAccount(acc)}
                        className="px-2.5 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900 border border-red-800/80 text-red-200 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remover</span>
                      </button>
                    </div>
                  </div>

                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-250 ease-out ${
                      isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="p-4 sm:p-5 space-y-4">
                        {(['Funcionalidades', 'Galeria', 'Lojas', 'ADM'] as const).map((cat) => {
                          const catDefs = allPermissionDefs.filter((d) => d.category === cat);
                          return (
                            <div key={cat} className="space-y-2">
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[10px] font-bold uppercase tracking-widest text-zinc-300">
                                  Divisão: {cat}
                                </span>
                                <div className="h-[1px] flex-1 bg-zinc-800/80" />
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                {catDefs.map((def) => {
                                  const enabled = isDefEnabledForAcc(def);
                                  return (
                                    <label
                                      key={def.key}
                                      className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all select-none ${
                                        enabled
                                          ? 'bg-gradient-to-br from-lycoris-950/60 via-zinc-900/90 to-zinc-950 border-lycoris-500/60'
                                          : 'bg-zinc-900/50 hover:bg-zinc-900 border-zinc-800'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={enabled}
                                        disabled={savingAccess}
                                        onChange={() => handleToggleAccountModule(acc.id, def.key)}
                                        className="mt-0.5 w-4 h-4 accent-rose-600 rounded cursor-pointer shrink-0"
                                      />
                                      <div className="min-w-0 space-y-0.5">
                                        <div className="flex items-center gap-2">
                                          <span className="text-xs font-bold text-white">
                                            {def.title}
                                          </span>
                                          <span
                                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                                              enabled
                                                ? 'bg-emerald-950/90 border border-emerald-600/60 text-emerald-300'
                                                : 'bg-zinc-800 text-zinc-400'
                                            }`}
                                          >
                                            {enabled ? 'Liberado' : 'Bloqueado'}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-zinc-400 leading-snug">
                                          {def.desc}
                                        </p>
                                      </div>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
