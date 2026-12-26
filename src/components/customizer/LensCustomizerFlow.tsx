'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, RefreshCw } from 'lucide-react';
import {
  DEFAULT_PRESCRIPTION,
  hasStrongRxWarning,
  validatePrescription,
} from '@/lib/lensConfig';
import {
  filterCompatibleAddOns,
  filterCompatibleOptions,
  formatPrescriptionSummaryForUsage,
  getEngravingConfig,
  getEngravingOption,
  getLensTypeConfig,
  getPolarizationConfig,
  getPolarizationOption,
  getRecommendedHighIndexCode,
  getUsageConfig,
  normalizeEngravingForOptions,
  normalizePrescriptionForUsageMeta,
  roundCurrency,
  serializePrescriptionKeyForUsage,
  type ClientSelectionContext,
  type ProductCustomizationCatalog,
} from '@/lib/productCustomizationShared';
import {
  EngravingConfig,
  EyewearProduct,
  FrameSwatch,
  LensCustomizationSummary,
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
  initialUsageId?: string;
  remainingStock?: number;
  customization: ProductCustomizationCatalog | null;
  customizationLoading?: boolean;
  customizationError?: string | null;
  onRetryCustomization?: () => void;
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
  customization,
  customizationLoading = false,
  customizationError = null,
  onRetryCustomization,
  onBackToFrame,
  onCompleteCustomization,
}: LensCustomizerFlowProps) {
  const usageOptions = useMemo(
    () => customization?.groups.usage ?? [],
    [customization]
  );
  const lensTypeOptions = useMemo(
    () => customization?.groups.lensType ?? [],
    [customization]
  );
  const allIndexOptions = useMemo(
    () => customization?.groups.lensIndex ?? [],
    [customization]
  );
  const allCoatingOptions = useMemo(
    () => customization?.groups.coating ?? [],
    [customization]
  );
  const allAddonOptions = useMemo(
    () => customization?.groups.addon ?? [],
    [customization]
  );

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

  const productDefaults = customization?.defaults;
  const recommendedUpgrades = customization?.recommendedUpgrades;

  const defaultUsageCode = useMemo(() => {
    const preferredCode = productDefaults?.usageCode;
    if (preferredCode) {
      const preferred = usageOptions.find((u) => u.code === preferredCode);
      if (preferred) return preferred.code;
    }
    const match = usageOptions.find((u) => u.code === initialUsageId);
    return match?.code ?? usageOptions[0]?.code ?? '';
  }, [usageOptions, initialUsageId, productDefaults?.usageCode]);

  const preferredLensTypeCode =
    product.lensType === 'sun-green' || product.lensType === 'sport-iridium'
      ? 'sunglasses'
      : product.lensType === 'bluelight'
      ? 'bluelight'
      : 'clear';

  const defaultLensTypeCode = useMemo(() => {
    const preferredCode = productDefaults?.lensTypeCode;
    if (preferredCode) {
      const preferred = lensTypeOptions.find((t) => t.code === preferredCode);
      if (preferred) return preferred.code;
    }
    const match = lensTypeOptions.find((t) => t.code === preferredLensTypeCode);
    return match?.code ?? lensTypeOptions[0]?.code ?? '';
  }, [lensTypeOptions, preferredLensTypeCode, productDefaults?.lensTypeCode]);

  const initialUsageRequiresRx = useMemo(() => {
    const opt = usageOptions.find((u) => u.code === defaultUsageCode);
    return opt ? getUsageConfig(opt).requiresRx : true;
  }, [usageOptions, defaultUsageCode]);

  const [usageCode, setUsageCode] = useState<string>(defaultUsageCode);
  const [prescription, setPrescription] = useState<PrescriptionData>(() =>
    initialUsageRequiresRx
      ? DEFAULT_PRESCRIPTION
      : { ...DEFAULT_PRESCRIPTION, method: 'non-rx' }
  );
  const [lensTypeCode, setLensTypeCode] = useState<string>(defaultLensTypeCode);
  const [tintColor, setTintColor] = useState<string>('');
  const [isPolarized, setIsPolarized] = useState<boolean>(() =>
    typeof productDefaults?.isPolarized === 'boolean'
      ? productDefaults.isPolarized
      : (productDefaults?.lensTypeCode ?? preferredLensTypeCode) === 'sunglasses'
  );
  const [indexCode, setIndexCode] = useState<string>(
    () =>
      productDefaults?.lensIndexCode ??
      ((productDefaults?.lensTypeCode ?? preferredLensTypeCode) === 'sunglasses'
        ? '1.61-high'
        : '1.57-standard')
  );
  const [coatingCode, setCoatingCode] = useState<string>(
    () => productDefaults?.coatingCode ?? 'standard-uv'
  );
  const defaultsHydratedForRef = useRef<string | null>(
    customization ? product.id : null
  );

  const [engraving, setEngraving] = useState<EngravingConfig>({
    insideEnabled: false,
    insideText: '',
    outsideEnabled: false,
    outsideText: '',
    outsideColor: '#7E22CE',
    outsideFont: 'Arial',
  });
  const [extraAddOns, setExtraAddOns] = useState<string[]>([]);

  const usageObj =
    usageOptions.find((u) => u.code === usageCode) ?? usageOptions[0] ?? null;
  const usageCfg = usageObj ? getUsageConfig(usageObj) : null;

  const lensTypeObj =
    lensTypeOptions.find((t) => t.code === lensTypeCode) ?? lensTypeOptions[0] ?? null;
  const lensTypeCfg = lensTypeObj ? getLensTypeConfig(lensTypeObj) : null;

  const baseContext: ClientSelectionContext = useMemo(
    () => ({
      usageCode: usageObj?.code,
      lensTypeCode: lensTypeObj?.code,
      requiresRx: usageCfg?.requiresRx,
    }),
    [usageObj?.code, lensTypeObj?.code, usageCfg?.requiresRx]
  );

  const compatibleIndexes = useMemo(
    () => filterCompatibleOptions(allIndexOptions, baseContext),
    [allIndexOptions, baseContext]
  );

  const indexObj =
    compatibleIndexes.find((i) => i.code === indexCode) ?? compatibleIndexes[0] ?? null;

  const coatingContext: ClientSelectionContext = useMemo(
    () => ({
      ...baseContext,
      lensIndexCode: indexObj?.code,
    }),
    [baseContext, indexObj?.code]
  );

  const compatibleCoatings = useMemo(
    () => filterCompatibleOptions(allCoatingOptions, coatingContext),
    [allCoatingOptions, coatingContext]
  );

  const coatingObj =
    compatibleCoatings.find((c) => c.code === coatingCode) ??
    compatibleCoatings[0] ??
    null;

  const fullContext: ClientSelectionContext = useMemo(
    () => ({
      ...coatingContext,
      coatingCode: coatingObj?.code,
      isPolarized,
    }),
    [coatingContext, coatingObj?.code, isPolarized]
  );

  // Single authoritative polarization option from the database catalog.
  const polarizationOption = useMemo(
    () =>
      getPolarizationOption(customization, {
        ...coatingContext,
        coatingCode: coatingObj?.code,
      }),
    [customization, coatingContext, coatingObj?.code]
  );

  const insideEngravingOption = useMemo(
    () => getEngravingOption(customization, 'inside', fullContext),
    [customization, fullContext]
  );

  const outsideEngravingOption = useMemo(
    () => getEngravingOption(customization, 'outside', fullContext),
    [customization, fullContext]
  );

  const compatibleAddOns = useMemo(
    () => filterCompatibleAddOns(allAddonOptions, fullContext),
    [allAddonOptions, fullContext]
  );

  // Apply product-specific defaults once if catalog arrives asynchronously after mount.
  useEffect(() => {
    if (!customization || defaultsHydratedForRef.current === product.id) return;
    defaultsHydratedForRef.current = product.id;
    const defs = customization.defaults;
    if (!defs) return;
    if (defs.usageCode && usageOptions.some((u) => u.code === defs.usageCode)) {
      setUsageCode(defs.usageCode);
      const nextOpt = usageOptions.find((u) => u.code === defs.usageCode);
      if (nextOpt && !getUsageConfig(nextOpt).requiresRx) {
        setPrescription((prev) => ({ ...prev, method: 'non-rx' }));
      }
    }
    if (defs.lensTypeCode && lensTypeOptions.some((t) => t.code === defs.lensTypeCode)) {
      setLensTypeCode(defs.lensTypeCode);
    }
    if (defs.lensIndexCode && allIndexOptions.some((i) => i.code === defs.lensIndexCode)) {
      setIndexCode(defs.lensIndexCode);
    }
    if (defs.coatingCode && allCoatingOptions.some((c) => c.code === defs.coatingCode)) {
      setCoatingCode(defs.coatingCode);
    }
    if (typeof defs.isPolarized === 'boolean') {
      setIsPolarized(defs.isPolarized);
    }
  }, [customization, product.id, usageOptions, lensTypeOptions, allIndexOptions, allCoatingOptions]);

  // Keep selections synchronized whenever DB catalog or compatibility rules change.
  useEffect(() => {
    if (usageOptions.length > 0 && !usageOptions.some((u) => u.code === usageCode)) {
      setUsageCode(defaultUsageCode);
    }
  }, [usageOptions, usageCode, defaultUsageCode]);

  useEffect(() => {
    if (
      lensTypeOptions.length > 0 &&
      !lensTypeOptions.some((t) => t.code === lensTypeCode)
    ) {
      setLensTypeCode(defaultLensTypeCode);
    }
  }, [lensTypeOptions, lensTypeCode, defaultLensTypeCode]);

  useEffect(() => {
    if (
      compatibleIndexes.length > 0 &&
      !compatibleIndexes.some((i) => i.code === indexCode)
    ) {
      setIndexCode(compatibleIndexes[0]!.code);
    }
  }, [compatibleIndexes, indexCode]);

  useEffect(() => {
    if (
      compatibleCoatings.length > 0 &&
      !compatibleCoatings.some((c) => c.code === coatingCode)
    ) {
      setCoatingCode(compatibleCoatings[0]!.code);
    }
  }, [compatibleCoatings, coatingCode]);

  useEffect(() => {
    const choices = lensTypeCfg?.tintChoices;
    if (choices && choices.length > 0) {
      if (!choices.some((s) => s.label === tintColor)) {
        setTintColor(choices[0]!.label);
      }
    } else if (tintColor) {
      setTintColor('');
    }
  }, [lensTypeCfg, tintColor]);

  useEffect(() => {
    if ((!lensTypeCfg?.allowsPolarized || !polarizationOption) && isPolarized) {
      setIsPolarized(false);
    }
  }, [lensTypeCfg?.allowsPolarized, polarizationOption, isPolarized]);

  useEffect(() => {
    if (!insideEngravingOption && engraving.insideEnabled) {
      setEngraving((prev) => ({ ...prev, insideEnabled: false, insideText: '' }));
    }
    if (!outsideEngravingOption && engraving.outsideEnabled) {
      setEngraving((prev) => ({ ...prev, outsideEnabled: false, outsideText: '' }));
    } else if (outsideEngravingOption) {
      const cfg = getEngravingConfig(outsideEngravingOption);
      const nextFont =
        cfg.allowedFonts && cfg.allowedFonts.length > 0 && !cfg.allowedFonts.includes(engraving.outsideFont)
          ? cfg.allowedFonts[0]!
          : engraving.outsideFont;
      const defaultColor = cfg.defaultColorHex ?? cfg.allowedColors?.[0]?.hex;
      const nextColor =
        cfg.allowedColors &&
        cfg.allowedColors.length > 0 &&
        !cfg.allowedColors.some(
          (c) => c.hex.toLowerCase() === engraving.outsideColor.toLowerCase()
        )
          ? defaultColor ?? engraving.outsideColor
          : engraving.outsideColor;
      if (nextFont !== engraving.outsideFont || nextColor !== engraving.outsideColor) {
        setEngraving((prev) => ({
          ...prev,
          outsideFont: nextFont,
          outsideColor: nextColor,
        }));
      }
    }
  }, [insideEngravingOption, outsideEngravingOption, engraving]);

  useEffect(() => {
    if (extraAddOns.length === 0) return;
    const validCodes = new Set(compatibleAddOns.map((a) => a.code));
    const filtered = extraAddOns.filter((code) => validCodes.has(code));
    if (filtered.length !== extraAddOns.length) {
      setExtraAddOns(filtered);
    }
  }, [compatibleAddOns, extraAddOns]);

  const goToStep = (next: CustomizerStepIndex) => {
    setCurrentStep(next);
    setMaxUnlockedStep((prev) => (next > prev ? next : prev));
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handlePrescriptionContinue = () => {
    const recommended = getRecommendedHighIndexCode(prescription, compatibleIndexes);
    if (
      recommended &&
      recommended !== '1.57-standard' &&
      indexCode === '1.57-standard'
    ) {
      setIndexCode(recommended);
    }
    goToStep(2);
  };

  const activePolarized = Boolean(
    lensTypeCfg?.allowsPolarized && polarizationOption && isPolarized
  );
  const polarizedCost = activePolarized && polarizationOption ? polarizationOption.priceAdd : 0;
  const polarizationLabel = polarizationOption
    ? getPolarizationConfig(polarizationOption).summaryLabel || polarizationOption.name
    : undefined;

  const insideEngravingCost =
    insideEngravingOption && engraving.insideEnabled ? insideEngravingOption.priceAdd : 0;
  const outsideEngravingCost =
    outsideEngravingOption && engraving.outsideEnabled ? outsideEngravingOption.priceAdd : 0;

  const selectedAddOnOptions = useMemo(
    () =>
      extraAddOns
        .map((code) => compatibleAddOns.find((a) => a.code === code))
        .filter((a): a is NonNullable<typeof a> => Boolean(a)),
    [extraAddOns, compatibleAddOns]
  );

  const extraAddOnsCost = selectedAddOnOptions.reduce((sum, a) => sum + a.priceAdd, 0);
  const framePrice = resolveSwatchFramePrice(product.price, selectedSwatch);

  const hasTintChoices = Boolean(lensTypeCfg?.tintChoices && lensTypeCfg.tintChoices.length > 0);
  const lensTypeDisplay = lensTypeObj
    ? `${lensTypeObj.name}${hasTintChoices && tintColor ? ` (${tintColor})` : ''}${
        activePolarized ? ' · Polarized' : ''
      }`
    : '';

  const breakdown = useMemo(() => {
    if (!usageObj || !lensTypeObj || !indexObj || !coatingObj) return [];
    const lines: { label: string; price: number }[] = [
      { label: `${product.name} Frame (${selectedSwatch.name})`, price: framePrice },
      { label: `Usage: ${getUsageConfig(usageObj).shortTitle || usageObj.name}`, price: usageObj.priceAdd },
      { label: `Lens: ${lensTypeDisplay}`, price: lensTypeObj.priceAdd + polarizedCost },
      { label: `Index: ${indexObj.name}`, price: indexObj.priceAdd },
      { label: `Coating: ${coatingObj.name}`, price: coatingObj.priceAdd },
    ];

    if (insideEngravingOption && engraving.insideEnabled) {
      lines.push({
        label: `${insideEngravingOption.name}${
          engraving.insideText ? `: "${engraving.insideText}"` : ''
        }`,
        price: insideEngravingOption.priceAdd,
      });
    }
    if (outsideEngravingOption && engraving.outsideEnabled) {
      lines.push({
        label: `${outsideEngravingOption.name}${
          engraving.outsideText ? `: "${engraving.outsideText}"` : ''
        }`,
        price: outsideEngravingOption.priceAdd,
      });
    }
    selectedAddOnOptions.forEach((addon) => {
      lines.push({ label: addon.name, price: addon.priceAdd });
    });

    return lines;
  }, [
    product.name,
    selectedSwatch.name,
    framePrice,
    usageObj,
    lensTypeObj,
    lensTypeDisplay,
    polarizedCost,
    indexObj,
    coatingObj,
    insideEngravingOption,
    outsideEngravingOption,
    engraving,
    selectedAddOnOptions,
  ]);

  const unitPrice = useMemo(() => {
    if (!usageObj || !lensTypeObj || !indexObj || !coatingObj) return framePrice;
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
    usageObj,
    lensTypeObj,
    polarizedCost,
    indexObj,
    coatingObj,
    insideEngravingCost,
    outsideEngravingCost,
    extraAddOnsCost,
  ]);

  const usageMeta = useMemo(
    () => ({
      requiresRx: usageCfg?.requiresRx ?? true,
      requiresAdd: usageCfg?.requiresAdd ?? false,
    }),
    [usageCfg?.requiresRx, usageCfg?.requiresAdd]
  );

  const prescriptionSummary = useMemo(
    () => formatPrescriptionSummaryForUsage(prescription, usageMeta),
    [prescription, usageMeta]
  );

  const normalizedPrescriptionData = useMemo(
    () => normalizePrescriptionForUsageMeta(prescription, usageMeta),
    [prescription, usageMeta]
  );

  // Loading state — never render hardcoded options or prices.
  if (customizationLoading) {
    return (
      <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-8 sm:py-12 space-y-6">
        <button
          type="button"
          onClick={onBackToFrame}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#054A50] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Frame</span>
        </button>
        <div
          aria-busy="true"
          aria-label="Loading lens customizer options"
          className="grid grid-cols-1 lg:grid-cols-12 gap-8"
        >
          <div className="lg:col-span-5 h-96 rounded-2xl bg-gray-100 animate-pulse" />
          <div className="lg:col-span-7 space-y-3">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-20 rounded-xl bg-gray-100 animate-pulse" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  // Error or missing core groups — fail closed with retry.
  if (
    customizationError ||
    !customization ||
    !usageObj ||
    !lensTypeObj ||
    !indexObj ||
    !coatingObj
  ) {
    return (
      <section className="max-w-[920px] mx-auto px-4 lg:px-8 py-12 space-y-5">
        <button
          type="button"
          onClick={onBackToFrame}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#054A50] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Frame</span>
        </button>
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-6 sm:p-8 space-y-4 text-rose-900"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display font-bold text-lg">
                Lens Builder Temporarily Unavailable
              </h2>
              <p className="text-sm text-rose-800 mt-1">
                {customizationError ||
                  'Required lens configuration options are not currently available for this frame.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {onRetryCustomization && (
              <button
                type="button"
                onClick={onRetryCustomization}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Try Again
              </button>
            )}
            <button
              type="button"
              onClick={onBackToFrame}
              className="px-5 py-2.5 rounded-full border border-gray-300 bg-white text-gray-800 text-xs font-bold hover:bg-gray-50 cursor-pointer"
            >
              Return to Frame
            </button>
          </div>
        </div>
      </section>
    );
  }

  const handleToggleExtraAddOn = (code: string) => {
    setExtraAddOns((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  };

  const handleAddToBag = () => {
    if (!canAddToBag) return;

    const rxCheck = validatePrescription(prescription, usageObj.code, usageMeta);
    if (!rxCheck.valid) {
      goToStep(1);
      return;
    }

    const enhancementsSummary: string[] = [];
    if (activePolarized && polarizationLabel) {
      enhancementsSummary.push(polarizationLabel);
    }
    if (insideEngravingOption && engraving.insideEnabled) {
      enhancementsSummary.push(
        `Inside engraving${engraving.insideText ? ` ("${engraving.insideText}")` : ''}`
      );
    }
    if (outsideEngravingOption && engraving.outsideEnabled) {
      enhancementsSummary.push(
        `Outside engraving (${engraving.outsideFont}${
          engraving.outsideText ? `, "${engraving.outsideText}"` : ''
        })`
      );
    }
    selectedAddOnOptions.forEach((addon) => {
      enhancementsSummary.push(addon.name);
    });

    const normalizedEngraving = normalizeEngravingForOptions(
      engraving,
      insideEngravingOption,
      outsideEngravingOption
    );

    const configKey = [
      usageObj.code,
      serializePrescriptionKeyForUsage(prescription, usageMeta),
      lensTypeObj.code,
      hasTintChoices ? tintColor : '',
      activePolarized ? 'pol' : 'std',
      indexObj.code,
      coatingObj.code,
      normalizedEngraving?.insideEnabled ? `in:${normalizedEngraving.insideText}` : '',
      normalizedEngraving?.outsideEnabled
        ? `out:${normalizedEngraving.outsideText}:${normalizedEngraving.outsideFont}`
        : '',
      selectedAddOnOptions.map((a) => a.code).join(','),
    ].join('|');

    onCompleteCustomization(
      {
        configKey,
        usageId: usageObj.code,
        usageLabel: getUsageConfig(usageObj).shortTitle || usageObj.name,
        prescriptionSummary,
        prescriptionData: normalizedPrescriptionData,
        lensTypeId: lensTypeObj.code,
        lensTypeLabel: lensTypeDisplay,
        ...(hasTintChoices && tintColor ? { tintColor } : {}),
        lensIndexId: indexObj.code,
        lensIndexLabel: indexObj.name,
        coatingId: coatingObj.code,
        coatingLabel: coatingObj.name,
        isPolarized: activePolarized,
        insideEngraving: Boolean(normalizedEngraving?.insideEnabled),
        outsideEngraving: Boolean(normalizedEngraving?.outsideEnabled),
        ...(normalizedEngraving ? { engraving: normalizedEngraving } : {}),
        extraAddOnIds: selectedAddOnOptions.map((a) => a.code),
        enhancementsSummary,
        breakdown,
      },
      unitPrice,
      quantity
    );
  };

  const singleVisionFallback = usageOptions.find(
    (u) => getUsageConfig(u).usageGroup === 'single-vision'
  );

  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-6 sm:py-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-12 items-start">
        <div className="lg:col-span-5">
          <CustomizerSidebarSummary
            product={product}
            selectedSwatch={selectedSwatch}
            onSelectSwatch={onSelectSwatch}
            previewLensTint={getLensTypeConfig(lensTypeObj).previewTint}
            lensTypeId={lensTypeObj.code}
            isPolarized={activePolarized}
            polarizationLabel={polarizationLabel}
            showIdGuardNotice={Boolean(lensTypeCfg?.forcesIdGuardCoating)}
            specialNoticeText={lensTypeCfg?.highlightNote}
            breakdown={breakdown}
            unitPrice={unitPrice}
            quantity={quantity}
            maxQuantity={maxSelectableQty}
            onChangeQuantity={setQuantity}
            showSubjectToChangeNotice={
              usageMeta.requiresRx && hasStrongRxWarning(prescription)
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
              usageOptions={usageOptions}
              selectedUsageCode={usageObj.code}
              onSelectUsage={(nextUsageCode) => {
                setUsageCode(nextUsageCode);
                const nextUsageOpt = usageOptions.find((u) => u.code === nextUsageCode);
                const nextCfg = nextUsageOpt ? getUsageConfig(nextUsageOpt) : usageMeta;
                let nextRx = prescription;
                if (!nextCfg.requiresRx) {
                  nextRx = { ...prescription, method: 'non-rx' };
                } else if (prescription.method === 'non-rx') {
                  nextRx = { ...prescription, method: 'manual' };
                }
                setPrescription(nextRx);
                if (
                  !validatePrescription(nextRx, nextUsageCode, {
                    requiresRx: nextCfg.requiresRx,
                    requiresAdd: nextCfg.requiresAdd,
                  }).valid
                ) {
                  setMaxUnlockedStep((prev) => (prev > 1 ? 1 : prev));
                }
              }}
              onContinue={() => goToStep(1)}
            />
          )}

          {currentStep === 1 && (
            <StepPrescriptionForm
              selectedUsage={usageObj}
              prescription={prescription}
              onChangePrescription={setPrescription}
              canSwitchToSingleVision={Boolean(singleVisionFallback)}
              onSwitchToSingleVision={() => {
                if (!singleVisionFallback) return;
                setUsageCode(singleVisionFallback.code);
                setPrescription((p) => ({ ...p, method: 'manual' }));
              }}
              onContinue={handlePrescriptionContinue}
            />
          )}

          {currentStep === 2 && (
            <StepLensEnhancements
              lensTypeOptions={lensTypeOptions}
              compatibleIndexes={compatibleIndexes}
              compatibleCoatings={compatibleCoatings}
              polarizationOption={polarizationOption}
              prescription={prescription}
              selectedLensTypeCode={lensTypeObj.code}
              selectedTintColor={tintColor}
              isPolarized={activePolarized}
              selectedIndexCode={indexObj.code}
              selectedCoatingCode={coatingObj.code}
              onSelectLensType={setLensTypeCode}
              onSelectTintColor={setTintColor}
              onTogglePolarized={setIsPolarized}
              onSelectIndex={setIndexCode}
              onSelectCoating={setCoatingCode}
              onContinue={() => goToStep(3)}
              recommendedLensTypeCodes={recommendedUpgrades?.lensTypeCodes}
              recommendedIndexCodes={recommendedUpgrades?.lensIndexCodes}
              recommendedCoatingCodes={recommendedUpgrades?.coatingCodes}
            />
          )}

          {currentStep === 3 && (
            <StepAddOnsAndReview
              product={product}
              selectedSwatch={selectedSwatch}
              insideEngravingOption={insideEngravingOption}
              outsideEngravingOption={outsideEngravingOption}
              addonOptions={compatibleAddOns}
              engraving={engraving}
              selectedExtraAddOns={extraAddOns}
              onChangeEngraving={setEngraving}
              onToggleExtraAddOn={handleToggleExtraAddOn}
              summaryRows={[
                {
                  stepIndex: 0,
                  label: 'Lens Usage',
                  value: getUsageConfig(usageObj).shortTitle || usageObj.name,
                },
                { stepIndex: 1, label: 'Prescription', value: prescriptionSummary },
                {
                  stepIndex: 2,
                  label: 'Lens & Index',
                  value: `${lensTypeObj.name}${activePolarized ? ' (Polarized)' : ''} · ${indexObj.name}`,
                },
                { stepIndex: 2, label: 'Protective Coating', value: coatingObj.name },
              ]}
              breakdown={breakdown}
              unitPrice={unitPrice}
              quantity={quantity}
              canAddToBag={canAddToBag}
              isOutOfStock={isOutOfStock}
              onJumpToStep={(s) => goToStep(s)}
              onAddToBag={handleAddToBag}
              recommendedAddonCodes={recommendedUpgrades?.addonCodes}
            />
          )}
        </div>
      </div>
    </section>
  );
}
