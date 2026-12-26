import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALL_PRODUCTS } from '@/lib/data';
import { selectHomepageCarousels } from '@/lib/homepageCatalog';
import { TrustStrip } from '@/components/home/TrustStrip';
import { Footer } from '@/components/layout/Footer';
import { ProductCarouselSection } from '@/components/home/ProductCarouselSection';

describe('Stage C — Homepage Functionality & Loading Optimization', () => {
  it('selectHomepageCarousels returns distinct active Best Sellers and Trending Now without duplicates or inactive items', () => {
    const withInactive = [
      ...ALL_PRODUCTS.map((p) => ({ ...p, status: 'active' as const })),
      {
        ...ALL_PRODUCTS[0]!,
        id: 'inactive-test',
        slug: 'inactive-test',
        status: 'inactive' as const,
        categoryTags: ['best-sellers', 'new-arrivals'],
      },
      // Duplicate ID should be ignored
      { ...ALL_PRODUCTS[0]!, status: 'active' as const },
    ];

    const { bestSellers, trendingNow } = selectHomepageCarousels(withInactive);

    assert.ok(bestSellers.length >= 5);
    assert.ok(trendingNow.length >= 5);

    const bestIds = new Set(bestSellers.map((p) => p.id));
    const trendingIds = new Set(trendingNow.map((p) => p.id));

    assert.equal(bestIds.size, bestSellers.length);
    assert.equal(trendingIds.size, trendingNow.length);
    assert.equal(bestIds.has('inactive-test'), false);
    assert.equal(trendingIds.has('inactive-test'), false);

    // No overlap between Best Sellers and Trending Now on the homepage.
    for (const id of trendingIds) {
      assert.equal(bestIds.has(id), false);
    }
  });

  it('TrustStrip removes fabricated Trustpilot claims and keeps verified Lumen benefits', () => {
    const html = renderToStaticMarkup(
      createElement(TrustStrip, {
        onOpenTryOn: () => {},
        onShowGuarantee: () => {},
      })
    );

    assert.equal(html.includes('Trustpilot'), false);
    assert.equal(html.includes('150K+'), false);
    assert.equal(html.includes('150,000'), false);
    assert.equal(html.includes('14-Day'), false);
    assert.ok(html.includes('aria-label="Store benefits"'));
    assert.ok(html.includes('Free Shipping'));
    assert.ok(html.includes('Custom Lenses'));
    assert.ok(html.includes('5–7 Day Shipping'));
    assert.ok(html.includes('FSA / HSA Eligible'));
    assert.ok(html.includes('30-Day Returns'));
    assert.ok(html.includes('Virtual Try-On'));
  });

  it('Footer removes unsupported awards/certifications and contradictory 24/7 support hours', () => {
    const html = renderToStaticMarkup(
      createElement(Footer, {
        onSelectLink: () => {},
      })
    );

    assert.equal(html.includes("America's Best"), false);
    assert.equal(html.includes('America&#x27;s Best'), false);
    assert.equal(html.includes('BBB Accredited'), false);
    assert.equal(html.includes('TrustedSite'), false);
    assert.equal(html.includes('24/7'), false);
    assert.ok(html.includes('5:00 AM – 9:00 PM PT daily'));
    assert.ok(html.includes('<h2'));
    assert.ok(html.includes('<h3'));
  });

  it('ProductCarouselSection renders accessible carousel semantics, snap scrolling, and fixed card widths', () => {
    const sampleProducts = ALL_PRODUCTS.slice(0, 6);
    const html = renderToStaticMarkup(
      createElement(ProductCarouselSection, {
        id: 'trending-now',
        title: 'TRENDING NOW',
        products: sampleProducts,
        theme: 'teal',
        favorites: [],
        onToggleFavorite: () => {},
        onOpenQuickView: () => {},
        onAddToCart: () => {},
        shopAllHref: '/collections/trending-now',
      })
    );

    assert.ok(html.includes('aria-labelledby="trending-now-heading"'));
    assert.ok(html.includes('id="trending-now-heading"'));
    assert.ok(html.includes('aria-roledescription="carousel"'));
    assert.ok(html.includes('snap-x snap-mandatory'));
    assert.ok(html.includes('w-[268px] sm:w-[278px] shrink-0 snap-start'));
    assert.ok(html.includes('tabindex="0"'));
    for (const product of sampleProducts) {
      assert.ok(html.includes(product.name));
    }
  });

  it('Home page server component preloads active catalog and hydrates React Query', () => {
    const pageSrc = readFileSync(
      resolve(process.cwd(), 'src/app/(storefront)/page.tsx'),
      'utf8'
    );
    assert.ok(pageSrc.includes('mongoCatalog.listProducts'));
    assert.ok(pageSrc.includes('HydrationBoundary'));
    assert.ok(pageSrc.includes('initialCatalog={initialCatalog}'));
    assert.ok(pageSrc.includes('@/lib/catalogKeys'));
    assert.equal(pageSrc.includes('@/hooks/useCatalog'), false);
  });
});
