import PointsShopPublicClient from '@/components/PointsShopPublicClient';

export const dynamic = 'force-dynamic';

export default async function PublicPointsShopPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  return <PointsShopPublicClient shopKey={key} />;
}
