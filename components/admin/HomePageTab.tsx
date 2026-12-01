"use client";

import React, { useEffect, useState } from 'react';
import { Home, Sparkles, Moon, Compass, Upload, CheckCircle2 } from 'lucide-react';
import { HomePageContent } from '@/lib/types';
import { INITIAL_HOME_CONTENT } from '@/lib/mockData';
import { api, compressImageFile, formatBytes } from './adminApi';

interface HomePageTabProps {
  homeContent: HomePageContent;
  setHomeContent: React.Dispatch<React.SetStateAction<HomePageContent>>;
  showToast: (msg: string) => void;
}

export default function HomePageTab({
  homeContent,
  setHomeContent,
  showToast,
}: HomePageTabProps) {
  const [heroBulletsText, setHeroBulletsText] = useState<string>(
    homeContent.heroBullets.join('\n')
  );
  const [savingHomeContent, setSavingHomeContent] = useState(false);
  const [uploadingHomeBrandImage, setUploadingHomeBrandImage] = useState(false);
  const [homeBrandCompressionStats, setHomeBrandCompressionStats] = useState<string | null>(null);

  const bulletsKey = homeContent.heroBullets.join('\n');
  useEffect(() => {
    setHeroBulletsText(bulletsKey);
  }, [bulletsKey]);

  const handleHomeBrandImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingHomeBrandImage(true);
    setHomeBrandCompressionStats('Comprimindo imagem do quadro da marca...');
    try {
      const originalSize = file.size;
      const compressed = await compressImageFile(file, 1080, 0.85);
      const savedPct = Math.max(0, Math.round((1 - compressed.size / originalSize) * 100));

      const formData = new FormData();
      formData.append('file', compressed);
      formData.append('folder', 'homepage');

      const res = await api('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha no upload');

      setHomeContent((prev) => ({ ...prev, brandImageUrl: data.url }));
      setHomeBrandCompressionStats(
        `Comprimido: ${formatBytes(originalSize)} → ${formatBytes(compressed.size)} (WebP, -${savedPct}%)`
      );
      showToast('Imagem do quadro da página inicial enviada!');
    } catch (err: any) {
      setHomeBrandCompressionStats(null);
      showToast(err.message || 'Erro ao enviar imagem');
    } finally {
      setUploadingHomeBrandImage(false);
      e.target.value = '';
    }
  };

  const handleSaveHomeContent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingHomeContent(true);
    try {
      const bullets = heroBulletsText
        .split('\n')
        .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
        .filter((line) => line.length > 0);

      const payload: HomePageContent = {
        ...homeContent,
        heroBullets: bullets.length > 0 ? bullets : INITIAL_HOME_CONTENT.heroBullets,
      };

      const res = await api('/api/homepage', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Erro ao salvar blocos da página inicial');
        return;
      }
      if (data && data.aboutBadge) {
        setHomeContent(data);
        if (Array.isArray(data.heroBullets)) {
          setHeroBulletsText(data.heroBullets.join('\n'));
        }
      }
      showToast('Blocos da página inicial atualizados no site!');
    } catch {
      showToast('Erro de conexão ao salvar página inicial');
    } finally {
      setSavingHomeContent(false);
    }
  };

  const handleResetHomeContent = () => {
    if (
      !confirm(
        'Restaurar os textos originais dos blocos da página inicial no formulário? (Clique em Salvar depois para aplicar no site)'
      )
    ) {
      return;
    }
    setHomeContent({ ...INITIAL_HOME_CONTENT });
    setHeroBulletsText(INITIAL_HOME_CONTENT.heroBullets.join('\n'));
    setHomeBrandCompressionStats(null);
    showToast('Textos originais carregados no formulário!');
  };

  return (
    <form onSubmit={handleSaveHomeContent} className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-zinc-950/90 border border-lycoris-900/50 backdrop-blur-md">
        <div>
          <h2 className="font-serif text-lg sm:text-xl font-bold text-white flex items-center gap-2">
            <Home className="w-5 h-5 text-lycoris-400" />
            Edição dos Blocos da Página Inicial
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Personalize o bloco <strong>Manifesto da Comunidade</strong> (título, descrição, cards Atmosfera &amp; Diversão e quadro lateral) e os textos do <strong>Banner Principal</strong>.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleResetHomeContent}
            className="px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold transition-colors"
          >
            Restaurar Padrão
          </button>
          <button
            type="submit"
            disabled={savingHomeContent}
            className="px-5 py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lycoris-glow transition-all"
          >
            {savingHomeContent ? 'Salvando...' : 'Salvar Blocos da Página Inicial'}
          </button>
        </div>
      </div>

      {/* BLOCO 1: MANIFESTO DA COMUNIDADE */}
      <div className="p-6 rounded-2xl bg-zinc-950/90 border border-lycoris-800/50 backdrop-blur-md space-y-6">
        <div className="flex items-center justify-between border-b border-zinc-800/80 pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-lycoris-950 border border-lycoris-800 text-lycoris-300 text-[10px] font-bold uppercase tracking-wider mb-1">
              <Sparkles className="w-3 h-3" />
              Bloco Principal — Seção Sobre
            </span>
            <h3 className="font-serif text-base sm:text-lg font-bold text-white">
              Manifesto da Comunidade, Cards &amp; Quadro Lateral
            </h3>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Selo Superior (Badge)</label>
              <input
                type="text"
                required
                maxLength={70}
                value={homeContent.aboutBadge}
                onChange={(e) => setHomeContent({ ...homeContent, aboutBadge: e.target.value })}
                placeholder="Ex: Manifesto da Comunidade"
                className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Título (Início em Branco)</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={homeContent.aboutTitleStart}
                  onChange={(e) =>
                    setHomeContent({ ...homeContent, aboutTitleStart: e.target.value })
                  }
                  placeholder="Um Jardim Carmesim Onde a"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                />
              </div>
              <div>
                <label className="block text-xs text-lycoris-400 font-semibold mb-1">
                  Destaque (em Carmesim)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={homeContent.aboutTitleHighlight}
                  onChange={(e) =>
                    setHomeContent({ ...homeContent, aboutTitleHighlight: e.target.value })
                  }
                  placeholder="Arte e a Conexão"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-lycoris-700/70 text-lycoris-300 text-xs font-semibold focus:outline-none focus:border-lycoris-500"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Título (Final em Branco)</label>
                <input
                  type="text"
                  maxLength={100}
                  value={homeContent.aboutTitleEnd}
                  onChange={(e) =>
                    setHomeContent({ ...homeContent, aboutTitleEnd: e.target.value })
                  }
                  placeholder="Florescem"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Texto Principal do Manifesto</label>
              <textarea
                required
                rows={4}
                maxLength={700}
                value={homeContent.aboutDescription}
                onChange={(e) =>
                  setHomeContent({ ...homeContent, aboutDescription: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs leading-relaxed focus:outline-none focus:border-lycoris-500 resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-gradient-to-br from-lycoris-950/40 via-zinc-950 to-black border border-lycoris-500/50 space-y-3">
                <div className="flex items-center gap-2 text-lycoris-300 font-serif font-bold text-xs uppercase tracking-wider">
                  <Moon className="w-4 h-4 text-lycoris-400" />
                  <span>Sub-bloco 1 (Neon Carmesim)</span>
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Título do Bloco 1</label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={homeContent.block1Title}
                    onChange={(e) => setHomeContent({ ...homeContent, block1Title: e.target.value })}
                    placeholder="ATMOSFERA"
                    className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs font-bold focus:outline-none focus:border-lycoris-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Descrição do Bloco 1</label>
                  <textarea
                    required
                    rows={3}
                    maxLength={240}
                    value={homeContent.block1Description}
                    onChange={(e) =>
                      setHomeContent({ ...homeContent, block1Description: e.target.value })
                    }
                    className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500 resize-none"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-gradient-to-br from-amber-950/30 via-zinc-950 to-black border border-gothic-gold/50 space-y-3">
                <div className="flex items-center gap-2 text-gothic-gold font-serif font-bold text-xs uppercase tracking-wider">
                  <Compass className="w-4 h-4 text-gothic-gold" />
                  <span>Sub-bloco 2 (Neon Dourado)</span>
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Título do Bloco 2</label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={homeContent.block2Title}
                    onChange={(e) => setHomeContent({ ...homeContent, block2Title: e.target.value })}
                    placeholder="DIVERSÃO"
                    className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs font-bold focus:outline-none focus:border-gothic-gold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Descrição do Bloco 2</label>
                  <textarea
                    required
                    rows={3}
                    maxLength={240}
                    value={homeContent.block2Description}
                    onChange={(e) =>
                      setHomeContent({ ...homeContent, block2Description: e.target.value })
                    }
                    className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-gothic-gold resize-none"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 p-4 rounded-2xl bg-zinc-900/50 border border-zinc-800 space-y-4 h-fit">
            <h4 className="font-serif text-sm font-bold text-white">
              Quadro Lateral da Marca (Direita)
            </h4>

            <div className="relative w-full max-w-[240px] mx-auto aspect-square rounded-2xl overflow-hidden border border-lycoris-600/40 shadow-lycoris-glow">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={homeContent.brandImageUrl || '/images/brand-guide.jpg'}
                alt="Prévia do Quadro"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent flex flex-col justify-end p-4">
                <span className="text-[10px] uppercase tracking-widest text-lycoris-400 font-bold">
                  {homeContent.brandEyebrow}
                </span>
                <span className="font-serif text-base font-bold text-white">
                  {homeContent.brandTitle}
                </span>
                <span className="text-[11px] text-zinc-300 mt-0.5">
                  {homeContent.brandSubtitle}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl border border-dashed border-lycoris-700/60 hover:border-lycoris-500 bg-zinc-950/70 hover:bg-zinc-950 cursor-pointer transition-colors text-center">
                <Upload className="w-4 h-4 text-lycoris-400" />
                <span className="text-xs font-semibold text-zinc-200">
                  {uploadingHomeBrandImage
                    ? 'Comprimindo e enviando...'
                    : 'Trocar imagem pelo computador (WebP)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingHomeBrandImage}
                  onChange={handleHomeBrandImageUpload}
                  className="hidden"
                />
              </label>

              {homeBrandCompressionStats && (
                <p className="text-[11px] text-emerald-400 font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{homeBrandCompressionStats}</span>
                </p>
              )}

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  URL da Imagem do Quadro
                </label>
                <input
                  type="text"
                  required
                  value={homeContent.brandImageUrl}
                  onChange={(e) =>
                    setHomeContent({ ...homeContent, brandImageUrl: e.target.value })
                  }
                  placeholder="/images/brand-guide.jpg"
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Sobretítulo (Carmesim)</label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={homeContent.brandEyebrow}
                  onChange={(e) =>
                    setHomeContent({ ...homeContent, brandEyebrow: e.target.value })
                  }
                  placeholder="Lycoris Garden"
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Título do Quadro</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={homeContent.brandTitle}
                  onChange={(e) => setHomeContent({ ...homeContent, brandTitle: e.target.value })}
                  placeholder="Comunidade Oficial"
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Legenda Inferior do Quadro</label>
              <input
                type="text"
                required
                maxLength={120}
                value={homeContent.brandSubtitle}
                onChange={(e) =>
                  setHomeContent({ ...homeContent, brandSubtitle: e.target.value })
                }
                placeholder="Faça parte você tambem!"
                className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* BLOCO 2: BANNER DO TOPO (HERO) */}
      <div className="p-6 rounded-2xl bg-zinc-950/90 border border-zinc-800/90 backdrop-blur-md space-y-5">
        <div className="border-b border-zinc-800/80 pb-3">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-300 text-[10px] font-bold uppercase tracking-wider mb-1">
            Topo da Página — Hero
          </span>
          <h3 className="font-serif text-base sm:text-lg font-bold text-white">
            Textos, Tópicos e Botão do Banner Inicial
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Selo Flutuante do Topo</label>
            <input
              type="text"
              required
              maxLength={90}
              value={homeContent.heroBadge}
              onChange={(e) => setHomeContent({ ...homeContent, heroBadge: e.target.value })}
              placeholder="VRChat Community • Red Spider Lily"
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
            />
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Frase Principal (em Dourado abaixo de LYCORIS GARDEN)
            </label>
            <input
              type="text"
              required
              maxLength={180}
              value={homeContent.heroQuote}
              onChange={(e) => setHomeContent({ ...homeContent, heroQuote: e.target.value })}
              placeholder="Lycoris‚ um jardim onde a vida e a morte se encontram."
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-6">
            <label className="block text-xs text-zinc-400 mb-1">
              Lista de Tópicos do Banner (1 tópico por linha)
            </label>
            <textarea
              rows={4}
              value={heroBulletsText}
              onChange={(e) => setHeroBulletsText(e.target.value)}
              placeholder={'Instâncias com DJs\nSorteios\nEventos e atividades especiais'}
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs leading-relaxed focus:outline-none focus:border-lycoris-500 resize-none"
            />
          </div>

          <div className="md:col-span-6 space-y-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Frase de Convite em Itálico (abaixo dos tópicos)
              </label>
              <input
                type="text"
                maxLength={160}
                value={homeContent.heroInviteQuote}
                onChange={(e) =>
                  setHomeContent({ ...homeContent, heroInviteQuote: e.target.value })
                }
                placeholder="Entre no jardim, e se torne um Lírio."
                className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Texto do Botão Principal</label>
                <input
                  type="text"
                  required
                  maxLength={70}
                  value={homeContent.heroCtaText}
                  onChange={(e) =>
                    setHomeContent({ ...homeContent, heroCtaText: e.target.value })
                  }
                  placeholder="Filiação ao Grupo no VRChat"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Link do Botão Principal (URL)</label>
                <input
                  type="url"
                  required
                  maxLength={300}
                  value={homeContent.heroCtaUrl}
                  onChange={(e) =>
                    setHomeContent({ ...homeContent, heroCtaUrl: e.target.value })
                  }
                  placeholder="https://vrc.group/LYCORI.7672"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={savingHomeContent}
            className="px-6 py-3 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lycoris-glow transition-all"
          >
            {savingHomeContent ? 'Salvando...' : 'Salvar Blocos da Página Inicial'}
          </button>
        </div>
      </div>
    </form>
  );
}
