import React, { Suspense } from 'react';
import SupporterWidgetOverlayClient from '@/components/overlay/SupporterWidgetOverlayClient';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function SupporterWidgetOverlayPage({ params }: PageProps) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="w-screen h-screen bg-transparent" />}>
      <SupporterWidgetOverlayClient widgetId={id} />
    </Suspense>
  );
}
