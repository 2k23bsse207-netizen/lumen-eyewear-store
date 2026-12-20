import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_EYEWEAR_SWATCH,
  EyewearFrameSVG,
  resolveRenderableSwatch,
} from '@/components/ui/EyewearFrameSVG';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';

describe('EyewearFrameSVG: defensive swatch handling', () => {
  it('resolves sensible defaults for undefined, null, empty, and incomplete swatches', () => {
    for (const input of [undefined, null, {}, { hex: '   ' }]) {
      const resolved = resolveRenderableSwatch(input as Partial<FrameSwatch> | null | undefined);
      assert.equal(resolved.primary, DEFAULT_EYEWEAR_SWATCH.hex);
      assert.equal(resolved.secondary, DEFAULT_EYEWEAR_SWATCH.hex);
      assert.equal(resolved.pattern, 'solid');
      assert.equal(resolved.isCrystal, false);
      assert.equal(resolved.isTortoise, false);
      assert.equal(resolved.isTwoTone, false);
    }

    const partialHexOnly = resolveRenderableSwatch({ hex: ' #054A50 ' });
    assert.equal(partialHexOnly.primary, '#054A50');
    assert.equal(partialHexOnly.secondary, '#054A50');
    assert.equal(partialHexOnly.pattern, 'solid');

    const tortoise = resolveRenderableSwatch({
      hex: '#6F411E',
      secondaryHex: '#B87C44',
      pattern: 'tortoise',
    });
    assert.equal(tortoise.primary, '#6F411E');
    assert.equal(tortoise.secondary, '#B87C44');
    assert.equal(tortoise.isTortoise, true);

    const crystal = resolveRenderableSwatch({ hex: '#E5DDD5', pattern: 'crystal' });
    assert.equal(crystal.isCrystal, true);

    const twoTone = resolveRenderableSwatch({
      hex: '#7A2E3F',
      secondaryHex: '#E4BAC3',
      pattern: 'two-tone',
    });
    assert.equal(twoTone.isTwoTone, true);
    assert.equal(twoTone.secondary, '#E4BAC3');
  });

  it('renders valid SVG without throwing for undefined, null, and incomplete swatches', () => {
    for (const swatch of [
      undefined,
      null,
      {},
      { id: 'incomplete', name: 'Incomplete' } as Partial<FrameSwatch>,
    ]) {
      const html = renderToStaticMarkup(
        createElement(EyewearFrameSVG, {
          shape: 'round',
          swatch,
          lensType: 'clear',
          variant: 'front',
        })
      );
      assert.match(html, /^<svg\b/);
      assert.ok(html.includes(DEFAULT_EYEWEAR_SWATCH.hex));
    }
  });

  it('preserves existing color, pattern, and crystal opacity rendering', () => {
    const tortoiseHtml = renderToStaticMarkup(
      createElement(EyewearFrameSVG, {
        shape: 'round',
        swatch: {
          id: 't1',
          name: 'Classic Tortoise',
          hex: '#6F411E',
          secondaryHex: '#B87C44',
          pattern: 'tortoise',
        },
        lensType: 'clear',
        variant: 'front',
      })
    );
    assert.ok(tortoiseHtml.includes('#6F411E'));
    assert.ok(tortoiseHtml.includes('#B87C44'));
    assert.ok(tortoiseHtml.includes('url(#tort-'));

    const crystalHtml = renderToStaticMarkup(
      createElement(EyewearFrameSVG, {
        shape: 'square',
        swatch: {
          id: 'cr1',
          name: 'Crystal',
          hex: '#E5DDD5',
          pattern: 'crystal',
        },
        lensType: 'bluelight',
        variant: 'front',
      })
    );
    assert.ok(crystalHtml.includes('#E5DDD5'));
    assert.ok(crystalHtml.includes('opacity="0.62"'));
  });
});
