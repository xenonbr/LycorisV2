import React, { Suspense } from 'react';
import TimerOverlayClient from '@/components/overlay/TimerOverlayClient';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function TimerOverlayPage({ params }: PageProps) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="w-screen h-screen bg-transparent" />}>
      <TimerOverlayClient timerId={id} />
    </Suspense>
  );
}
