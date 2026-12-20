import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProductGalleryPanel } from '@/components/admin/product-editor/ProductGalleryPanel';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { ProductImageAsset } from '@/types/eyewear';

const baseProps = {
  hasProduct: true,
  scope: 'product' as const,
  scopeLabel: 'the main product gallery',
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

describe('Stage C: ProductGalleryPanel rendering & save-first gate', () => {
  it('allows queueing files before the first save with save-time guidance', () => {
    const html = renderToStaticMarkup(
      createElement(ProductGalleryPanel, {
        ...baseProps,
        hasProduct: false,
      })
    );
    assert.ok(html.includes('Save the product first; files you pick now upload right after saving.'));
    assert.ok(html.includes('Files upload when you save.'));
    assert.ok(html.includes('admin-media-upload') || html.includes('type="file"'));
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
        scopeLabel: `the ${swatch.name} gallery`,
        previewSwatch: swatch,
      })
    );
    assert.ok(mainHtml.includes('the main product gallery'));
    assert.ok(swatchHtml.includes(`the ${swatch.name} gallery`));
    assert.ok(mainHtml.includes('Add Images'));
    assert.ok(swatchHtml.includes('Add Images'));
    // Each panel owns exactly one (uniquely identified) file input.
    const countInputs = (html: string) =>
      (html.match(/type="file"/g) ?? []).length;
    assert.equal(countInputs(mainHtml), 1);
    assert.equal(countInputs(swatchHtml), 1);
    assert.match(mainHtml, /id="[^"]+"/);
    assert.match(swatchHtml, /id="[^"]+"/);
  });

  it('shows queued files with their upload state', () => {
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
        ],
      })
    );
    // React SSR splits adjacent text nodes with <!-- --> markers.
    const plain = html.replace(/<!-- -->/g, '');
    assert.ok(plain.includes('blob:preview-1'));
    assert.ok(plain.includes('Network error while uploading images.'));
    assert.ok(plain.includes('0 of 24 used, 1 waiting to upload'));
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
