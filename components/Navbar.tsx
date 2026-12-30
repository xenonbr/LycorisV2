"use client";

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Sparkles, Calendar, Image as ImageIcon, HeartHandshake, ShoppingBag, ExternalLink, Menu, X } from 'lucide-react';

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Trava scroll de fundo quando o menu mobile estiver aberto
  useEffect(() => {
    if (mobileMenuOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [mobileMenuOpen]);

  return (
    <header
      style={{ '--reveal-delay': '60ms' } as React.CSSProperties}
      className={`lycoris-reveal-step fixed top-0 left-0 right-0 z-[70] transition-all duration-300 ${
        mobileMenuOpen
          ? 'bg-[#080808] border-b border-lycoris-900/40 shadow-2xl'
          : scrolled
          ? 'bg-gothic-bg/90 backdrop-blur-md border-b border-lycoris-900/30 shadow-lycoris-glow'
          : 'bg-transparent'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between">
        {/* Logo / Flor de Lycoris */}
        <Link href="/" className="group flex items-center gap-2.5 sm:gap-3 min-w-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/favicon.png"
            alt="Lycoris Garden Logo"
            className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 object-contain drop-shadow-[0_0_10px_rgba(225,29,72,0.45)] group-hover:scale-110 transition-transform duration-300"
          />
          <div className="truncate">
            <span className="font-serif text-lg sm:text-2xl font-bold tracking-wider text-zinc-100 group-hover:text-white transition-colors">
              LYCORIS <span className="text-lycoris-500">GARDEN</span>
            </span>
            <span className="block text-[9px] sm:text-[10px] tracking-widest text-zinc-400 uppercase font-sans -mt-0.5">
              VRChat Community
            </span>
          </div>
        </Link>

        {/* Links Desktop */}
        <nav className="hidden md:flex items-center gap-7 font-sans text-sm font-medium text-zinc-300">
          <Link
            href="/#sobre"
            className="group/nav relative py-1 hover:text-lycoris-400 active:scale-95 transition-all duration-200 flex items-center gap-1.5 after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-lycoris-500 after:scale-x-0 hover:after:scale-x-100 after:transition-transform after:duration-300 after:origin-center"
          >
            <Sparkles className="w-4 h-4 text-lycoris-500 transition-transform duration-200 group-hover/nav:scale-110" />
            Sobre
          </Link>
          <Link
            href="/#eventos"
            className="group/nav relative py-1 hover:text-lycoris-400 active:scale-95 transition-all duration-200 flex items-center gap-1.5 after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-lycoris-500 after:scale-x-0 hover:after:scale-x-100 after:transition-transform after:duration-300 after:origin-center"
          >
            <Calendar className="w-4 h-4 text-lycoris-500 transition-transform duration-200 group-hover/nav:scale-110" />
            Eventos
          </Link>
          <Link
            href="/galeria"
            className="group/nav relative py-1 hover:text-lycoris-400 active:scale-95 transition-all duration-200 flex items-center gap-1.5 after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-lycoris-500 after:scale-x-0 hover:after:scale-x-100 after:transition-transform after:duration-300 after:origin-center"
          >
            <ImageIcon className="w-4 h-4 text-lycoris-500 transition-transform duration-200 group-hover/nav:scale-110" />
            Galeria
          </Link>
          <Link
            href="/apoiadores"
            className="group/nav relative py-1 hover:text-lycoris-400 active:scale-95 transition-all duration-200 flex items-center gap-1.5 after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-gothic-gold after:scale-x-0 hover:after:scale-x-100 after:transition-transform after:duration-300 after:origin-center"
          >
            <HeartHandshake className="w-4 h-4 text-gothic-gold transition-transform duration-200 group-hover/nav:scale-110" />
            Parceiros
          </Link>
          <Link
            href="/lojas"
            className="group/nav relative py-1 hover:text-lycoris-400 active:scale-95 transition-all duration-200 flex items-center gap-1.5 after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-gothic-gold after:scale-x-0 hover:after:scale-x-100 after:transition-transform after:duration-300 after:origin-center"
          >
            <ShoppingBag className="w-4 h-4 text-gothic-gold transition-transform duration-200 group-hover/nav:scale-110" />
            Lojas Parceiras
          </Link>
        </nav>

        {/* Botão de Ação Direto (Filiação VRChat) */}
        <div className="hidden md:flex items-center">
          <a
            href="https://vrc.group/LYCORI.7672"
            target="_blank"
            rel="noopener noreferrer"
            className="relative group overflow-hidden rounded-full p-[1px] focus:outline-none focus:ring-2 focus:ring-lycoris-500"
          >
            <span className="absolute inset-0 bg-gradient-to-r from-lycoris-600 via-lycoris-500 to-lycoris-800 rounded-full animate-pulseGlow" />
            <span className="relative flex items-center gap-2 px-5 py-2.5 rounded-full bg-gothic-bg hover:bg-black/80 text-white text-sm font-semibold tracking-wide transition-all duration-300 group-hover:shadow-lycoris-glow">
              <span>Entrar no Grupo VRChat</span>
              <ExternalLink className="w-4 h-4 text-lycoris-400 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </a>
        </div>

        {/* Menu Mobile Toggle */}
        <div className="md:hidden flex items-center">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="text-zinc-300 hover:text-white p-2 rounded-lg bg-zinc-900/80 border border-zinc-800"
            aria-label="Abrir Menu"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Drawer e Backdrop Mobile (renderizados no body via Portal para evitar clipping e problemas de stacking context) */}
      {mobileMenuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            {/* Backdrop Mobile para fechar ao clicar fora */}
            <div
              className="fixed inset-0 top-16 sm:top-20 bg-black/75 backdrop-blur-sm z-[75] md:hidden cursor-pointer"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />

            {/* Drawer Mobile com animação suave de abertura */}
            <div className="lycoris-expand-panel fixed top-16 sm:top-20 inset-x-0 z-[80] md:hidden bg-[#080808]/95 border-b border-lycoris-800/50 backdrop-blur-2xl px-5 py-5 space-y-1.5 shadow-[0_25px_50px_rgba(0,0,0,0.95)]">
              <Link
                href="/#sobre"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 text-zinc-100 hover:bg-zinc-900 active:text-lycoris-400 font-medium py-3 px-3.5 rounded-xl bg-zinc-950/80 border border-zinc-900"
              >
                <Sparkles className="w-4 h-4 text-lycoris-500" />
                <span>Sobre</span>
              </Link>
              <Link
                href="/#eventos"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 text-zinc-100 hover:bg-zinc-900 active:text-lycoris-400 font-medium py-3 px-3.5 rounded-xl bg-zinc-950/80 border border-zinc-900"
              >
                <Calendar className="w-4 h-4 text-lycoris-500" />
                <span>Eventos</span>
              </Link>
              <Link
                href="/galeria"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 text-zinc-100 hover:bg-zinc-900 active:text-lycoris-400 font-medium py-3 px-3.5 rounded-xl bg-zinc-950/80 border border-zinc-900"
              >
                <ImageIcon className="w-4 h-4 text-lycoris-500" />
                <span>Galeria Comunitária</span>
              </Link>
              <Link
                href="/apoiadores"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 text-zinc-100 hover:bg-zinc-900 active:text-lycoris-400 font-medium py-3 px-3.5 rounded-xl bg-zinc-950/80 border border-zinc-900"
              >
                <HeartHandshake className="w-4 h-4 text-gothic-gold" />
                <span>Parceiros &amp; Apoiadores</span>
              </Link>
              <Link
                href="/lojas"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 text-zinc-100 hover:bg-zinc-900 active:text-lycoris-400 font-medium py-3 px-3.5 rounded-xl bg-zinc-950/80 border border-zinc-900"
              >
                <ShoppingBag className="w-4 h-4 text-gothic-gold" />
                <span>Lojas Parceiras</span>
              </Link>
              <div className="pt-3">
                <a
                  href="https://vrc.group/LYCORI.7672"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-lycoris-600 active:bg-lycoris-700 text-white font-semibold shadow-lycoris-glow text-sm"
                >
                  <span>Entrar no Grupo VRChat</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            </div>
          </>,
          document.body
        )}
    </header>
  );
}
