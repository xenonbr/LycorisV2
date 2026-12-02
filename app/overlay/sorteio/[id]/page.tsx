import React, { Suspense } from 'react';
import GiveawayOverlayClient from '@/components/overlay/GiveawayOverlayClient';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function GiveawayOverlayPage({ params }: PageProps) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="w-screen h-screen bg-transparent" />}>
      <GiveawayOverlayClient giveawayId={id} />
    </Suspense>
  );
}
