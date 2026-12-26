import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { resolveSwatchFramePrice, resolveVariantSku } from '@/lib/productVariants';
import { resolveSwatchCoverImage } from '@/lib/productMedia';
import { calculateQuickViewUnitPrice } from '@/lib/quickViewPricing';
import { ProductCard } from '@/components/ui/ProductCard';
import { ProductPurchasePanel } from '@/components/pdp/ProductPurchasePanel';
import { QuickViewModal } from '@/components/ui/QuickViewModal';
import { EyewearThumbnail } from '@/components/ui/EyewearThumbnail';
import { productCustomizationKeys } from '@/hooks/useProductCustomization';
import { buildCustomizationCatalog, buildProductCustomizationPayload } from '@/lib/api/customizationResolver';
import { buildSeedCustomizationOptions } from '@/lib/db/seedCustomization';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';

function makeVariantProduct(): {
  product: EyewearProduct;
  defaultSwatch: FrameSwatch;
  premiumSwatch: FrameSwatch;
} {
  const base = HOLIDAY_BEST_SELLERS[0]!;
  const defaultSwatch: FrameSwatch = {
    ...base.swatches[0]!,
    id: 'sw-default',
    name: 'Obsidian Black',
    hex: '#111827',
    coverImageUrl: 'https://cdn.example.com/frames/obsidian-cover.webp',
  };
  const premiumSwatch: FrameSwatch = {
    ...base.swatches[0]!,
    id: 'sw-gold',
    name: 'Brushed Gold',
    hex: '#C5A059',
    sku: 'LMN-GOLD-99',
    priceDelta: 15,
    coverImageUrl: 'https://cdn.example.com/frames/gold-cover.webp',
  };
  const product: EyewearProduct = {
    ...base,
    price: 100,
    originalPrice: 120,
    sku: 'LMN-BASE-01',
    stock: 14,
    swatches: [defaultSwatch, premiumSwatch],
  };
  return { product, defaultSwatch, premiumSwatch };
}

function makeSeededPayload(product: EyewearProduct) {
  const catalog = buildCustomizationCatalog(buildSeedCustomizationOptions(), { version: 1 });
  return buildProductCustomizationPayload(catalog, product);
}

describe('Stage E — Storefront Integration', () => {
  it('resolves swatch-specific cover images, variant pricing, and SKUs accurately', () => {
    const { product, defaultSwatch, premiumSwatch } = makeVariantProduct();

    assert.equal(
      resolveSwatchCoverImage(product, defaultSwatch),
      'https://cdn.example.com/frames/obsidian-cover.webp'
    );
    assert.equal(
      resolveSwatchCoverImage(product, premiumSwatch),
      'https://cdn.example.com/frames/gold-cover.webp'
    );

    assert.equal(resolveSwatchFramePrice(product.price, defaultSwatch), 100);
    assert.equal(resolveSwatchFramePrice(product.price, premiumSwatch), 115);
    assert.equal(resolveVariantSku(product.sku, defaultSwatch), 'LMN-BASE-01');
    assert.equal(resolveVariantSku(product.sku, premiumSwatch), 'LMN-GOLD-99');

    assert.equal(
      calculateQuickViewUnitPrice(resolveSwatchFramePrice(product.price, premiumSwatch), 'single-vision'),
      115
    );
  });

  it('renders swatch cover image inside EyewearThumbnail and falls back safely when missing', () => {
    const { product, premiumSwatch } = makeVariantProduct();
    const imgHtml = renderToStaticMarkup(
      React.createElement(EyewearThumbnail, { product, swatch: premiumSwatch })
    );
    assert.match(imgHtml, /https:\/\/cdn\.example\.com\/frames\/gold-cover\.webp/);

    const noImgProduct: EyewearProduct = {
      ...product,
      imageUrl: undefined,
      galleryImages: [],
      swatches: [{ ...premiumSwatch, coverImageUrl: undefined, images: [] }],
    };
    const svgHtml = renderToStaticMarkup(
      React.createElement(EyewearThumbnail, {
        product: noImgProduct,
        swatch: noImgProduct.swatches[0]!,
      })
    );
    assert.match(svgHtml, /<svg/);
  });

  it('renders ProductCard with swatch cover image and base price', () => {
    const { product } = makeVariantProduct();
    const html = renderToStaticMarkup(
      React.createElement(ProductCard, {
        product,
        isFavorite: false,
        onToggleFavorite: () => {},
        onOpenQuickView: () => {},
        onAddToCart: () => {},
      })
    );
    assert.match(html, /obsidian-cover\.webp/);
    assert.match(html, /\$100\.00/);
  });

  it('renders QuickViewModal with swatch-specific SKU, price, and cover image from DB query cache', () => {
    const { product, premiumSwatch } = makeVariantProduct();
    const qc = new QueryClient();
    const payload = makeSeededPayload(product);
    qc.setQueryData(productCustomizationKeys.bySlug(product.slug), payload);

    const html = renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: qc },
        React.createElement(QuickViewModal, {
          product,
          initialSwatch: premiumSwatch,
          initialTryOn: false,
          onClose: () => {},
          onAddToCart: () => {},
        })
      )
    );
    assert.match(html, /LMN-GOLD-99/);
    assert.match(html, /\$115\.00/);
    assert.match(html, /gold-cover\.webp/);
  });

  it('renders ProductPurchasePanel with variant SKU, price delta badge, and adjusted total from DB options', () => {
    const { product, premiumSwatch } = makeVariantProduct();
    const payload = makeSeededPayload(product);
    const lensOptions = payload.groups.quickSelect;
    const html = renderToStaticMarkup(
      React.createElement(ProductPurchasePanel, {
        product,
        selectedSwatch: premiumSwatch,
        onSelectSwatch: () => {},
        lensOptions,
        selectedLens: lensOptions[0]!,
        onSelectLens: () => {},
        isFavorite: false,
        onToggleFavorite: () => {},
        onAddToBag: () => {},
        onStartCustomizer: () => {},
        totalReviewsCount: 10,
      })
    );
    assert.match(html, /LMN-GOLD-99/);
    assert.match(html, /\+\$15\.00/);
    assert.match(html, /\$115\.00/);
  });
});
