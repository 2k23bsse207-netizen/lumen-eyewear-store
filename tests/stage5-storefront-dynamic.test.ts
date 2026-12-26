import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  clampFocal,
  createCampaignSchema,
  formatFocalPoint,
  resolveCampaignImageForDevice,
} from '@/types/campaign';
import { CampaignModel } from '@/models/Campaign';
import { buildDefaultCampaignPayloads } from '@/lib/db/seedCampaigns';
import { buildAnnouncementText } from '@/components/layout/TopAnnouncementBar';
import type { StorefrontPromotionDto } from '@/types/promotion';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return readFileSync(join(ROOT, relPath), 'utf8');
}

function makeStorefrontPromo(
  overrides: Partial<StorefrontPromotionDto> = {}
): StorefrontPromotionDto {
  return {
    id: 'promo-1',
    code: 'SPRING15',
    promotionType: 'coupon',
    discountType: 'percentage',
    discountValue: 15,
    minSubtotal: 0,
    firstOrderOnly: false,
    startsAt: '2026-01-01T00:00:00.000Z',
    endsAt: '2027-01-01T00:00:00.000Z',
    scope: 'store',
    targetProductIds: [],
    targetVariants: [],
    priority: 10,
    title: 'Spring Event',
    description: 'Save on optical and sun frames.',
    badgeText: 'Limited Time',
    announcementText: '',
    ctaLabel: 'Shop Spring',
    showInAnnouncementBar: true,
    ...overrides,
  };
}

describe('Stage 5 — Default campaign seed builder', () => {
  it('produces unique valid payloads across all four placements', () => {
    const payloads = buildDefaultCampaignPayloads();
    assert.ok(payloads.length >= 8);

    const placements = new Set(payloads.map((p) => p.placement));
    assert.equal(placements.has('hero'), true);
    assert.equal(placements.has('promo_row'), true);
    assert.equal(placements.has('defense_row'), true);
    assert.equal(placements.has('dual_feature'), true);

    const slugs = payloads.map((p) => p.slug);
    assert.equal(new Set(slugs).size, slugs.length);

    for (const item of payloads) {
      const parsed = createCampaignSchema.safeParse({
        ...item,
        startsAt: item.startsAt ? item.startsAt.toISOString() : null,
        endsAt: item.endsAt ? item.endsAt.toISOString() : null,
      });
      if (!parsed.success) {
        throw new Error(
          `Seed campaign "${item.slug}" failed Zod validation: ${JSON.stringify(parsed.error.issues)}`
        );
      }
      const doc = new CampaignModel(item);
      const mongooseErr = doc.validateSync();
      assert.equal(mongooseErr, undefined);
    }
  });
});

describe('Stage 5 — Responsive campaign media & focal points', () => {
  it('falls back to desktop asset when tablet or mobile overrides are absent', () => {
    const media = {
      desktop: { url: '/images/hero-desktop.webp', alt: 'Hero', focalX: 72, focalY: 28 },
      tablet: null,
      mobile: null,
    };

    assert.equal(resolveCampaignImageForDevice(media, 'desktop').url, '/images/hero-desktop.webp');
    assert.equal(resolveCampaignImageForDevice(media, 'tablet').url, '/images/hero-desktop.webp');
    assert.equal(resolveCampaignImageForDevice(media, 'mobile').url, '/images/hero-desktop.webp');

    assert.equal(formatFocalPoint(resolveCampaignImageForDevice(media, 'tablet')), '72% 28%');
  });

  it('uses device-specific override when provided and clamps focal points to 0..100', () => {
    const media = {
      desktop: { url: '/images/d.webp', alt: 'D', focalX: 50, focalY: 50 },
      tablet: { url: '/images/t.webp', alt: 'T', focalX: 140, focalY: -20 },
      mobile: { url: '/images/m.webp', alt: 'M', focalX: 35, focalY: 22 },
    };

    assert.equal(resolveCampaignImageForDevice(media, 'tablet').url, '/images/t.webp');
    assert.equal(formatFocalPoint(resolveCampaignImageForDevice(media, 'tablet')), '100% 0%');
    assert.equal(resolveCampaignImageForDevice(media, 'mobile').url, '/images/m.webp');
    assert.equal(formatFocalPoint(resolveCampaignImageForDevice(media, 'mobile')), '35% 22%');
    assert.equal(clampFocal(Number.NaN), 50);
  });
});

describe('Stage 5 — Dynamic announcement bar messaging', () => {
  it('falls back cleanly to shipping copy when no active promotion exists', () => {
    const text = buildAnnouncementText(null);
    assert.equal(text, 'Free standard shipping on orders $65+.');
    assert.equal(text.toUpperCase().includes('FF20'), false);
  });

  it('includes coupon code only for public coupon promotions', () => {
    const text = buildAnnouncementText(makeStorefrontPromo());
    assert.ok(text.includes('SPRING15'));
    assert.ok(text.includes('15% off'));
  });

  it('never leaks internal codes for automatic promotions', () => {
    const text = buildAnnouncementText(
      makeStorefrontPromo({
        promotionType: 'automatic',
        code: null,
        discountType: 'fixed',
        discountValue: 20,
      })
    );
    assert.ok(text.includes('$20.00 off'));
    assert.ok(text.includes('automatically'));
    assert.equal(text.includes('AUTO_'), false);
  });

  it('prefers custom announcementText when set by an admin', () => {
    const text = buildAnnouncementText(
      makeStorefrontPromo({ announcementText: 'Mid-season event: 15% off select frames.' })
    );
    assert.equal(text, 'Mid-season event: 15% off select frames.');
  });
});

describe('Stage 5 — Storefront hardcoded-promo removal & responsive grids', () => {
  const cleanedFiles = [
    'src/components/home/HeroBanner.tsx',
    'src/components/layout/TopAnnouncementBar.tsx',
    'src/components/layout/StorefrontShell.tsx',
    'src/components/home/NewsletterSection.tsx',
    'src/components/ui/CartDrawer.tsx',
    'src/components/checkout/CheckoutOrderSummary.tsx',
    'src/components/pdp/ProductPurchasePanel.tsx',
  ];

  for (const relPath of cleanedFiles) {
    it(`contains no hardcoded FF20 promo copy in ${relPath}`, () => {
      const content = readRepoFile(relPath);
      assert.equal(content.includes('FF20'), false);
    });
  }

  it('uses balanced responsive grids without forced portrait min-h-[250px] on promo/defense rows', () => {
    for (const relPath of [
      'src/components/home/PromoCarouselSection.tsx',
      'src/components/home/DefenseSection.tsx',
    ]) {
      const content = readRepoFile(relPath);
      assert.ok(content.includes('sm:grid-cols-2 lg:grid-cols-3'));
      assert.equal(content.includes('min-h-[250px]'), false);
    }
  });

  it('does not auto-invoke seedDefaultCampaignsIfMissing from app routes or components', () => {
    for (const relPath of [
      'src/app/(storefront)/page.tsx',
      'src/app/(storefront)/layout.tsx',
      'src/components/home/HomePageClient.tsx',
    ]) {
      const content = readRepoFile(relPath);
      assert.equal(content.includes('seedDefaultCampaignsIfMissing'), false);
    }
  });
});
