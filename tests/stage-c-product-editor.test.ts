import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProductGalleryPanel } from '@/components/admin/product-editor/ProductGalleryPanel';
import { VariantCard } from '@/components/admin/product-editor/VariantCard';
import {
  FeaturesListEditor,
  parseFeaturesList,
  serializeFeaturesList,
} from '@/components/admin/product-editor/FeaturesListEditor';
import { EditorSectionCard } from '@/components/admin/product-editor/EditorSectionCard';
import { ProductSpecsSection } from '@/components/pdp/ProductSpecsSection';
import { adminProductCreateSchema } from '@/lib/api/adminProductSchema';
import { assertProductReadyToPublish } from '@/lib/api/adminProductService';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { EyewearProduct, ProductImageAsset } from '@/types/eyewear';

const baseProps = {
  hasProduct: true,
  scope: 'product' as const,
  scopeLabel: 'main product images',
  shape: 'round' as const,
  lensType: 'clear' as const,
  assets: [] as ProductImageAsset[],
  coverImageId: undefined,
  queued: [],
  metaDrafts: {},
  busy: false,
  error: null,
  onPickFiles: () => {},
  onRemoveQueued: () => {},
  onReorder: () => {},
  onSetCover: () => {},
  onDeleteAsset: () => {},
  onMetaDraftChange: () => {},
  onSaveMeta: () => {},
};

describe('Stage C: ProductGalleryPanel rendering & simplified UX', () => {
  it('renders a clean drag-and-drop upload zone without save-first clutter', () => {
    const html = renderToStaticMarkup(
      createElement(ProductGalleryPanel, {
        ...baseProps,
        hasProduct: false,
      })
    );
    assert.ok(html.includes('Drag &amp; drop images here'));
    assert.ok(html.includes('Add Images'));
    assert.ok(html.includes('Options'));
    assert.equal(html.includes('Save the product first'), false);
    assert.equal(html.includes('Files upload when you save'), false);
    assert.ok(html.includes('type="file"'));
  });

  it('renders an independent gallery per scope with its own upload box', () => {
    const product = HOLIDAY_BEST_SELLERS[0]!;
    const swatch = product.swatches[0]!;
    const mainHtml = renderToStaticMarkup(
      createElement(ProductGalleryPanel, baseProps)
    );
    const swatchHtml = renderToStaticMarkup(
      createElement(ProductGalleryPanel, {
        ...baseProps,
        scope: swatch.id,
        scopeLabel: `${swatch.name} images`,
        previewSwatch: swatch,
      })
    );
    assert.ok(mainHtml.includes('Add Images'));
    assert.ok(swatchHtml.includes('Add Images'));
    const countInputs = (html: string) =>
      (html.match(/type="file"/g) ?? []).length;
    assert.equal(countInputs(mainHtml), 1);
    assert.equal(countInputs(swatchHtml), 1);
    assert.match(mainHtml, /id="[^"]+"/);
    assert.match(swatchHtml, /id="[^"]+"/);
  });

  it('shows queued files with clean status and error state', () => {
    const html = renderToStaticMarkup(
      createElement(ProductGalleryPanel, {
        ...baseProps,
        queued: [
          {
            key: 'q-1',
            scope: 'product',
            file: new File(['x'], 'front.png', { type: 'image/png' }),
            previewUrl: 'blob:preview-1',
            angle: 'front',
            state: 'error',
            progress: 0,
            error: 'Network error while uploading images.',
          },
          {
            key: 'q-2',
            scope: 'product',
            file: new File(['y'], 'side.png', { type: 'image/png' }),
            previewUrl: 'blob:preview-2',
            angle: 'side',
            state: 'queued',
            progress: 0,
          },
        ],
      })
    );
    const plain = html.replace(/<!-- -->/g, '');
    assert.ok(plain.includes('blob:preview-1'));
    assert.ok(plain.includes('Network error while uploading images.'));
    assert.ok(plain.includes('Failed'));
    assert.ok(plain.includes('Ready'));
    assert.ok(plain.includes('0/24 · 2 ready'));
  });

  it('renders saved asset cards with cover, reorder and delete controls', () => {
    const html = renderToStaticMarkup(
      createElement(ProductGalleryPanel, {
        ...baseProps,
        assets: [
          { id: 'img-1', url: '/uploads/a.png', sortOrder: 0, angle: 'front' },
          { id: 'img-2', url: '/uploads/b.png', sortOrder: 1 },
        ],
        coverImageId: 'img-1',
      })
    );
    assert.ok(html.includes('Cover'));
    assert.ok(html.includes('#1'));
    assert.ok(html.includes('#2'));
    assert.ok(html.includes('Move image left'));
    assert.ok(html.includes('Move image right'));
    assert.ok(html.includes('Delete image'));
  });
});

describe('Product Editor Redesign: modular sections & variant cards', () => {
  const sampleSwatch = {
    id: 'sw-tortoise',
    name: 'Classic Tortoise',
    hex: '#6F411E',
    secondaryHex: '#B87C44',
    pattern: 'tortoise' as const,
    sku: 'LMN-TOR-01',
    priceDelta: 5,
    stock: 12,
  };

  const baseVariantProps = {
    swatch: sampleSwatch,
    index: 0,
    isOpen: false,
    canRemove: true,
    basePrice: 29.95,
    effectivePrice: 34.95,
    primarySku: 'LMN-001',
    stockMode: 'variant' as const,
    stockValid: true,
    shape: 'round' as const,
    lensType: 'clear' as const,
    hasProduct: true,
    galleryAssets: [
      { id: 'v-img-1', url: '/uploads/tortoise.png', sortOrder: 0, angle: 'front' as const },
    ],
    galleryCover: 'v-img-1',
    queued: [],
    metaDrafts: {},
    mediaBusy: false,
    mediaError: null,
    onToggleOpen: () => {},
    onUpdate: () => {},
    onRemove: () => {},
    onPickFiles: () => {},
    onRemoveQueued: () => {},
    onReorder: () => {},
    onSetCover: () => {},
    onDeleteAsset: () => {},
    onMetaDraftChange: () => {},
    onSaveMeta: () => {},
  };

  it('renders a minimal collapsed VariantCard summary without mounting the gallery', () => {
    const html = renderToStaticMarkup(createElement(VariantCard, baseVariantProps));
    const plain = html.replace(/<!-- -->/g, '');
    assert.ok(plain.includes('Classic Tortoise'));
    assert.ok(plain.includes('SKU LMN-TOR-01'));
    assert.ok(plain.includes('12 in stock'));
    assert.ok(plain.includes('1 photo'));
    assert.equal(plain.includes('$34.95'), false);
    assert.equal(html.includes('type="file"'), false);
  });

  it('renders an independent gallery and conditional stock field inside an expanded VariantCard', () => {
    const variantModeHtml = renderToStaticMarkup(
      createElement(VariantCard, { ...baseVariantProps, isOpen: true, stockMode: 'variant' })
    );
    const pooledModeHtml = renderToStaticMarkup(
      createElement(VariantCard, { ...baseVariantProps, isOpen: true, stockMode: 'pooled' })
    );
    assert.ok(variantModeHtml.includes('Classic Tortoise Images'));
    assert.ok(variantModeHtml.includes('Stock quantity'));
    assert.ok(variantModeHtml.includes('Add Images'));
    assert.equal(pooledModeHtml.includes('Stock quantity'), false);
    assert.ok(pooledModeHtml.includes('Classic Tortoise Images'));
  });

  it('parses, serializes, and renders minimal interactive feature rows', () => {
    const raw = 'Italian acetate frame\nPrescription ready';
    assert.deepEqual(parseFeaturesList(raw), ['Italian acetate frame', 'Prescription ready']);
    assert.equal(serializeFeaturesList(['A', 'B']), 'A\nB');
    const html = renderToStaticMarkup(
      createElement(FeaturesListEditor, { value: raw, onChange: () => {} })
    );
    const plain = html.replace(/<!-- -->/g, '');
    assert.ok(plain.includes('Italian acetate frame'));
    assert.ok(plain.includes('Prescription ready'));
    assert.ok(plain.includes('Add a key feature'));
  });

  it('renders numbered EditorSectionCard headers and error indicators', () => {
    const html = renderToStaticMarkup(
      createElement(EditorSectionCard, {
        id: 'section-info',
        number: '01',
        title: 'Product Information',
        description: 'Core catalog identity.',
        hasError: true,
        errorCount: 2,
        children: createElement('div', null, 'Body'),
      })
    );
    const plain = html.replace(/<!-- -->/g, '');
    assert.ok(plain.includes('01'));
    assert.ok(plain.includes('Product Information'));
    assert.ok(plain.includes('2 issues'));
  });
});

describe('Editor Simplification: draft saves, optional specs & storefront PDP', () => {
  it('accepts a completely blank draft payload when status is inactive', () => {
    const parsed = adminProductCreateSchema.safeParse({
      status: 'inactive',
      name: '',
      slug: '',
      sku: '',
      description: '',
      price: 0,
      stock: 0,
      categoryTags: [],
      swatches: [],
      specifications: {},
    });
    assert.equal(parsed.success, true);
  });

  it('rejects incomplete products when publishing (status: active)', () => {
    const parsed = adminProductCreateSchema.safeParse({
      status: 'active',
      name: 'Minimal Frame',
      slug: 'minimal-frame',
      sku: 'MIN-001',
      description: 'Clean silhouette.',
      price: 45,
      stock: 10,
      shape: 'round',
      categoryTags: ['eyeglasses'],
      swatches: [],
      specifications: {
        sizeLabel: 'Medium',
        material: 'Acetate',
        lensWidthMm: 50,
        bridgeWidthMm: 19,
        templeLengthMm: 145,
      },
    });
    assert.equal(parsed.success, false);
  });

  it('allows publishing with only the 5 essential specifications (advanced specs omitted)', () => {
    const parsed = adminProductCreateSchema.safeParse({
      status: 'active',
      name: 'Minimal Frame',
      slug: 'minimal-frame',
      sku: 'MIN-001',
      description: 'Clean silhouette.',
      price: 45,
      stock: 10,
      shape: 'round',
      lensType: 'clear',
      categoryTags: ['eyeglasses'],
      swatches: [{ id: 'sw-1', name: 'Jet Black', hex: '#111827' }],
      specifications: {
        sizeLabel: 'Medium',
        material: 'Acetate',
        lensWidthMm: 50,
        bridgeWidthMm: 19,
        templeLengthMm: 145,
      },
    });
    assert.equal(parsed.success, true);
  });

  it('assertProductReadyToPublish blocks drafts missing variants or essential specs', () => {
    const draftProduct: EyewearProduct = {
      id: 'draft-1',
      slug: 'draft-1',
      sku: 'DRAFT-1',
      name: 'Untitled Draft',
      brandLine: 'Lumen Studio',
      description: '',
      price: 0,
      rating: 0,
      reviewCount: '0',
      deliveryNote: 'Ships in 48 hours',
      shape: 'round',
      categoryTags: [],
      swatches: [],
      features: [],
      specifications: {} as EyewearProduct['specifications'],
      status: 'inactive',
    };
    assert.throws(() => assertProductReadyToPublish(draftProduct));
  });

  it('hides unset optional advanced specs on ProductSpecsSection and renders them when provided', () => {
    const baseProduct: EyewearProduct = {
      id: 'p-min',
      slug: 'minimal-frame',
      sku: 'MIN-001',
      name: 'Minimal Frame',
      brandLine: 'Lumen Studio',
      description: 'Simple optical frame.',
      price: 45,
      rating: 5,
      reviewCount: '0',
      deliveryNote: 'Ships in 48 hours',
      shape: 'round',
      lensType: 'clear',
      categoryTags: ['eyeglasses'],
      swatches: [{ id: 'sw-1', name: 'Black', hex: '#111827' }],
      features: [],
      specifications: {
        lensWidthMm: 50,
        bridgeWidthMm: 19,
        templeLengthMm: 145,
        sizeLabel: 'Medium',
        material: 'Acetate',
      },
    };

    const minimalHtml = renderToStaticMarkup(
      createElement(ProductSpecsSection, { product: baseProduct })
    );
    assert.ok(minimalHtml.includes('50 mm'));
    assert.ok(minimalHtml.includes('19 mm'));
    assert.ok(minimalHtml.includes('145 mm'));
    assert.equal(minimalHtml.includes('Frame Width'), false);
    assert.equal(minimalHtml.includes('Lens Height'), false);
    assert.equal(minimalHtml.includes('Frame Weight'), false);
    assert.equal(minimalHtml.includes('Rim Style'), false);
    assert.equal(minimalHtml.includes('Nose Pads'), false);
    assert.equal(minimalHtml.includes('Spring Hinges'), false);

    const fullHtml = renderToStaticMarkup(
      createElement(ProductSpecsSection, {
        product: {
          ...baseProduct,
          specifications: {
            ...baseProduct.specifications,
            frameWidthMm: 138,
            lensHeightMm: 44,
            weightGrams: 18,
            rimType: 'Full Rim',
            nosePads: 'Adjustable',
            springHinges: true,
            pdRange: '58-70 mm',
          },
        },
      })
    );
    assert.ok(fullHtml.includes('Frame Width'));
    assert.ok(fullHtml.includes('138 mm'));
    assert.ok(fullHtml.includes('Lens Height'));
    assert.ok(fullHtml.includes('44 mm'));
    assert.ok(fullHtml.includes('Frame Weight'));
    assert.ok(fullHtml.includes('18 g'));
    assert.ok(fullHtml.includes('Rim Style'));
    assert.ok(fullHtml.includes('Full Rim'));
    assert.ok(fullHtml.includes('Nose Pads'));
    assert.ok(fullHtml.includes('Adjustable'));
    assert.ok(fullHtml.includes('Spring Hinges'));
    assert.ok(fullHtml.includes('58-70 mm'));
  });
});
