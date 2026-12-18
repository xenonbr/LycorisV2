import GrimoireOverlayClient from '@/components/overlay/GrimoireOverlayClient';

export const dynamic = 'force-dynamic';

export default async function GrimoireOverlayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <GrimoireOverlayClient widgetId={id} />;
}
