import React, { Suspense } from 'react';
import GoalOverlayClient from '@/components/overlay/GoalOverlayClient';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function GoalOverlayPage({ params }: PageProps) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="w-screen h-screen bg-transparent" />}>
      <GoalOverlayClient goalId={id} />
    </Suspense>
  );
}
