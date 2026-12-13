import type { Metadata } from 'next';
import { appConfig } from '@/config/env';
import { getCollectionBySlug } from '@/lib/data';
import { CollectionPageClient } from '@/components/collections/CollectionPageClient';

interface CollectionRouteProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: CollectionRouteProps): Promise<Metadata> {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug);
  const collection = getCollectionBySlug(decodedSlug);

  if (!collection) {
    return {
      title: `Collection Not Found | ${appConfig.appName}`,
      description: 'Explore prescription eyeglasses, sunglasses, and blue-light eyewear collections.',
    };
  }

  const title = `${collection.title} | ${appConfig.appName}`;
  return {
    title,
    description: collection.description,
    openGraph: {
      title,
      description: collection.description,
      type: 'website',
    },
  };
}

export default async function CollectionPage({ params }: CollectionRouteProps) {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug);

  return <CollectionPageClient slug={decodedSlug} />;
}
