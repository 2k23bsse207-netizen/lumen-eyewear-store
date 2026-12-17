import type { Metadata } from 'next';
import { appConfig } from '@/config/env';
import { getCollectionBySlug } from '@/lib/data';
import { mongoCatalog } from '@/lib/db/catalog';
import { MAX_LIMIT } from '@/lib/api/pagination';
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
  // D4: static collection definitions; D11: products read from Mongo directly.
  const collection = getCollectionBySlug(decodedSlug);
  const products = collection
    ? (
        await mongoCatalog.getCollectionProducts(collection, {
          skip: 0,
          limit: MAX_LIMIT,
        })
      ).items
    : [];

  return <CollectionPageClient slug={decodedSlug} products={products} />;
}
