import { ScanAssetClient } from "@/components/assets/scan-client";

export const dynamic = "force-dynamic";

export default async function ScanAssetTagPage({
  params,
}: {
  params: Promise<{ assetTag: string }>;
}) {
  const { assetTag } = await params;
  return <ScanAssetClient initialTag={decodeURIComponent(assetTag)} />;
}
