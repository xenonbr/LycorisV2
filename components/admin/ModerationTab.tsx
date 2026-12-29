"use client";

import React, { useState } from 'react';
import { Shield, Image as ImageIcon, Trash2 } from 'lucide-react';
import { CommentIdentityBinding, CommentItem, GalleryImage } from '@/lib/types';
import { api } from './adminApi';

interface ModerationTabProps {
  allComments: CommentItem[];
  setAllComments: React.Dispatch<React.SetStateAction<CommentItem[]>>;
  gallery: GalleryImage[];
  customBlockedWords: string[];
  setCustomBlockedWords: React.Dispatch<React.SetStateAction<string[]>>;
  commentIdentities: CommentIdentityBinding[];
  setCommentIdentities: React.Dispatch<React.SetStateAction<CommentIdentityBinding[]>>;
  newlySeenCommentIds?: string[];
  onReload: () => void;
  showToast: (msg: string) => void;
}

export default function ModerationTab({
  allComments,
  setAllComments,
  gallery,
  customBlockedWords,
  setCustomBlockedWords,
  commentIdentities,
  setCommentIdentities,
  newlySeenCommentIds = [],
  onReload,
  showToast,
}: ModerationTabProps) {
  const [newBlockedWord, setNewBlockedWord] = useState('');
  const [savingBlockedWords, setSavingBlockedWords] = useState(false);

  const saveBlockedWordsList = async (nextWords: string[]) => {
    setSavingBlockedWords(true);
    try {
      const res = await api('/api/moderation', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ words: nextWords }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.words)) {
        setCustomBlockedWords(data.words);
        showToast('Filtro de palavras atualizado!');
      } else {
        showToast(data.error || 'Erro ao atualizar filtro');
      }
    } catch {
      showToast('Erro ao atualizar filtro');
    } finally {
      setSavingBlockedWords(false);
    }
  };

  const handleAddBlockedWord = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = newBlockedWord.trim().toLowerCase();
    if (!w || w.length < 2) return;
    setNewBlockedWord('');
    if (customBlockedWords.includes(w)) return;
    await saveBlockedWordsList([...customBlockedWords, w]);
  };

  const handleRemoveBlockedWord = async (word: string) => {
    await saveBlockedWordsList(customBlockedWords.filter((w) => w !== word));
  };

  const handleToggleBlockIp = async (ipTag: string) => {
    try {
      const res = await api('/api/moderation', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_block_ip', ipTag }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (Array.isArray(data.identities)) setCommentIdentities(data.identities);
        onReload();
        showToast(`Status do IP ${ipTag} atualizado!`);
      } else {
        showToast(data.error || 'Erro ao alterar bloqueio do IP');
      }
    } catch {
      showToast('Erro de conexão ao bloquear/desbloquear IP');
    }
  };

  const handleReleaseNickIp = async (ipTag: string, nick: string) => {
    if (!confirm(`Liberar o vínculo entre o IP ${ipTag} e o nick "${nick}"?`)) return;
    try {
      const res = await api('/api/moderation', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'release_nick', ipTag }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (Array.isArray(data.identities)) setCommentIdentities(data.identities);
        onReload();
        showToast(`Vínculo de "${nick}" (${ipTag}) liberado!`);
      } else {
        showToast(data.error || 'Erro ao liberar vínculo');
      }
    } catch {
      showToast('Erro de conexão ao liberar vínculo');
    }
  };

  const handleDeleteComment = async (id: string) => {
    if (!confirm('Excluir este comentário da comunidade?')) return;
    try {
      const res = await api('/api/comments?id=' + id, { method: 'DELETE' });
      if (res.ok) {
        setAllComments((prev) => prev.filter((c) => c.id !== id));
        showToast('Comentário moderado e removido');
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Erro ao moderar comentário');
      }
    } catch {
      showToast('Erro ao moderar comentário');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      <div className="lg:col-span-5 p-6 rounded-2xl bg-zinc-950/85 border border-zinc-800/90 backdrop-blur-md space-y-4 h-fit">
        <div>
          <h2 className="font-serif text-lg font-bold text-white flex items-center gap-2">
            <Shield className="w-4 h-4 text-lycoris-500" />
            Filtro Automático de Comentários
          </h2>
          <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
            Regras já ativas automaticamente: limite de <strong>150 caracteres</strong>, bloqueio de <strong>links</strong>, <strong>emojis</strong>, <strong>símbolos especiais</strong> e lista nativa de palavrões/ofensas em PT-BR e EN.
          </p>
        </div>

        <form onSubmit={handleAddBlockedWord} className="space-y-2">
          <label className="block text-xs text-zinc-300 font-semibold">
            Adicionar Palavra Sensível Extra ao Bloqueio
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={40}
              placeholder="Digite uma palavra para bloquear..."
              value={newBlockedWord}
              onChange={(e) => setNewBlockedWord(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
            />
            <button
              type="submit"
              disabled={savingBlockedWords || newBlockedWord.trim().length < 2}
              className="px-4 py-2 rounded-lg bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-40 text-white text-xs font-semibold"
            >
              Bloquear
            </button>
          </div>
        </form>

        <div className="space-y-2">
          <span className="block text-[11px] uppercase tracking-wider text-zinc-500 font-bold">
            Palavras Extras Bloqueadas ({customBlockedWords.length})
          </span>
          {customBlockedWords.length === 0 ? (
            <p className="text-xs text-zinc-500 italic">
              Nenhuma palavra extra adicionada (o filtro padrão de palavrões já está ativo).
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {customBlockedWords.map((w) => (
                <span
                  key={w}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-xs text-zinc-300"
                >
                  <span>{w}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveBlockedWord(w)}
                    className="text-zinc-500 hover:text-red-400"
                    title="Remover palavra"
                  >
                    &times;
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-zinc-800/80 space-y-2.5">
          <div>
            <span className="block text-[11px] uppercase tracking-wider text-lycoris-400 font-bold">
              Identidades Vinculadas por IP ({commentIdentities.length})
            </span>
            <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
              Cada visitante fica travado ao primeiro nick utilizado no seu IP/dispositivo e não pode se passar por outros membros.
            </p>
          </div>

          {commentIdentities.length === 0 ? (
            <p className="text-xs text-zinc-500 italic">
              Nenhum vínculo de IP registrado ainda. Assim que alguém comentar, o nick e o ID do IP aparecerão aqui.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {commentIdentities.map((idItem) => (
                <div
                  key={idItem.ipHash}
                  className="p-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-white truncate">
                        {idItem.authorName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-[10px] font-mono text-zinc-300">
                        IP {idItem.ipTag}
                      </span>
                      {idItem.blocked && (
                        <span className="px-1.5 py-0.5 rounded bg-red-950 border border-red-700 text-[10px] font-bold text-red-300">
                          IP Bloqueado
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleBlockIp(idItem.ipTag)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                        idItem.blocked
                          ? 'bg-emerald-950/70 hover:bg-emerald-900 border-emerald-700 text-emerald-200'
                          : 'bg-amber-950/70 hover:bg-amber-900 border-amber-700 text-amber-200'
                      }`}
                    >
                      {idItem.blocked ? 'Desbloquear' : 'Banir IP'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReleaseNickIp(idItem.ipTag, idItem.authorName)}
                      title="Destravar nick deste IP"
                      className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px]"
                    >
                      Liberar Nick
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="lg:col-span-7 space-y-4">
        <div>
          <h2 className="font-serif text-lg font-bold text-white">
            Fila de Moderação por Postagem ({allComments.length})
          </h2>
          <p className="text-xs text-zinc-400">
            Comentários agrupados em suas respectivas fotos da galeria para facilitar a identificação e moderação.
          </p>
        </div>

        {allComments.length === 0 ? (
          <div className="p-8 rounded-2xl bg-zinc-950/60 border border-zinc-800/80 text-center text-zinc-500 text-xs">
            Nenhum comentário registrado na plataforma no momento.
          </div>
        ) : (
          <div className="space-y-5">
            {Object.entries(
              allComments.reduce<Record<string, CommentItem[]>>((acc, comm) => {
                const key = comm.image_id || 'unknown';
                if (!acc[key]) acc[key] = [];
                acc[key].push(comm);
                return acc;
              }, {})
            ).map(([imageId, groupComments]) => {
              const photo = gallery.find((g) => g.id === imageId);
              return (
                <div
                  key={imageId}
                  className="rounded-2xl bg-zinc-950/90 border border-zinc-800/90 overflow-hidden backdrop-blur-md"
                >
                  <div className="p-4 bg-zinc-900/70 border-b border-zinc-800 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {photo?.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={photo.url}
                          alt={photo.title}
                          className="w-12 h-12 rounded-xl object-cover border border-lycoris-800/60 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-zinc-800 flex items-center justify-center text-zinc-500 shrink-0">
                          <ImageIcon className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-serif font-bold text-sm text-white truncate">
                            {photo?.title || 'Postagem da Galeria'}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-lycoris-950 border border-lycoris-800 text-lycoris-300 font-semibold">
                            {groupComments.length}{' '}
                            {groupComments.length === 1 ? 'comentário' : 'comentários'}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                          {photo
                            ? `Por ${photo.author} • ${photo.vrchat_world || 'Lycoris Garden Sanctuary'}`
                            : `ID da foto: ${imageId}`}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-zinc-800/70">
                    {groupComments.map((comm) => {
                      const isNewlySeen =
                        newlySeenCommentIds.includes(String(comm.id)) || !comm.admin_seen_at;
                      return (
                      <div
                        key={comm.id}
                        className={`p-3.5 sm:px-4 flex items-center justify-between gap-4 hover:bg-zinc-900/40 transition-colors ${
                          isNewlySeen ? 'bg-emerald-950/20' : ''
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-lycoris-400 text-xs">
                              {comm.author_name}
                            </span>
                            {isNewlySeen && (
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[9px] font-black uppercase tracking-wider">
                                NOVO
                              </span>
                            )}
                            {comm.ip_tag && (
                              <span
                                title="Identificador único do IP de quem comentou"
                                className={`text-[10px] px-1.5 py-0.5 rounded font-mono border ${
                                  comm.ip_blocked
                                    ? 'bg-red-950/80 border-red-700 text-red-300'
                                    : 'bg-zinc-900 border-zinc-700 text-zinc-300'
                                }`}
                              >
                                IP {comm.ip_tag}
                                {comm.ip_blocked ? ' (Banido)' : ''}
                              </span>
                            )}
                            <span className="text-[10px] text-zinc-500">
                              {new Date(comm.created_at).toLocaleString('pt-BR')}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-200 break-words">{comm.content}</p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {comm.ip_tag && (
                            <button
                              type="button"
                              onClick={() => handleToggleBlockIp(comm.ip_tag!)}
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                                comm.ip_blocked
                                  ? 'bg-emerald-950/60 hover:bg-emerald-900 border-emerald-800 text-emerald-200'
                                  : 'bg-amber-950/60 hover:bg-amber-900 border-amber-800 text-amber-200'
                              }`}
                            >
                              {comm.ip_blocked ? 'Desbloquear IP' : 'Banir IP'}
                            </button>
                          )}

                          <button
                            onClick={() => handleDeleteComment(comm.id)}
                            className="px-3 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900 border border-red-800 text-red-200 text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Excluir</span>
                          </button>
                        </div>
                      </div>
                      );
                    })}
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
