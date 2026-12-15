"use client";

import React, { useEffect } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Route error boundary caught:', error);
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-20">
      <div className="max-w-md w-full rounded-3xl bg-zinc-950/90 border border-lycoris-500/40 p-8 text-center space-y-4 backdrop-blur-xl shadow-2xl">
        <div className="w-12 h-12 rounded-2xl bg-lycoris-950/80 border border-lycoris-500/50 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6 text-lycoris-400" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-serif text-xl font-bold text-white">
            Ops! Algo deu errado ao carregar
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Ocorreu uma instabilidade temporária no navegador. Clique no botão abaixo para
            recarregar a página.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="px-5 py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Tentar novamente
          </button>
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') window.location.reload();
            }}
            className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold transition-colors"
          >
            Recarregar
          </button>
        </div>
      </div>
    </div>
  );
}
