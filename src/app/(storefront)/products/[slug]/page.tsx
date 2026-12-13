import type { Metadata } from 'next';
import { appConfig } from '@/config/env';
import { getProductBySlug } from '@/lib/data';
import { ProductDetailPageClient } from '@/components/pdp/ProductDetailPageClient';

interface ProductRouteProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ color?: string | string[]; swatch?: string | string[] }>;
}

export async function generateMetadata({ params }: ProductRouteProps): Promise<Metadata> {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug);
  const product = getProductBySlug(decodedSlug);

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
  const decodedSlug = decodeURIComponent(slug);
  const rawColor = resolvedSearchParams?.color ?? resolvedSearchParams?.swatch;
  const initialSwatchId = Array.isArray(rawColor) ? rawColor[0] ?? null : rawColor ?? null;

  return <ProductDetailPageClient slug={decodedSlug} initialSwatchId={initialSwatchId} />;
}
