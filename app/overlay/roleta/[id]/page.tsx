import React, { Suspense } from 'react';
import WheelOverlayClient from '@/components/overlay/WheelOverlayClient';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function WheelOverlayPage({ params }: PageProps) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="w-screen h-screen bg-transparent" />}>
      <WheelOverlayClient wheelId={id} />
    </Suspense>
  );
}
