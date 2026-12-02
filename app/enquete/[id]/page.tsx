import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import PollSection from '@/components/PollSection';
import { getPollsStore } from '@/lib/polls';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const store = await getPollsStore();
  const poll = store.polls.find((p) => p.id === id);

  if (!poll) {
    return {
      title: 'Enquete | Lycoris Garden',
      description: 'Participe das enquetes e votações oficiais da comunidade Lycoris Garden.',
    };
  }

  const title = `Enquete: ${poll.title} | Lycoris Garden`;
  const description =
    poll.description?.trim() ||
    `Vote agora na enquete "${poll.title}" da comunidade Lycoris Garden!`;
  const ogImage = poll.banner_url || '/images/banner.jpg';

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      images: [ogImage],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function SinglePollPage({ params }: PageProps) {
  const { id } = await params;
  return (
    <main className="relative min-h-screen w-full max-w-[100vw] overflow-x-hidden flex flex-col bg-transparent">
      <Navbar />

      <div className="flex-1 pt-28 pb-16 flex flex-col items-center justify-center">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 mb-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-400 hover:text-lycoris-300 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar para a Página Inicial
          </Link>
        </div>

        <PollSection pollId={id} />
      </div>

      <Footer />
    </main>
  );
}
