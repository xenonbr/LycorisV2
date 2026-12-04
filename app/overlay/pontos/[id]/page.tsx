import PointsRankOverlayClient from '@/components/overlay/PointsRankOverlayClient';

export const dynamic = 'force-dynamic';

export default async function PointsRankOverlayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PointsRankOverlayClient widgetId={id} />;
}
