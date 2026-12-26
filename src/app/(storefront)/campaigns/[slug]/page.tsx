import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { appConfig } from '@/config/env';
import { getPublicCampaignBySlug } from '@/lib/db/adminCampaignStore';
import { CampaignLandingClient } from '@/components/campaigns/CampaignLandingClient';

export const dynamic = 'force-dynamic';

interface CampaignRouteProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: CampaignRouteProps): Promise<Metadata> {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug);
  const campaign = await getPublicCampaignBySlug(decodedSlug);

  if (!campaign) {
    return {
      title: `Campaign Not Found | ${appConfig.appName}`,
      description: 'Explore prescription eyeglasses, sunglasses, and curated eyewear campaigns.',
    };
  }

  const title = `${campaign.title} | ${appConfig.appName}`;
  const description =
    campaign.description ||
    campaign.subtitle ||
    `Explore curated frames featured in ${campaign.title}.`;
  const ogImage = campaign.media.desktop.url;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      ...(ogImage ? { images: [{ url: ogImage, alt: campaign.media.desktop.alt || campaign.title }] } : {}),
    },
  };
}

export default async function CampaignLandingPage({ params }: CampaignRouteProps) {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug);
  const campaign = await getPublicCampaignBySlug(decodedSlug);

  if (!campaign) {
    notFound();
  }

  return <CampaignLandingClient campaign={campaign} />;
}
