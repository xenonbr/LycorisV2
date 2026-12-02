import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import GiveawayPublicClient from '@/components/GiveawayPublicClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sorteio Oficial | Lycoris Garden',
  description: 'Participe dos sorteios e giveaways ao vivo da comunidade Lycoris Garden.',
};

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function GiveawayPublicPage({ params }: PageProps) {
  const { id } = await params;

  return (
    <main className="relative min-h-screen w-full max-w-[100vw] overflow-x-hidden flex flex-col bg-transparent">
      <Navbar />

      <div className="flex-1 pt-28 pb-16 flex flex-col items-center justify-center">
        <div className="w-full max-w-xl mx-auto px-4 mb-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-400 hover:text-lycoris-300 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar para a Página Inicial
          </Link>
        </div>

        <GiveawayPublicClient giveawayId={id} />
      </div>

      <Footer />
    </main>
  );
}
