import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AuditLogModel, AUDIT_ACTION_ENUM, AUDIT_TARGET_TYPE_ENUM } from '@/models/AuditLog';
import { CampaignModel, PromotionModel } from '@/models';
import {
  generateAutomaticPromoCode,
  getPromotionScheduleStatus,
  matchesPromotionTarget,
  createPromotionSchema,
} from '@/types/promotion';
import {
  createCampaignSchema,
  formatFocalPoint,
  isSafeCampaignUrl,
  resolveCampaignImageForDevice,
} from '@/types/campaign';

describe('Stage 1 — Promotion & Campaign models and schemas', () => {
  it('validates legacy FF20-shaped Promotion documents with safe defaults', async () => {
    const legacy = new PromotionModel({
      code: 'FF20',
      discountType: 'percentage',
      discountValue: 20,
      minSubtotal: 0,
      firstOrderOnly: false,
      startsAt: new Date('2026-12-01T00:00:00.000Z'),
      endsAt: new Date('2026-12-31T23:59:59.999Z'),
      isActive: true,
      maxRedemptions: null,
      usageCount: 0,
    });
    await legacy.validate();
    assert.equal(legacy.promotionType, 'coupon');
    assert.equal(legacy.visibility, 'public');
    assert.equal(legacy.scope, 'store');
    assert.equal(legacy.stackable, false);
    assert.equal(legacy.priority, 0);
    assert.equal(legacy.showInAnnouncementBar, false);
  });

  it('forces stackable=false and enforces scope target invariants', async () => {
    const storePromo = new PromotionModel({
      code: 'STORE10',
      discountType: 'fixed',
      discountValue: 10,
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: new Date('2026-12-31T00:00:00Z'),
      scope: 'store',
      stackable: true,
      targetProductIds: ['prod-1'],
    });
    await storePromo.validate();
    assert.equal(storePromo.stackable, false);
    assert.deepEqual(storePromo.targetProductIds, []);

    const invalidProducts = new PromotionModel({
      code: 'NOPRODS',
      discountType: 'percentage',
      discountValue: 15,
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: new Date('2026-12-31T00:00:00Z'),
      scope: 'products',
      targetProductIds: [],
    });
    await assert.rejects(() => invalidProducts.validate(), /target product/i);

    const invalidVariants = new PromotionModel({
      code: 'NOVARS',
      discountType: 'percentage',
      discountValue: 15,
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: new Date('2026-12-31T00:00:00Z'),
      scope: 'variants',
      targetVariants: [],
    });
    await assert.rejects(() => invalidVariants.validate(), /target variant/i);
  });

  it('supports target matching across product aliases and variants', () => {
    const promoProducts = {
      scope: 'products' as const,
      targetProductIds: ['marseille-round'],
      targetVariants: [],
    };
    assert.equal(
      matchesPromotionTarget(promoProducts, {
        productId: '650000000000000000000001',
        productAliases: ['marseille-round'],
        swatchId: 'tortoise',
      }),
      'product'
    );
    assert.equal(
      matchesPromotionTarget(promoProducts, {
        productId: 'other',
        swatchId: 'black',
      }),
      null
    );

    const promoVariants = {
      scope: 'variants' as const,
      targetProductIds: [],
      targetVariants: [{ productId: 'marseille-round', swatchId: 'tortoise' }],
    };
    assert.equal(
      matchesPromotionTarget(promoVariants, {
        productId: 'marseille-round',
        swatchId: 'tortoise',
      }),
      'variant'
    );
    assert.equal(
      matchesPromotionTarget(promoVariants, {
        productId: 'marseille-round',
        swatchId: 'obsidian',
      }),
      null
    );
  });

  it('computes schedule status and validates automatic promotion codes', () => {
    const now = new Date('2026-12-15T12:00:00Z');
    assert.equal(
      getPromotionScheduleStatus(
        {
          isActive: true,
          startsAt: '2026-12-01T00:00:00Z',
          endsAt: '2026-12-31T00:00:00Z',
        },
        now
      ),
      'active'
    );
    assert.equal(
      getPromotionScheduleStatus(
        {
          isActive: true,
          startsAt: '2026-12-20T00:00:00Z',
          endsAt: '2026-12-31T00:00:00Z',
        },
        now
      ),
      'scheduled'
    );
    assert.equal(
      getPromotionScheduleStatus(
        {
          isActive: true,
          startsAt: '2026-12-01T00:00:00Z',
          endsAt: '2026-12-31T00:00:00Z',
          maxRedemptions: 10,
          usageCount: 10,
        },
        now
      ),
      'exhausted'
    );
    const autoCode = generateAutomaticPromoCode('Holiday Frames!');
    assert.match(autoCode, /^AUTO_[A-Z0-9_]{2,27}$/);

    const parsedAuto = createPromotionSchema.safeParse({
      promotionType: 'automatic',
      visibility: 'public',
      title: 'Auto 10% Off',
      discountType: 'percentage',
      discountValue: 10,
      startsAt: '2026-12-01T00:00:00Z',
      endsAt: '2026-12-31T00:00:00Z',
      scope: 'store',
    });
    assert.equal(parsedAuto.success, true);

    const parsedCouponMissingCode = createPromotionSchema.safeParse({
      promotionType: 'coupon',
      discountType: 'percentage',
      discountValue: 10,
      startsAt: '2026-12-01T00:00:00Z',
      endsAt: '2026-12-31T00:00:00Z',
      scope: 'store',
    });
    assert.equal(parsedCouponMissingCode.success, false);
  });

  it('validates CampaignModel, device fallback, focal points, and URL safety', async () => {
    const campaign = new CampaignModel({
      slug: 'night-driving-clarity',
      placement: 'defense_row',
      title: 'Night Driving Clarity',
      linkType: 'collection',
      collectionSlug: 'driving-glasses',
      media: {
        desktop: { url: '/images/promo_night_driving.webp', alt: 'Night driving', focalX: 120, focalY: -10 },
      },
      displayOrder: 0,
      isActive: true,
    });
    await campaign.validate();
    assert.equal(campaign.media.desktop.focalX, 100);
    assert.equal(campaign.media.desktop.focalY, 0);
    assert.equal(formatFocalPoint(campaign.media.desktop), '100% 0%');
    assert.equal(
      resolveCampaignImageForDevice(campaign.media, 'mobile').url,
      '/images/promo_night_driving.webp'
    );
    assert.equal(isSafeCampaignUrl('/collections/all-frames'), true);
    assert.equal(isSafeCampaignUrl('javascript:alert(1)'), false);
    assert.equal(isSafeCampaignUrl('//evil.example.com'), false);

    const bad = createCampaignSchema.safeParse({
      slug: 'bad-url',
      placement: 'hero',
      title: 'Bad',
      linkType: 'custom_url',
      ctaHref: 'javascript:alert(1)',
      media: { desktop: { url: '/images/ok.webp', alt: 'ok', focalX: 50, focalY: 50 } },
    });
    assert.equal(bad.success, false);
  });

  it('registers promotion and campaign audit actions and targets', () => {
    assert.ok(AUDIT_TARGET_TYPE_ENUM.includes('promotion'));
    assert.ok(AUDIT_TARGET_TYPE_ENUM.includes('campaign'));
    assert.ok(AUDIT_ACTION_ENUM.includes('promotion.create'));
    assert.ok(AUDIT_ACTION_ENUM.includes('campaign.media.upload'));
    assert.ok(AuditLogModel);
  });
});
