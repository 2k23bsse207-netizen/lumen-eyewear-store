import { cache } from 'react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { appConfig } from '@/config/env';
import { resolveSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { listProductReviewsWithStore } from '@/lib/api/reviewService';
import {
  buildProductCustomizationPayload,
  loadCustomizationCatalog,
} from '@/lib/api/customizationResolver';
import type { ProductCustomizationCatalog } from '@/lib/productCustomizationShared';
import { mongoCatalog } from '@/lib/db/catalog';
import { mongoReviewStore } from '@/lib/db/reviewStore';
import { mongoSessionStore } from '@/lib/db/sessionStore';
import { ProductDetailPageClient } from '@/components/pdp/ProductDetailPageClient';

export const dynamic = 'force-dynamic';

interface ProductRouteProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ color?: string | string[]; swatch?: string | string[] }>;
}

function decodeSlug(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Per-request memoization so generateMetadata and ProductPage share one lookup. */
const getCachedProductBySlug = cache((slug: string) =>
  mongoCatalog.getProductBySlug(slug)
);

async function resolveViewerUserId(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const session = await resolveSession(mongoSessionStore, sessionCookie);
    return session?.userId ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: ProductRouteProps): Promise<Metadata> {
  const { slug } = await params;
  // D11: server components read Mongo directly through the shared data layer.
  const product = await getCachedProductBySlug(decodeSlug(slug));

  if (!product) {
    return {
      title: `Frame Not Found | ${appConfig.appName}`,
      description: 'Browse our complete catalog of prescription glasses and sunglasses.',
    };
  }

  const title = `${product.name} — ${product.brandLine} | ${appConfig.appName}`;
  return {
    title,
    description: product.description,
    openGraph: {
      title,
      description: product.description,
      type: 'website',
    },
  };
}

export default async function ProductPage({ params, searchParams }: ProductRouteProps) {
  const [{ slug }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const decodedSlug = decodeSlug(slug);
  const rawColor = resolvedSearchParams?.color ?? resolvedSearchParams?.swatch;
  const initialSwatchId = Array.isArray(rawColor) ? rawColor[0] ?? null : rawColor ?? null;

  const [product, resolvedViewerUserId] = await Promise.all([
    getCachedProductBySlug(decodedSlug),
    resolveViewerUserId(),
  ]);
  const viewerUserId = product ? resolvedViewerUserId : null;

  const [related, initialReviews, initialCustomization] = product
    ? await Promise.all([
        mongoCatalog.getRelatedProducts(product, 4),
        listProductReviewsWithStore({
          slug: product.slug,
          query: { sort: 'newest', verifiedOnly: false },
          viewerUserId,
          store: mongoReviewStore,
        }),
        (async (): Promise<ProductCustomizationCatalog | null> => {
          try {
            const catalog = await loadCustomizationCatalog();
            return buildProductCustomizationPayload(catalog, product);
          } catch (error) {
            console.error('[pdp] failed to load customization options:', error);
            return null;
          }
        })(),
      ])
    : [[], null, null];

  return (
    <ProductDetailPageClient
      slug={decodedSlug}
      product={product}
      related={related}
      initialSwatchId={initialSwatchId}
      initialReviews={initialReviews}
      initialViewerId={viewerUserId}
      initialCustomization={initialCustomization}
    />
  );
}
