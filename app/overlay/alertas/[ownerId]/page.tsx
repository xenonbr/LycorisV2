import React, { Suspense } from 'react';
import AlertsOverlayClient from '@/components/overlay/AlertsOverlayClient';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ ownerId: string }>;
}

export default async function AlertsOverlayPage({ params }: PageProps) {
  const { ownerId } = await params;
  return (
    <Suspense fallback={<div className="w-screen h-screen bg-transparent" />}>
      <AlertsOverlayClient ownerId={decodeURIComponent(ownerId)} />
    </Suspense>
  );
}
