import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { appConfig } from '@/config/env';
import { resolveSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { listProductReviewsWithStore } from '@/lib/api/reviewService';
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

export async function generateMetadata({ params }: ProductRouteProps): Promise<Metadata> {
  const { slug } = await params;
  // D11: server components read Mongo directly through the shared data layer.
  const product = await mongoCatalog.getProductBySlug(decodeSlug(slug));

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
  const { slug } = await params;
  const resolvedSearchParams = await searchParams;
  const decodedSlug = decodeSlug(slug);
  const rawColor = resolvedSearchParams?.color ?? resolvedSearchParams?.swatch;
  const initialSwatchId = Array.isArray(rawColor) ? rawColor[0] ?? null : rawColor ?? null;

  const product = await mongoCatalog.getProductBySlug(decodedSlug);

  let viewerUserId: string | null = null;
  if (product) {
    try {
      const cookieStore = await cookies();
      const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
      const session = await resolveSession(mongoSessionStore, sessionCookie);
      viewerUserId = session?.userId ?? null;
    } catch {
      viewerUserId = null;
    }
  }

  const [related, initialReviews] = product
    ? await Promise.all([
        mongoCatalog.getRelatedProducts(product, 4),
        listProductReviewsWithStore({
          slug: product.slug,
          query: { sort: 'newest', verifiedOnly: false },
          viewerUserId,
          store: mongoReviewStore,
        }),
      ])
    : [[], null];

  return (
    <ProductDetailPageClient
      slug={decodedSlug}
      product={product}
      related={related}
      initialSwatchId={initialSwatchId}
      initialReviews={initialReviews}
      initialViewerId={viewerUserId}
    />
  );
}
