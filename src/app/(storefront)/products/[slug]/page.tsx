import type { Metadata } from 'next';
import { appConfig } from '@/config/env';
import { mongoCatalog } from '@/lib/db/catalog';
import { ProductDetailPageClient } from '@/components/pdp/ProductDetailPageClient';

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
  const related = product ? await mongoCatalog.getRelatedProducts(product, 4) : [];

  return (
    <ProductDetailPageClient
      slug={decodedSlug}
      product={product}
      related={related}
      initialSwatchId={initialSwatchId}
    />
  );
}
