"use client";

import React, { useState } from 'react';
import {
  Plus,
  Upload,
  CheckCircle2,
  GripVertical,
  Eye,
  EyeOff,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { GalleryImage } from '@/lib/types';
import { api, compressImageFile, formatBytes } from './adminApi';

interface GalleryTabProps {
  gallery: GalleryImage[];
  setGallery: React.Dispatch<React.SetStateAction<GalleryImage[]>>;
  showToast: (msg: string) => void;
}

export default function GalleryTab({ gallery, setGallery, showToast }: GalleryTabProps) {
  const [galleryForm, setGalleryForm] = useState({
    title: '',
    url: '',
    author: '',
    vrchat_world: 'Lycoris Garden Sanctuary',
  });
  const [draggedGalleryId, setDraggedGalleryId] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [compressionStats, setCompressionStats] = useState<string | null>(null);

  const handleGalleryFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setCompressionStats('Comprimindo e otimizando imagem...');
    try {
      const originalSize = file.size;
      const compressed = await compressImageFile(file, 1920, 0.82);
      const savedPct = Math.max(0, Math.round((1 - compressed.size / originalSize) * 100));

      const formData = new FormData();
      formData.append('file', compressed);
      formData.append('folder', 'gallery');

      const res = await api('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha no upload');

      setGalleryForm((prev) => ({
        ...prev,
        url: data.url,
        title: prev.title || file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
      }));
      setCompressionStats(
        `Comprimido: ${formatBytes(originalSize)} → ${formatBytes(compressed.size)} (WebP, -${savedPct}% de espaço)`
      );
      showToast('Imagem comprimida e enviada!');
    } catch (err: any) {
      setCompressionStats(null);
      showToast(err.message || 'Erro ao enviar arquivo');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleAddGalleryImage = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api('/api/gallery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(galleryForm),
      });

      if (res.ok) {
        const created = await res.json();
        setGallery((prev) => [created, ...prev]);
        setGalleryForm({
          title: '',
          url: '',
          author: '',
          vrchat_world: 'Lycoris Garden Sanctuary',
        });
        setCompressionStats(null);
        showToast('Foto adicionada à galeria!');
      }
    } catch {
      showToast('Erro ao adicionar foto');
    }
  };

  const persistGalleryOrder = async (nextList: GalleryImage[], toastMsg?: string) => {
    setGallery(nextList);
    try {
      const res = await api('/api/gallery', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: nextList.map((g) => g.id) }),
      });
      if (res.ok && toastMsg) showToast(toastMsg);
    } catch {
      showToast('Erro ao salvar ordem da galeria');
    }
  };

  const handleMoveGallery = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= gallery.length) return;
    const next = [...gallery];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    await persistGalleryOrder(next, 'Ordem da galeria atualizada!');
  };

  const handleDropGallery = async (targetId: string) => {
    if (!draggedGalleryId || draggedGalleryId === targetId) {
      setDraggedGalleryId(null);
      return;
    }
    const fromIdx = gallery.findIndex((g) => g.id === draggedGalleryId);
    const toIdx = gallery.findIndex((g) => g.id === targetId);
    setDraggedGalleryId(null);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...gallery];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    await persistGalleryOrder(next, 'Ordem da galeria atualizada!');
  };

  const handleToggleGalleryHidden = async (id: string) => {
    const target = gallery.find((g) => g.id === id);
    if (!target) return;
    const nextHiddenState = !target.hidden;
    setGallery((prev) =>
      prev.map((g) => (g.id === id ? { ...g, hidden: nextHiddenState } : g))
    );
    try {
      const res = await api('/api/gallery', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toggleHiddenId: id }),
      });
      if (res.ok) {
        showToast(nextHiddenState ? 'Foto ocultada do site público' : 'Foto visível novamente no site');
      } else {
        showToast('Erro ao alterar visibilidade');
      }
    } catch {
      showToast('Erro ao alterar visibilidade');
    }
  };

  const handleDeleteGallery = async (id: string) => {
    if (!confirm('Deseja remover esta foto da galeria?')) return;
    try {
      const res = await api('/api/gallery?id=' + id, { method: 'DELETE' });
      if (res.ok) {
        setGallery((prev) => prev.filter((g) => g.id !== id));
        showToast('Foto removida');
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Erro ao excluir foto');
      }
    } catch {
      showToast('Erro ao excluir');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      <div className="lg:col-span-5 p-6 rounded-2xl bg-zinc-950/85 border border-zinc-800/90 backdrop-blur-md space-y-4 h-fit">
        <h2 className="font-serif text-lg font-bold text-white flex items-center gap-2">
          <Plus className="w-4 h-4 text-lycoris-500" />
          Adicionar Foto à Galeria
        </h2>

        <form onSubmit={handleAddGalleryImage} className="space-y-3">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Título do Registro</label>
            <input
              type="text"
              required
              placeholder="Ex: Alvorada no Jardim Carmesim"
              value={galleryForm.title}
              onChange={(e) => setGalleryForm({ ...galleryForm, title: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-zinc-400">
              Enviar Arquivo do PC (Compressão Automática WebP)
            </label>
            <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border border-dashed border-lycoris-700/60 hover:border-lycoris-500 bg-zinc-900/60 hover:bg-zinc-900 cursor-pointer transition-colors text-center">
              <Upload className="w-5 h-5 text-lycoris-400" />
              <span className="text-xs font-semibold text-zinc-200">
                {uploadingImage
                  ? 'Comprimindo e enviando...'
                  : 'Clique para escolher uma foto do computador'}
              </span>
              <span className="text-[11px] text-zinc-500">
                PNG, JPG ou WebP • Convertido automaticamente para WebP leve (até 1920px)
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={uploadingImage}
                onChange={handleGalleryFileChange}
                className="hidden"
              />
            </label>
            {compressionStats && (
              <p className="text-[11px] text-emerald-400 font-medium flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{compressionStats}</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Ou URL Direta da Imagem (preenchida automaticamente no upload)
            </label>
            <input
              type="url"
              required
              placeholder="https://... ou faça upload do arquivo acima"
              value={galleryForm.url}
              onChange={(e) => setGalleryForm({ ...galleryForm, url: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Autor / Fotógrafo</label>
              <input
                type="text"
                required
                placeholder="Nick no VRChat"
                value={galleryForm.author}
                onChange={(e) => setGalleryForm({ ...galleryForm, author: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Mundo VRChat</label>
              <input
                type="text"
                placeholder="Nome da Instância"
                value={galleryForm.vrchat_world}
                onChange={(e) => setGalleryForm({ ...galleryForm, vrchat_world: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-semibold shadow-lycoris-glow transition-all"
          >
            Publicar Imagem na Galeria
          </button>
        </form>
      </div>

      <div className="lg:col-span-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-bold text-white">
              Fotos na Galeria ({gallery.length})
            </h3>
            <p className="text-xs text-zinc-400">
              Arraste os cards ou use as setas para mudar a ordem de exibição. Clique no olho para ocultar do site sem apagar.
            </p>
          </div>
        </div>

        {gallery.length === 0 ? (
          <div className="p-8 rounded-2xl bg-zinc-950/60 border border-zinc-800/80 text-center text-zinc-500 text-xs">
            Nenhuma foto publicada na galeria ainda.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {gallery.map((img, idx) => (
              <div
                key={img.id}
                draggable
                onDragStart={() => setDraggedGalleryId(img.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropGallery(img.id)}
                onDragEnd={() => setDraggedGalleryId(null)}
                className={`relative group rounded-xl overflow-hidden bg-zinc-900 border transition-all cursor-grab active:cursor-grabbing ${
                  draggedGalleryId === img.id
                    ? 'opacity-40 border-lycoris-500 scale-95'
                    : img.hidden
                    ? 'border-zinc-800/60 opacity-60'
                    : 'border-zinc-800 hover:border-lycoris-600/60'
                }`}
              >
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={img.title}
                    draggable={false}
                    className={`w-full h-36 object-cover ${img.hidden ? 'grayscale' : ''}`}
                  />

                  <div className="absolute top-2 left-2 flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/80 border border-zinc-700 text-[10px] font-bold text-zinc-200">
                      <GripVertical className="w-3 h-3 text-zinc-400" />#{idx + 1}
                    </span>
                    {img.hidden && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-950/90 border border-amber-700/70 text-[10px] font-bold text-amber-300">
                        Oculta
                      </span>
                    )}
                  </div>

                  <div className="absolute top-2 right-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleGalleryHidden(img.id)}
                      title={img.hidden ? 'Mostrar foto no site' : 'Ocultar foto sem apagar'}
                      className={`p-1.5 rounded-md border transition-colors ${
                        img.hidden
                          ? 'bg-amber-600 hover:bg-amber-500 border-amber-400 text-white'
                          : 'bg-black/80 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
                      }`}
                    >
                      {img.hidden ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGallery(img.id)}
                      title="Excluir foto permanentemente"
                      className="p-1.5 rounded-md bg-black/80 hover:bg-red-600 border border-zinc-700 hover:border-red-500 text-white transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-xs text-white truncate">{img.title}</div>
                    <div className="text-[10px] text-zinc-400 truncate">{img.author}</div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveGallery(idx, -1)}
                      disabled={idx === 0}
                      title="Mover para trás"
                      className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-200 transition-colors"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveGallery(idx, 1)}
                      disabled={idx === gallery.length - 1}
                      title="Mover para frente"
                      className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-200 transition-colors"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
