"use client";

import React, { useState } from 'react';
import {
  MessageSquareHeart,
  Upload,
  Plus,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  Gem,
  Trophy,
  Award,
  ShoppingBag,
  Image as ImageIcon,
} from 'lucide-react';
import { PointsShopFeedback } from '@/lib/types';
import { api, compressImageFile } from './adminApi';

interface PointsFeedbacksSectionProps {
  feedbacks: PointsShopFeedback[];
  showFeedbacks: boolean;
  onReload: () => Promise<void> | void;
  notify: (type: 'success' | 'error', text: string) => void;
}

const TIER_OPTIONS = [
  { id: 'legendary', label: '👑 Legendary', badgeCls: 'lycoris-legendary-badge border-white/50', Icon: Gem },
  { id: 'diamond', label: '💎 Diamond', badgeCls: 'bg-cyan-950/80 border-cyan-400/60 text-cyan-200', Icon: Gem },
  { id: 'gold', label: '🏆 Ouro', badgeCls: 'bg-amber-950/80 border-gothic-gold/70 text-gothic-gold', Icon: Trophy },
  { id: 'bronze', label: '🥉 Bronze', badgeCls: 'bg-orange-950/80 border-amber-600/70 text-amber-300', Icon: Award },
  { id: 'shop', label: '🎁 Loja', badgeCls: 'bg-lycoris-950/80 border-lycoris-500/50 text-lycoris-200', Icon: ShoppingBag },
] as const;

export default function PointsFeedbacksSection({
  feedbacks,
  showFeedbacks,
  onReload,
  notify,
}: PointsFeedbacksSectionProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [winnerNick, setWinnerNick] = useState('');
  const [prizeName, setPrizeName] = useState('');
  const [prizeTier, setPrizeTier] = useState<'legendary' | 'diamond' | 'gold' | 'bronze' | 'shop'>('bronze');
  const [comment, setComment] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingVisibility, setTogglingVisibility] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setWinnerNick('');
    setPrizeName('');
    setPrizeTier('bronze');
    setComment('');
    setImageUrl('');
    setIsActive(true);
  };

  const handleStartEdit = (fb: PointsShopFeedback) => {
    setEditingId(fb.id);
    setWinnerNick(fb.winner_nick);
    setPrizeName(fb.prize_name);
    setPrizeTier(
      fb.prize_tier && ['legendary', 'diamond', 'gold', 'bronze', 'shop'].includes(fb.prize_tier)
        ? fb.prize_tier
        : 'bronze'
    );
    setComment(fb.comment || '');
    setImageUrl(fb.image_url);
    setIsActive(fb.is_active !== false);
  };

  const handleUploadImage = async (file: File) => {
    setUploading(true);
    try {
      const compressed = await compressImageFile(file, 1080, 0.84);
      const fd = new FormData();
      fd.append('file', compressed);
      fd.append('folder', 'points');
      const res = await api('/api/upload', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.url) {
        setImageUrl(data.url);
        notify('success', 'Foto/print do feedback anexada!');
      } else {
        notify('error', data?.error || 'Erro ao enviar imagem.');
      }
    } catch {
      notify('error', 'Erro de conexão ao enviar imagem.');
    } finally {
      setUploading(false);
    }
  };

  const handleToggleSection = async () => {
    setTogglingVisibility(true);
    try {
      const next = !showFeedbacks;
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_show_feedbacks', show_feedbacks: next }),
      });
      if (res.ok) {
        await onReload();
        notify(
          'success',
          next
            ? 'Bloco de Feedbacks ativado na loja pública!'
            : 'Bloco de Feedbacks ocultado na loja pública.'
        );
      } else {
        notify('error', 'Erro ao atualizar visibilidade.');
      }
    } catch {
      notify('error', 'Erro de conexão.');
    } finally {
      setTogglingVisibility(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageUrl.trim()) {
      notify('error', 'Anexe uma foto ou print do prêmio recebido.');
      return;
    }
    setSaving(true);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: editingId ? 'update_feedback' : 'create_feedback',
          ...(editingId ? { id: editingId } : {}),
          winner_nick: winnerNick,
          prize_name: prizeName,
          prize_tier: prizeTier,
          comment,
          image_url: imageUrl,
          is_active: isActive,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify(
          'success',
          editingId ? 'Feedback atualizado!' : 'Feedback publicado na Loja de Pontos!'
        );
        resetForm();
        await onReload();
      } else {
        notify('error', data?.error || 'Erro ao salvar feedback.');
      }
    } catch {
      notify('error', 'Erro de conexão ao salvar feedback.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleItemActive = async (fb: PointsShopFeedback) => {
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_feedback',
          id: fb.id,
          is_active: !fb.is_active,
        }),
      });
      if (res.ok) {
        await onReload();
      }
    } catch {
      notify('error', 'Erro ao alterar visibilidade.');
    }
  };

  const handleDelete = async (fb: PointsShopFeedback) => {
    if (!confirm(`Excluir o feedback de "${fb.winner_nick}" (${fb.prize_name})?`)) return;
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_feedback', id: fb.id }),
      });
      if (res.ok) {
        if (editingId === fb.id) resetForm();
        notify('success', 'Feedback removido.');
        await onReload();
      }
    } catch {
      notify('error', 'Erro ao excluir feedback.');
    }
  };

  return (
    <div className="rounded-2xl bg-zinc-950/90 border border-gothic-gold/30 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
            <MessageSquareHeart className="w-4 h-4 text-gothic-gold" />
            Feedbacks de Prêmios Recebidos ({feedbacks.length})
          </h3>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            Anexe fotos ou prints dos prêmios da roleta recebidos pela galera. Aparece na loja
            pública entre <strong>Últimos Superprêmios</strong> e o <strong>Catálogo de Prêmios</strong>.
          </p>
        </div>

        <button
          type="button"
          disabled={togglingVisibility}
          onClick={handleToggleSection}
          className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
            showFeedbacks
              ? 'bg-emerald-950/70 border-emerald-500/45 text-emerald-300 hover:bg-emerald-950'
              : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
          }`}
        >
          {showFeedbacks ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          {showFeedbacks ? 'Visível na Loja' : 'Oculto na Loja'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Formulário de Novo / Editar Feedback */}
        <form
          onSubmit={handleSubmit}
          className={`lg:col-span-5 rounded-2xl bg-zinc-900/70 border p-4 space-y-3 h-fit ${
            editingId ? 'border-gothic-gold/60' : 'border-zinc-800'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-serif text-xs font-bold uppercase tracking-wider text-zinc-200 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-lycoris-400" />
              {editingId ? 'Editar Feedback' : 'Anexar Novo Feedback'}
            </h4>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-[11px] text-zinc-400 hover:text-white underline"
              >
                Cancelar edição
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Ganhador / Nick *</label>
              <input
                required
                maxLength={80}
                value={winnerNick}
                onChange={(e) => setWinnerNick(e.target.value)}
                placeholder="Ex: Lupratu"
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-lycoris-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Prêmio Recebido *</label>
              <input
                required
                maxLength={100}
                value={prizeName}
                onChange={(e) => setPrizeName(e.target.value)}
                placeholder="Ex: Copo Lupratu Beach"
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-lycoris-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Categoria / Raridade</label>
            <div className="grid grid-cols-4 gap-1.5">
              {TIER_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPrizeTier(t.id)}
                  className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold transition-colors ${
                    prizeTier === t.id
                      ? 'bg-lycoris-600 border-lycoris-400 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              Foto ou Print do Feedback *
            </label>
            <div className="flex items-center gap-2">
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Cole a URL ou envie a imagem ao lado"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-lycoris-500"
              />
              <label className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 hover:border-lycoris-500 text-xs text-zinc-200 cursor-pointer inline-flex items-center gap-1.5 shrink-0">
                <Upload className="w-3.5 h-3.5 text-lycoris-400" />
                {uploading ? '...' : 'Foto'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploading}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadImage(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {imageUrl && (
              <div className="mt-2 relative rounded-xl overflow-hidden border border-zinc-800 bg-black/60 h-32 flex items-center justify-center">
                <img
                  src={imageUrl}
                  alt="Prévia do feedback"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              Depoimento / Mensagem (opcional)
            </label>
            <textarea
              rows={2}
              maxLength={260}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Ex: Chegou certinho e muito bem embalado, obrigado!"
              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-lycoris-500 resize-none"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-3.5 h-3.5 accent-emerald-500 rounded"
            />
            <span>Visível na loja pública</span>
          </label>

          <button
            type="submit"
            disabled={saving || uploading}
            className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-bold transition-colors"
          >
            {saving
              ? 'Salvando...'
              : editingId
              ? 'Salvar Alterações do Feedback'
              : 'Anexar Feedback na Loja'}
          </button>
        </form>

        {/* Lista de Feedbacks Anexados */}
        <div className="lg:col-span-7 space-y-2.5">
          {feedbacks.length === 0 ? (
            <div className="rounded-2xl bg-black/40 border border-dashed border-zinc-800 p-8 text-center space-y-2">
              <ImageIcon className="w-7 h-7 text-zinc-600 mx-auto" />
              <p className="text-xs text-zinc-400">
                Nenhum feedback anexado ainda. Envie fotos ou prints dos prêmios entregues ao lado
                para exibir na página pública da loja!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[420px] overflow-y-auto pr-1">
              {feedbacks.map((fb) => {
                const tierInfo =
                  TIER_OPTIONS.find((t) => t.id === fb.prize_tier) || TIER_OPTIONS[2];
                return (
                  <div
                    key={fb.id}
                    className={`rounded-2xl border overflow-hidden flex flex-col justify-between transition-all ${
                      fb.is_active
                        ? 'bg-zinc-900/75 border-zinc-800 hover:border-gothic-gold/45'
                        : 'bg-zinc-950/60 border-zinc-800/70 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="relative h-36 bg-black/75 overflow-hidden">
                        <img
                          src={fb.image_url}
                          alt={`${fb.winner_nick} - ${fb.prize_name}`}
                          className="w-full h-full object-cover"
                        />
                        {fb.prize_tier && (
                          <span
                            className={`absolute top-2 left-2 px-2 py-0.5 rounded-full border text-[9px] font-bold backdrop-blur-sm ${tierInfo.badgeCls}`}
                          >
                            {tierInfo.label}
                          </span>
                        )}
                      </div>
                      <div className="p-3 space-y-1">
                        <div className="flex items-center gap-1.5 text-xs min-w-0">
                          <span className="font-bold text-white truncate">{fb.winner_nick}</span>
                          <span className="text-zinc-500">→</span>
                          <span className="font-semibold text-gothic-gold truncate">
                            {fb.prize_name}
                          </span>
                        </div>
                        {fb.comment && (
                          <p className="text-[11px] text-zinc-300 italic line-clamp-2">
                            “{fb.comment}”
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="px-3 py-2 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-zinc-500">
                        {new Date(fb.created_at).toLocaleDateString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: '2-digit',
                        })}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleItemActive(fb)}
                          title={fb.is_active ? 'Ocultar na loja' : 'Mostrar na loja'}
                          className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white"
                        >
                          {fb.is_active ? (
                            <Eye className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(fb)}
                          title="Editar feedback"
                          className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-gothic-gold"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(fb)}
                          title="Excluir feedback"
                          className="p-1.5 rounded-lg bg-zinc-950 hover:bg-red-950/60 border border-zinc-800 text-zinc-400 hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
