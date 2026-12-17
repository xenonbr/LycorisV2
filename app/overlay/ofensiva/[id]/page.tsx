import StreakRankOverlayClient from '@/components/overlay/StreakRankOverlayClient';

export const dynamic = 'force-dynamic';

export default async function StreakRankOverlayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StreakRankOverlayClient widgetId={id} />;
}
