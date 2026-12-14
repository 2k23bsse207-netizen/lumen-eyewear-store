import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PRESCRIPTION,
  MAX_PRESCRIPTION_FILE_SIZE_BYTES,
  PD_DUAL_VALUES,
  formatPrescriptionSummary,
  formatStructuredPrescriptionLines,
  normalizePrescriptionForUsage,
  serializePrescriptionKey,
  validatePrescription,
  validatePrescriptionFile,
} from '@/lib/lensConfig';
import { applyAddToCartState, applyPlaceOrderState } from '@/lib/cartStock';
import { calculateCheckoutTotals } from '@/lib/checkout';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type {
  CartItem,
  CompletedOrder,
  EyewearProduct,
  LensCustomizationSummary,
  PrescriptionData,
} from '@/types/eyewear';

const sampleProduct: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0],
  id: 'rx-test-prod-1',
  name: 'Marseille Round Rx Test',
  price: 25.95,
  stock: 10,
  status: 'active',
};

const swatch = sampleProduct.swatches[0];

function buildOrderFromCart(items: CartItem[]): CompletedOrder {
  const pricing = calculateCheckoutTotals(items, null, 'standard');
  return {
    orderNumber: 'ZN-999111',
    placedAt: '2026-01-15T12:00:00.000Z',
    items,
    contact: {
      email: 'rx-customer@example.com',
      firstName: 'Jordan',
      lastName: 'Lee',
      phone: '555-0199',
    },
    address: {
      country: 'United States',
      street: '200 Optical Way',
      apartment: 'Suite 4',
      city: 'Austin',
      state: 'TX',
      zipCode: '78702',
    },
    shippingMethod: {
      id: 'standard',
      label: 'Standard Shipping',
      eta: '5-7 business days',
      price: pricing.shippingCost,
    },
    paymentSummary: {
      method: 'card',
      label: 'Visa ending in 4242 (Demo)',
      cardLast4: '4242',
      cardBrand: 'Visa',
    },
    pricing: {
      subtotal: pricing.subtotal,
      promoCode: pricing.appliedPromoCode,
      discountAmount: pricing.discountAmount,
      shippingCost: pricing.shippingCost,
      total: pricing.total,
    },
  };
}

describe('Dual PD validation', () => {
  it('aligns DEFAULT_PRESCRIPTION dual PD defaults with PD_DUAL_VALUES', () => {
    assert.ok(PD_DUAL_VALUES.includes(DEFAULT_PRESCRIPTION.pdRight));
    assert.ok(PD_DUAL_VALUES.includes(DEFAULT_PRESCRIPTION.pdLeft));
  });

  it('accepts valid dual PD values within 25–40 mm', () => {
    const validDual: PrescriptionData = {
      ...DEFAULT_PRESCRIPTION,
      pdMode: 'dual',
      pdRight: '31.50',
      pdLeft: '32.50',
    };
    const res = validatePrescription(validDual, 'single-vision');
    assert.equal(res.valid, true);
    assert.deepEqual(res.errors, []);

    const boundaries: PrescriptionData = {
      ...DEFAULT_PRESCRIPTION,
      pdMode: 'dual',
      pdRight: '25.00',
      pdLeft: '40.00',
    };
    assert.equal(validatePrescription(boundaries, 'single-vision').valid, true);
  });

  it('rejects missing, non-numeric, or out-of-range pdRight and pdLeft', () => {
    const lowRight = validatePrescription(
      { ...DEFAULT_PRESCRIPTION, pdMode: 'dual', pdRight: '24.50', pdLeft: '31.50' },
      'single-vision'
    );
    assert.equal(lowRight.valid, false);
    assert.ok(lowRight.errors.some((e) => e.includes('Right Eye (OD) Pupillary Distance')));

    const highLeft = validatePrescription(
      { ...DEFAULT_PRESCRIPTION, pdMode: 'dual', pdRight: '31.50', pdLeft: '40.50' },
      'single-vision'
    );
    assert.equal(highLeft.valid, false);
    assert.ok(highLeft.errors.some((e) => e.includes('Left Eye (OS) Pupillary Distance')));

    const emptyBoth = validatePrescription(
      { ...DEFAULT_PRESCRIPTION, pdMode: 'dual', pdRight: '', pdLeft: 'invalid' },
      'single-vision'
    );
    assert.equal(emptyBoth.valid, false);
    assert.equal(emptyBoth.errors.length, 2);
  });
});

describe('ADD validation for progressive and bifocal prescriptions', () => {
  it('requires valid ADD (+0.75 to +3.50) on both OD and OS for progressives and bifocals', () => {
    const usagesRequiringAdd = [
      'progressive-premium',
      'progressive-standard',
      'progressive-mid',
      'progressive-near',
      'bifocal',
    ] as const;

    for (const usageId of usagesRequiringAdd) {
      const bothNone = validatePrescription(DEFAULT_PRESCRIPTION, usageId);
      assert.equal(bothNone.valid, false, `${usageId} should reject both None`);
      assert.equal(bothNone.errors.length, 2);

      const onlyOd = validatePrescription(
        {
          ...DEFAULT_PRESCRIPTION,
          od: { ...DEFAULT_PRESCRIPTION.od, add: '+1.50' },
          os: { ...DEFAULT_PRESCRIPTION.os, add: 'None' },
        },
        usageId
      );
      assert.equal(onlyOd.valid, false, `${usageId} should reject missing OS ADD`);
      assert.ok(onlyOd.errors.some((e) => e.includes('Left Eye (OS) ADD')));

      const onlyOs = validatePrescription(
        {
          ...DEFAULT_PRESCRIPTION,
          od: { ...DEFAULT_PRESCRIPTION.od, add: 'None' },
          os: { ...DEFAULT_PRESCRIPTION.os, add: '+2.00' },
        },
        usageId
      );
      assert.equal(onlyOs.valid, false, `${usageId} should reject missing OD ADD`);
      assert.ok(onlyOs.errors.some((e) => e.includes('Right Eye (OD) ADD')));

      const validBoth = validatePrescription(
        {
          ...DEFAULT_PRESCRIPTION,
          od: { ...DEFAULT_PRESCRIPTION.od, add: '+1.50' },
          os: { ...DEFAULT_PRESCRIPTION.os, add: '+1.75' },
        },
        usageId
      );
      assert.equal(validBoth.valid, true, `${usageId} should pass with valid OD & OS ADD`);
    }
  });

  it('rejects out-of-range or invalid-increment ADD values', () => {
    const tooLow = validatePrescription(
      {
        ...DEFAULT_PRESCRIPTION,
        od: { ...DEFAULT_PRESCRIPTION.od, add: '+0.50' },
        os: { ...DEFAULT_PRESCRIPTION.os, add: '+1.50' },
      },
      'progressive-premium'
    );
    assert.equal(tooLow.valid, false);

    const tooHigh = validatePrescription(
      {
        ...DEFAULT_PRESCRIPTION,
        od: { ...DEFAULT_PRESCRIPTION.od, add: '+1.50' },
        os: { ...DEFAULT_PRESCRIPTION.os, add: '+3.75' },
      },
      'bifocal'
    );
    assert.equal(tooHigh.valid, false);

    const badStep = validatePrescription(
      {
        ...DEFAULT_PRESCRIPTION,
        od: { ...DEFAULT_PRESCRIPTION.od, add: '+1.10' },
        os: { ...DEFAULT_PRESCRIPTION.os, add: '+1.50' },
      },
      'progressive-standard'
    );
    assert.equal(badStep.valid, false);
  });

  it('does not require ADD for single-vision or readers', () => {
    assert.equal(validatePrescription(DEFAULT_PRESCRIPTION, 'single-vision').valid, true);
    assert.equal(validatePrescription(DEFAULT_PRESCRIPTION, 'readers').valid, true);
  });
});

describe('Prescription file validation & non-storage behavior', () => {
  it('accepts valid JPG, PNG, HEIC, and PDF files up to 10 MB', () => {
    const pdfOk = validatePrescriptionFile({
      name: 'doctor-rx.pdf',
      size: 350 * 1024,
      type: 'application/pdf',
    });
    assert.equal(pdfOk.valid, true);
    assert.equal(pdfOk.formattedSize, '350 KB');

    const exactMax = validatePrescriptionFile({
      name: 'scan.PNG',
      size: MAX_PRESCRIPTION_FILE_SIZE_BYTES,
      type: 'image/png',
    });
    assert.equal(exactMax.valid, true);
    assert.equal(exactMax.formattedSize, '10.00 MB');

    // HEIC often has an empty MIME string on some OS/browsers
    const heicEmptyMime = validatePrescriptionFile({
      name: 'iphone-rx.heic',
      size: 2 * 1024 * 1024,
      type: '',
    });
    assert.equal(heicEmptyMime.valid, true);
  });

  it('rejects oversized (> 10 MB), empty (0 byte), and unsupported file types', () => {
    const tooBig = validatePrescriptionFile({
      name: 'huge-scan.jpg',
      size: MAX_PRESCRIPTION_FILE_SIZE_BYTES + 1,
      type: 'image/jpeg',
    });
    assert.equal(tooBig.valid, false);
    assert.match(tooBig.error || '', /10 MB/);

    const emptyFile = validatePrescriptionFile({
      name: 'empty.pdf',
      size: 0,
      type: 'application/pdf',
    });
    assert.equal(emptyFile.valid, false);

    const badExt = validatePrescriptionFile({
      name: 'notes.txt',
      size: 1024,
      type: 'text/plain',
    });
    assert.equal(badExt.valid, false);

    const svgBlocked = validatePrescriptionFile({
      name: 'vector.svg',
      size: 2048,
      type: 'image/svg+xml',
    });
    assert.equal(svgBlocked.valid, false);

    const spoofedExtension = validatePrescriptionFile({
      name: 'spoofed.pdf',
      size: 2048,
      type: 'text/plain',
    });
    assert.equal(spoofedExtension.valid, false);
  });

  it('validates upload metadata inside validatePrescription and marks uploadedFileStored as false', () => {
    const missingBytes: PrescriptionData = {
      ...DEFAULT_PRESCRIPTION,
      method: 'upload',
      uploadedFileName: 'rx.pdf',
      uploadedFileSize: '120 KB',
    };
    assert.equal(validatePrescription(missingBytes, 'single-vision').valid, false);

    const validUpload: PrescriptionData = {
      ...DEFAULT_PRESCRIPTION,
      method: 'upload',
      uploadedFileName: 'rx-card.jpg',
      uploadedFileSize: '420 KB',
      uploadedFileBytes: 420 * 1024,
      uploadedFileType: 'image/jpeg',
      clinicName: 'Pacific Vision',
    };
    assert.equal(validatePrescription(validUpload, 'single-vision').valid, true);

    const normalized = normalizePrescriptionForUsage(validUpload, 'single-vision');
    assert.equal(normalized.uploadedFileStored, false);
    assert.equal(normalized.uploadedFileBytes, 420 * 1024);
    assert.equal(normalized.uploadedFileType, 'image/jpeg');
    assert.equal(normalized.clinicName, 'Pacific Vision');

    const summary = formatPrescriptionSummary(normalized, 'single-vision');
    assert.match(summary, /not uploaded\/stored/);
    assert.match(summary, /rx-card\.jpg/);
  });
});

describe('Structured PrescriptionData preservation through customization, cart, and order', () => {
  it('preserves full structured PrescriptionData and differentiates distinct Rx configs in cart and orders', () => {
    const rxOne: PrescriptionData = {
      method: 'manual',
      od: { sph: '-2.00', cyl: '-0.75', axis: '85', add: '+1.50' },
      os: { sph: '-2.25', cyl: '-0.50', axis: '100', add: '+1.50' },
      pdMode: 'dual',
      pdSingle: '63',
      pdRight: '31.50',
      pdLeft: '32.00',
    };

    const rxTwoDifferentCylAxis: PrescriptionData = {
      ...rxOne,
      od: { sph: '-2.00', cyl: '-1.25', axis: '175', add: '+1.75' },
    };

    assert.equal(validatePrescription(rxOne, 'progressive-premium').valid, true);
    assert.equal(validatePrescription(rxTwoDifferentCylAxis, 'progressive-premium').valid, true);

    const key1 = serializePrescriptionKey(rxOne, 'progressive-premium');
    const key2 = serializePrescriptionKey(rxTwoDifferentCylAxis, 'progressive-premium');
    assert.notEqual(key1, key2);

    const customization1: LensCustomizationSummary = {
      configKey: `progressive-premium|${key1}|clear`,
      usageId: 'progressive-premium',
      usageLabel: 'Premium Progressive',
      prescriptionSummary: formatPrescriptionSummary(rxOne, 'progressive-premium'),
      prescriptionData: normalizePrescriptionForUsage(rxOne, 'progressive-premium'),
      lensTypeLabel: 'Clear',
      lensIndexLabel: '1.61 High-Index Thin',
      coatingLabel: 'Water-Repellent Anti-Reflective',
      enhancementsSummary: [],
      breakdown: [{ label: 'Frame', price: 25.95 }],
    };

    const customization2: LensCustomizationSummary = {
      ...customization1,
      configKey: `progressive-premium|${key2}|clear`,
      prescriptionSummary: formatPrescriptionSummary(
        rxTwoDifferentCylAxis,
        'progressive-premium'
      ),
      prescriptionData: normalizePrescriptionForUsage(
        rxTwoDifferentCylAxis,
        'progressive-premium'
      ),
    };

    const cartStep1 = applyAddToCartState([], {
      product: sampleProduct,
      swatch,
      lensOption: 'Premium Progressive · Clear',
      quantity: 1,
      unitPrice: 149.85,
      customization: customization1,
      catalogProducts: [sampleProduct],
    });
    assert.equal(cartStep1.added, true);

    const cartStep2 = applyAddToCartState(cartStep1.items, {
      product: sampleProduct,
      swatch,
      lensOption: 'Premium Progressive · Clear',
      quantity: 1,
      unitPrice: 149.85,
      customization: customization2,
      catalogProducts: [sampleProduct],
    });
    assert.equal(cartStep2.added, true);
    assert.equal(cartStep2.items.length, 2);

    const orderResult = applyPlaceOrderState({
      order: buildOrderFromCart(cartStep2.items),
      catalogProducts: [sampleProduct],
      orderHistory: [],
    });
    assert.equal(orderResult.ok, true);
    assert.ok(orderResult.order);
    assert.equal(orderResult.order.items.length, 2);

    const orderedRx1 = orderResult.order.items[0].customization?.prescriptionData;
    const orderedRx2 = orderResult.order.items[1].customization?.prescriptionData;
    assert.deepEqual(orderedRx1, customization1.prescriptionData);
    assert.deepEqual(orderedRx2, customization2.prescriptionData);
    assert.equal(orderedRx1?.od.axis, '85');
    assert.equal(orderedRx1?.pdMode, 'dual');
    assert.equal(orderedRx1?.pdRight, '31.50');
    assert.equal(orderedRx1?.pdLeft, '32.00');
    assert.equal(orderedRx2?.od.cyl, '-1.25');
    assert.equal(orderedRx2?.od.add, '+1.75');

    const structuredLines = formatStructuredPrescriptionLines(
      orderedRx1,
      customization1.prescriptionSummary
    );
    assert.equal(structuredLines.length, 3);
    assert.match(structuredLines[0], /SPH -2\.00 · CYL -0\.75 · AXIS 85° · ADD \+1\.50/);
    assert.match(structuredLines[2], /OD 31\.50 mm \/ OS 32\.00 mm/);
  });
});
