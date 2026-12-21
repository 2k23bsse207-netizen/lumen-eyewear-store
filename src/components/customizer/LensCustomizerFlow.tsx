'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  DEFAULT_PRESCRIPTION,
  ENGRAVING_COLORS,
  EXTRA_ADD_ONS,
  formatPrescriptionSummary,
  getCompatibleCoatings,
  getCompatibleIndexes,
  getRecommendedHighIndex,
  hasStrongRxWarning,
  LENS_COATING_OPTIONS,
  LENS_INDEX_OPTIONS,
  LENS_TYPE_OPTIONS,
  normalizePrescriptionForUsage,
  serializePrescriptionKey,
  USAGE_OPTIONS,
  validatePrescription,
} from '@/lib/lensConfig';
import {
  CoatingId,
  EngravingConfig,
  EyewearProduct,
  FrameSwatch,
  LensCustomizationSummary,
  LensIndexId,
  LensTypeId,
  LensUsageId,
  PrescriptionData,
} from '@/types/eyewear';
import { CustomizerSidebarSummary } from '@/components/customizer/CustomizerSidebarSummary';
import { StepUsageSelector } from '@/components/customizer/StepUsageSelector';
import { StepPrescriptionForm } from '@/components/customizer/StepPrescriptionForm';
import { StepLensEnhancements } from '@/components/customizer/StepLensEnhancements';
import { StepAddOnsAndReview } from '@/components/customizer/StepAddOnsAndReview';
import {
  isValidPurchaseQuantity,
  resolveSwatchStock,
} from '@/lib/cartStock';
import { resolveSwatchFramePrice } from '@/lib/productVariants';
import { roundCurrency } from '@/lib/quickViewPricing';

export type CustomizerStepIndex = 0 | 1 | 2 | 3;

const STEPS: { index: CustomizerStepIndex; label: string }[] = [
  { index: 0, label: 'Usage' },
  { index: 1, label: 'Prescription' },
  { index: 2, label: 'Lens' },
  { index: 3, label: 'Add-Ons' },
];

interface LensCustomizerFlowProps {
  product: EyewearProduct;
  selectedSwatch: FrameSwatch;
  onSelectSwatch: (swatch: FrameSwatch) => void;
  initialQuantity?: number;
  initialUsageId?: LensUsageId;
  remainingStock?: number;
  onBackToFrame: () => void;
  onCompleteCustomization: (
    customization: LensCustomizationSummary,
    unitPrice: number,
    quantity: number
  ) => void;
}

export function LensCustomizerFlow({
  product,
  selectedSwatch,
  onSelectSwatch,
  initialQuantity = 1,
  initialUsageId = 'single-vision',
  remainingStock,
  onBackToFrame,
  onCompleteCustomization,
}: LensCustomizerFlowProps) {
  const [currentStep, setCurrentStep] = useState<CustomizerStepIndex>(0);
  const [maxUnlockedStep, setMaxUnlockedStep] = useState<CustomizerStepIndex>(0);
  const [quantity, setQuantity] = useState(initialQuantity);

  // Stock of the chosen frame colour (falls back to the pooled total).
  const availableStock = resolveSwatchStock(product, selectedSwatch);
  const effectiveStock =
    typeof remainingStock === 'number'
      ? Math.max(0, Math.min(availableStock, Math.floor(remainingStock)))
      : availableStock;
  const maxSelectableQty = Math.min(10, effectiveStock);
  const isOutOfStock = availableStock <= 0;
  const canAddToBag = isValidPurchaseQuantity(quantity, effectiveStock);

  const [usageId, setUsageId] = useState<LensUsageId>(initialUsageId);
  const [prescription, setPrescription] = useState<PrescriptionData>(DEFAULT_PRESCRIPTION);

  const defaultLensType: LensTypeId =
    product.lensType === 'sun-green' || product.lensType === 'sport-iridium'
      ? 'sunglasses'
      : product.lensType === 'bluelight'
      ? 'bluelight'
      : 'clear';

  const [lensTypeId, setLensTypeId] = useState<LensTypeId>(defaultLensType);
  const [tintColor, setTintColor] = useState<string>('Classic G-15 Green');
  const [isPolarized, setIsPolarized] = useState<boolean>(
    defaultLensType === 'sunglasses'
  );
  const [indexId, setIndexId] = useState<LensIndexId>(
    defaultLensType === 'sunglasses' ? '1.61-high' : '1.57-standard'
  );
  const [coatingId, setCoatingId] = useState<CoatingId>('standard-uv');

  const [engraving, setEngraving] = useState<EngravingConfig>({
    insideEnabled: false,
    insideText: '',
    outsideEnabled: false,
    outsideText: '',
    outsideColor: ENGRAVING_COLORS[4].hex,
    outsideFont: 'Arial',
  });
  const [extraAddOns, setExtraAddOns] = useState<Array<'clip-on-sun' | 'premium-care-kit'>>([]);

  useEffect(() => {
    const validIndexes = getCompatibleIndexes(lensTypeId, usageId);
    if (!validIndexes.some((i) => i.id === indexId)) {
      setIndexId(validIndexes[0].id);
    }

    const validCoatings = getCompatibleCoatings(lensTypeId);
    if (!validCoatings.some((c) => c.id === coatingId)) {
      setCoatingId(validCoatings[0].id);
    }

    const typeObj = LENS_TYPE_OPTIONS.find((t) => t.id === lensTypeId);
    if (typeObj?.tintChoices && !typeObj.tintChoices.some((s) => s.label === tintColor)) {
      setTintColor(typeObj.tintChoices[0].label);
    }
    if (!typeObj?.allowsPolarized && isPolarized) {
      setIsPolarized(false);
    }
    if (lensTypeId === 'sunglasses' && extraAddOns.includes('clip-on-sun')) {
      setExtraAddOns((prev) => prev.filter((id) => id !== 'clip-on-sun'));
    }
  }, [lensTypeId, usageId, indexId, coatingId, tintColor, isPolarized, extraAddOns]);

  const handlePrescriptionContinue = () => {
    const recommended = getRecommendedHighIndex(prescription);
    const validIndexes = getCompatibleIndexes(lensTypeId, usageId);
    if (
      recommended !== '1.57-standard' &&
      indexId === '1.57-standard' &&
      validIndexes.some((i) => i.id === recommended)
    ) {
      setIndexId(recommended);
    }
    goToStep(2);
  };

  const goToStep = (next: CustomizerStepIndex) => {
    setCurrentStep(next);
    setMaxUnlockedStep((prev) => (next > prev ? next : prev));
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const usageObj = USAGE_OPTIONS.find((u) => u.id === usageId)!;
  const lensTypeObj = LENS_TYPE_OPTIONS.find((t) => t.id === lensTypeId)!;
  const indexObj = LENS_INDEX_OPTIONS.find((i) => i.id === indexId)!;
  const coatingObj = LENS_COATING_OPTIONS.find((c) => c.id === coatingId)!;

  const polarizedCost =
    lensTypeObj.allowsPolarized && isPolarized
      ? lensTypeObj.polarizedUpcharge || 8
      : 0;
  const insideEngravingCost = engraving.insideEnabled ? 1.95 : 0;
  const outsideEngravingCost = engraving.outsideEnabled ? 3.95 : 0;
  const extraAddOnsCost = extraAddOns.reduce((sum, id) => {
    const found = EXTRA_ADD_ONS.find((a) => a.id === id);
    return sum + (found ? found.priceAdd : 0);
  }, 0);

  const framePrice = resolveSwatchFramePrice(product.price, selectedSwatch);

  const breakdown = useMemo(() => {
    const lines: { label: string; price: number }[] = [
      { label: `${product.name} Frame (${selectedSwatch.name})`, price: framePrice },
      { label: `Usage: ${usageObj.shortTitle}`, price: usageObj.priceAdd },
      {
        label: `Lens: ${lensTypeObj.title}${
          lensTypeObj.tintChoices ? ` (${tintColor})` : ''
        }${isPolarized ? ' · Polarized' : ''}`,
        price: lensTypeObj.priceAdd + polarizedCost,
      },
      { label: `Index: ${indexObj.title}`, price: indexObj.priceAdd },
      { label: `Coating: ${coatingObj.title}`, price: coatingObj.priceAdd },
    ];

    if (engraving.insideEnabled) {
      lines.push({
        label: `Inside Engraving${engraving.insideText ? `: "${engraving.insideText}"` : ''}`,
        price: 1.95,
      });
    }
    if (engraving.outsideEnabled) {
      lines.push({
        label: `Outside Engraving${engraving.outsideText ? `: "${engraving.outsideText}"` : ''}`,
        price: 3.95,
      });
    }
    extraAddOns.forEach((id) => {
      const addon = EXTRA_ADD_ONS.find((a) => a.id === id);
      if (addon) {
        lines.push({ label: addon.title, price: addon.priceAdd });
      }
    });

    return lines;
  }, [
    product.name,
    framePrice,
    selectedSwatch.name,
    usageObj,
    lensTypeObj,
    tintColor,
    isPolarized,
    polarizedCost,
    indexObj,
    coatingObj,
    engraving,
    extraAddOns,
  ]);

  const unitPrice = useMemo(() => {
    return roundCurrency(
      framePrice +
        usageObj.priceAdd +
        lensTypeObj.priceAdd +
        polarizedCost +
        indexObj.priceAdd +
        coatingObj.priceAdd +
        insideEngravingCost +
        outsideEngravingCost +
        extraAddOnsCost
    );
  }, [
    framePrice,
    usageObj.priceAdd,
    lensTypeObj.priceAdd,
    polarizedCost,
    indexObj.priceAdd,
    coatingObj.priceAdd,
    insideEngravingCost,
    outsideEngravingCost,
    extraAddOnsCost,
  ]);

  const prescriptionSummary = useMemo(
    () => formatPrescriptionSummary(prescription, usageId),
    [prescription, usageId]
  );

  const normalizedPrescriptionData = useMemo(
    () => normalizePrescriptionForUsage(prescription, usageId),
    [prescription, usageId]
  );

  const handleToggleExtraAddOn = (id: 'clip-on-sun' | 'premium-care-kit') => {
    setExtraAddOns((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAddToBag = () => {
    if (!canAddToBag) return;

    const rxCheck = validatePrescription(prescription, usageId);
    if (!rxCheck.valid) {
      goToStep(1);
      return;
    }

    const enhancementsSummary: string[] = [];
    if (isPolarized) enhancementsSummary.push('Polarized UV400');
    if (engraving.insideEnabled) {
      enhancementsSummary.push(
        `Inside engraving${engraving.insideText ? ` ("${engraving.insideText}")` : ''}`
      );
    }
    if (engraving.outsideEnabled) {
      enhancementsSummary.push(
        `Outside engraving (${engraving.outsideFont}${
          engraving.outsideText ? `, "${engraving.outsideText}"` : ''
        })`
      );
    }
    extraAddOns.forEach((id) => {
      const addon = EXTRA_ADD_ONS.find((a) => a.id === id);
      if (addon) enhancementsSummary.push(addon.title);
    });

    const lensTypeDesc = `${lensTypeObj.title}${
      lensTypeObj.tintChoices ? ` (${tintColor})` : ''
    }${isPolarized ? ' · Polarized' : ''}`;

    const configKey = [
      usageId,
      serializePrescriptionKey(prescription, usageId),
      lensTypeId,
      tintColor,
      isPolarized ? 'pol' : 'std',
      indexId,
      coatingId,
      engraving.insideEnabled ? `in:${engraving.insideText}` : '',
      engraving.outsideEnabled ? `out:${engraving.outsideText}:${engraving.outsideFont}` : '',
      extraAddOns.join(','),
    ].join('|');

    onCompleteCustomization(
      {
        configKey,
        usageId,
        usageLabel: usageObj.shortTitle,
        prescriptionSummary,
        prescriptionData: normalizedPrescriptionData,
        lensTypeId,
        lensTypeLabel: lensTypeDesc,
        lensIndexId: indexId,
        lensIndexLabel: indexObj.title,
        coatingId,
        coatingLabel: coatingObj.title,
        isPolarized: Boolean(lensTypeObj.allowsPolarized && isPolarized),
        insideEngraving: engraving.insideEnabled,
        outsideEngraving: engraving.outsideEnabled,
        extraAddOnIds: [...extraAddOns],
        enhancementsSummary,
        breakdown,
      },
      unitPrice,
      quantity
    );
  };

  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-6 sm:py-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-12 items-start">
        <div className="lg:col-span-5">
          <CustomizerSidebarSummary
            product={product}
            selectedSwatch={selectedSwatch}
            onSelectSwatch={onSelectSwatch}
            previewLensTint={lensTypeObj.previewTint}
            lensTypeId={lensTypeId}
            isPolarized={isPolarized}
            breakdown={breakdown}
            unitPrice={unitPrice}
            quantity={quantity}
            maxQuantity={maxSelectableQty}
            onChangeQuantity={setQuantity}
            showSubjectToChangeNotice={
              usageObj.requiresRx && hasStrongRxWarning(prescription)
            }
            onBackToFrame={onBackToFrame}
          />
        </div>

        <div className="lg:col-span-7 space-y-6">
          <nav
            aria-label="Lens customization steps"
            className="grid grid-cols-4 gap-2 border-b border-gray-200 pb-1"
          >
            {STEPS.map((step) => {
              const isCurrent = currentStep === step.index;
              const isReachable = step.index <= maxUnlockedStep;
              return (
                <button
                  key={step.label}
                  type="button"
                  disabled={!isReachable}
                  onClick={() => isReachable && goToStep(step.index)}
                  className={`pb-2.5 text-center text-xs sm:text-[13px] transition-colors border-b-2 -mb-[5px] ${
                    isCurrent
                      ? 'border-[#054A50] text-[#054A50] font-bold cursor-pointer'
                      : isReachable
                      ? 'border-[#054A50]/50 text-gray-800 font-semibold hover:text-[#054A50] cursor-pointer'
                      : 'border-transparent text-gray-400 font-medium cursor-not-allowed'
                  }`}
                >
                  {step.label}
                </button>
              );
            })}
          </nav>

          {currentStep > 0 && (
            <div>
              <button
                type="button"
                onClick={() => goToStep((currentStep - 1) as CustomizerStepIndex)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#054A50] hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Previous Step</span>
              </button>
            </div>
          )}

          {currentStep === 0 && (
            <StepUsageSelector
              selectedUsageId={usageId}
              onSelectUsage={(nextUsage) => {
                setUsageId(nextUsage);
                let nextRx = prescription;
                if (nextUsage === 'non-prescription') {
                  nextRx = { ...prescription, method: 'non-rx' };
                } else if (prescription.method === 'non-rx') {
                  nextRx = { ...prescription, method: 'manual' };
                }
                setPrescription(nextRx);
                if (!validatePrescription(nextRx, nextUsage).valid) {
                  setMaxUnlockedStep((prev) => (prev > 1 ? 1 : prev));
                }
              }}
              onContinue={() => goToStep(1)}
            />
          )}

          {currentStep === 1 && (
            <StepPrescriptionForm
              usageId={usageId}
              prescription={prescription}
              onChangePrescription={setPrescription}
              onSwitchToSingleVision={() => {
                setUsageId('single-vision');
                setPrescription((p) => ({ ...p, method: 'manual' }));
              }}
              onContinue={handlePrescriptionContinue}
            />
          )}

          {currentStep === 2 && (
            <StepLensEnhancements
              usageId={usageId}
              prescription={prescription}
              selectedLensTypeId={lensTypeId}
              selectedTintColor={tintColor}
              isPolarized={isPolarized}
              selectedIndexId={indexId}
              selectedCoatingId={coatingId}
              onSelectLensType={setLensTypeId}
              onSelectTintColor={setTintColor}
              onTogglePolarized={setIsPolarized}
              onSelectIndex={setIndexId}
              onSelectCoating={setCoatingId}
              onContinue={() => goToStep(3)}
            />
          )}

          {currentStep === 3 && (
            <StepAddOnsAndReview
              product={product}
              selectedSwatch={selectedSwatch}
              lensTypeId={lensTypeId}
              engraving={engraving}
              selectedExtraAddOns={extraAddOns}
              onChangeEngraving={setEngraving}
              onToggleExtraAddOn={handleToggleExtraAddOn}
              summaryRows={[
                { stepIndex: 0, label: 'Lens Usage', value: usageObj.shortTitle },
                { stepIndex: 1, label: 'Prescription', value: prescriptionSummary },
                {
                  stepIndex: 2,
                  label: 'Lens & Index',
                  value: `${lensTypeObj.title}${isPolarized ? ' (Polarized)' : ''} · ${indexObj.title}`,
                },
                { stepIndex: 2, label: 'Protective Coating', value: coatingObj.title },
              ]}
              breakdown={breakdown}
              unitPrice={unitPrice}
              quantity={quantity}
              canAddToBag={canAddToBag}
              isOutOfStock={isOutOfStock}
              onJumpToStep={(s) => goToStep(s)}
              onAddToBag={handleAddToBag}
            />
          )}
        </div>
      </div>
    </section>
  );
}
