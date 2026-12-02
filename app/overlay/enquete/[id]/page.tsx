import React, { Suspense } from 'react';
import PollOverlayClient from '@/components/overlay/PollOverlayClient';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function PollOverlayPage({ params }: PageProps) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="w-screen h-screen bg-transparent" />}>
      <PollOverlayClient pollId={id} />
    </Suspense>
  );
}
