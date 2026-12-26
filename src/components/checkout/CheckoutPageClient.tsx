'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Info,
  Lock,
  ShoppingBag,
  Sparkles,
  Truck,
} from 'lucide-react';
import {
  FREE_SHIPPING_THRESHOLD,
  calculateCheckoutTotals,
  DEFAULT_CHECKOUT_DRAFT,
  detectCardBrand,
  formatCardExpiry,
  formatCardNumber,
  isValidExpiry,
  SHIPPING_COUNTRIES,
  SHIPPING_METHODS,
  type ShippingMethodOption,
} from '@/lib/checkout';
import {
  ApiClientError,
  apiPreviewOrder,
  fetchShippingMethods,
} from '@/lib/api/client';
import {
  useCheckoutDraftQuery,
  useSaveCheckoutDraftMutation,
} from '@/hooks/useCart';
import { createOrderIdempotencyKey, type PlaceOrderInput } from '@/lib/orderShared';
import {
  type OrderPreviewResult,
  serializeCartItemsForPreview,
} from '@/lib/promoShared';
import { resolveCustomerScopeKey } from '@/lib/customerIsolation';
import { useAuth } from '@/context/AuthContext';
import { useStore } from '@/context/StoreContext';
import {
  CheckoutDraft,
  PaymentMethodType,
  ShippingMethodId,
} from '@/types/eyewear';
import { validateOrderStock } from '@/lib/cartStock';
import { CheckoutOrderSummary } from '@/components/checkout/CheckoutOrderSummary';

type FieldErrors = Record<string, string>;

const PAYMENT_TABS: { id: PaymentMethodType; label: string; sublabel: string }[] = [
  { id: 'card', label: 'Credit / Debit Card', sublabel: 'Visa, Mastercard, Amex' },
  { id: 'paypal', label: 'PayPal', sublabel: 'Demo Wallet' },
  { id: 'afterpay', label: 'Afterpay', sublabel: '4 interest-free payments' },
  { id: 'fsa', label: 'FSA / HSA', sublabel: 'Vision benefit card' },
];

export function CheckoutPageClient() {
  const router = useRouter();
  const {
    hasHydrated: storeHydrated,
    catalogProducts,
    cartItems,
    promoCode,
    appliedPromo,
    setPromoCode,
    setIsCartOpen,
    placeOrder,
    refreshCatalog,
    showToast,
  } = useStore();
  const {
    hasHydrated: authHydrated,
    currentUser,
    defaultAddress,
  } = useAuth();

  const activeUserId = currentUser?.id ?? null;
  const activeScopeKey = resolveCustomerScopeKey(activeUserId);
  const [draft, setDraft] = useState<CheckoutDraft>(DEFAULT_CHECKOUT_DRAFT);
  const [loadedDraftScope, setLoadedDraftScope] = useState<string | null>(null);
  const skipNextDraftSaveRef = useRef(true);

  const draftQuery = useCheckoutDraftQuery(activeUserId, authHydrated);
  const { mutate: saveDraftMutate } = useSaveCheckoutDraftMutation(activeUserId);

  const [shippingMethods, setShippingMethods] =
    useState<ShippingMethodOption[]>(SHIPPING_METHODS);
  const [freeShippingThreshold, setFreeShippingThreshold] = useState<number>(
    FREE_SHIPPING_THRESHOLD
  );
  const [serverPreview, setServerPreview] = useState<OrderPreviewResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [externalPromoFeedback, setExternalPromoFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Payment fields kept strictly in ephemeral component state (never persisted)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('card');
  const [cardholderName, setCardholderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [altPaymentConfirmed, setAltPaymentConfirmed] = useState(true);

  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderCompleted, setOrderCompleted] = useState(false);
  const idempotencyKeyRef = useRef<string>(createOrderIdempotencyKey());

  // Hydrate checkout draft cleanly from server per customer scope
  useEffect(() => {
    if (
      !storeHydrated ||
      !authHydrated ||
      draftQuery.isPending ||
      loadedDraftScope === activeScopeKey
    ) {
      return;
    }
    const saved = draftQuery.data?.draft || DEFAULT_CHECKOUT_DRAFT;
    skipNextDraftSaveRef.current = true;
    setDraft({
      ...saved,
      contact: {
        email: saved.contact.email || currentUser?.email || '',
        firstName: saved.contact.firstName || currentUser?.firstName || '',
        lastName: saved.contact.lastName || currentUser?.lastName || '',
        phone: saved.contact.phone || currentUser?.phone || defaultAddress?.phone || '',
      },
      address: {
        country: saved.address.street
          ? saved.address.country
          : defaultAddress?.country || saved.address.country,
        street: saved.address.street || defaultAddress?.street || '',
        apartment: saved.address.apartment || defaultAddress?.apartment || '',
        city: saved.address.city || defaultAddress?.city || '',
        state: saved.address.state || defaultAddress?.state || '',
        zipCode: saved.address.zipCode || defaultAddress?.zipCode || '',
      },
    });
    if (loadedDraftScope !== null) {
      setCardholderName('');
      setCardNumber('');
      setCardExpiry('');
      setCardCvv('');
      setErrors({});
    }
    setLoadedDraftScope(activeScopeKey);
  }, [
    storeHydrated,
    authHydrated,
    draftQuery.isPending,
    draftQuery.data?.draft,
    loadedDraftScope,
    activeScopeKey,
    currentUser,
    defaultAddress,
  ]);

  // Persist non-sensitive contact, address, and shipping selection strictly on server
  useEffect(() => {
    if (!loadedDraftScope || loadedDraftScope !== activeScopeKey) return;
    if (skipNextDraftSaveRef.current) {
      skipNextDraftSaveRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      saveDraftMutate(draft);
    }, 350);
    return () => clearTimeout(timer);
  }, [draft, loadedDraftScope, activeScopeKey, saveDraftMutate]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchShippingMethods();
        if (cancelled) return;
        if (Array.isArray(res.methods) && res.methods.length > 0) {
          setShippingMethods(res.methods);
        }
        if (typeof res.freeShippingThreshold === 'number') {
          setFreeShippingThreshold(res.freeShippingThreshold);
        }
      } catch {
        // Keep static fallback shipping options
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const previewItems = useMemo(() => serializeCartItemsForPreview(cartItems), [cartItems]);
  const previewRequestKey = useMemo(
    () =>
      JSON.stringify({
        items: previewItems,
        promoCode,
        shippingMethodId: draft.shippingMethodId,
        userId: currentUser?.id ?? null,
      }),
    [previewItems, promoCode, draft.shippingMethodId, currentUser?.id]
  );

  useEffect(() => {
    idempotencyKeyRef.current = createOrderIdempotencyKey();
  }, [previewRequestKey]);

  useEffect(() => {
    if (!storeHydrated || !authHydrated || previewItems.length === 0) {
      setServerPreview(null);
      setPreviewError(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const preview = await apiPreviewOrder({
          items: previewItems,
          promoCode,
          shippingMethodId: draft.shippingMethodId,
        });
        if (cancelled) return;
        setServerPreview(preview);
        setPreviewError(null);

        if (promoCode && preview.promoValid === false && preview.promoMessage) {
          setPromoCode(null, null);
          setExternalPromoFeedback({ type: 'error', text: preview.promoMessage });
        } else if (
          preview.promotionSource !== 'automatic' &&
          preview.appliedPromoCode &&
          preview.discountType &&
          preview.discountValue > 0 &&
          (!appliedPromo || appliedPromo.code !== preview.appliedPromoCode)
        ) {
          setPromoCode(preview.appliedPromoCode, {
            code: preview.appliedPromoCode,
            discountType: preview.discountType,
            discountValue: preview.discountValue,
          });
        }
      } catch (error) {
        if (cancelled) return;
        setServerPreview(null);
        const message =
          error instanceof ApiClientError
            ? error.message
            : 'Unable to verify current lens pricing and availability. Please review your bag before placing your order.';
        setPreviewError(message);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    storeHydrated,
    authHydrated,
    previewRequestKey,
    previewItems,
    promoCode,
    draft.shippingMethodId,
    appliedPromo,
    setPromoCode,
  ]);

  const fallbackTotals = calculateCheckoutTotals(
    cartItems,
    promoCode,
    draft.shippingMethodId,
    appliedPromo
  );
  const totals = serverPreview
    ? {
        subtotal: serverPreview.subtotal,
        appliedPromoCode: serverPreview.appliedPromoCode,
        discountType: serverPreview.discountType,
        discountValue: serverPreview.discountValue,
        discountRate: serverPreview.discountRate,
        discountAmount: serverPreview.discountAmount,
        shippingCost: serverPreview.shippingCost,
        total: serverPreview.total,
        remainingForFreeShipping: serverPreview.remainingForFreeShipping,
      }
    : fallbackTotals;
  const fallbackStockValidation = validateOrderStock(cartItems, catalogProducts);
  const stockValidation = serverPreview
    ? serverPreview.stockValidation
    : fallbackStockValidation;
  const hasBlockingCartWarning = cartItems.some(
    (item) => item.warning && item.warning.code !== 'PRICE_CHANGED'
  );

  const handleBackToBag = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/');
    }
    setIsCartOpen(true);
  };

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const updateContact = (field: keyof CheckoutDraft['contact'], value: string) => {
    setDraft((prev) => ({
      ...prev,
      contact: { ...prev.contact, [field]: value },
    }));
    clearError(`contact.${field}`);
  };

  const updateAddress = (field: keyof CheckoutDraft['address'], value: string) => {
    setDraft((prev) => ({
      ...prev,
      address: { ...prev.address, [field]: value },
    }));
    clearError(`address.${field}`);
  };

  const updateShippingMethod = (shippingMethodId: ShippingMethodId) => {
    setDraft((prev) => ({ ...prev, shippingMethodId }));
  };

  const handleFillDemoCard = () => {
    const fullName = `${draft.contact.firstName} ${draft.contact.lastName}`.trim();
    setCardholderName(fullName || 'Jordan Taylor');
    setCardNumber('4242 4242 4242 4242');
    setCardExpiry('12/28');
    setCardCvv('424');
    clearError('payment.cardholderName');
    clearError('payment.cardNumber');
    clearError('payment.cardExpiry');
    clearError('payment.cardCvv');
  };

  const validateAll = (): FieldErrors => {
    const nextErrors: FieldErrors = {};

    // Step 1 — Contact
    const email = draft.contact.email.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      nextErrors['contact.email'] = 'Enter a valid email address for order updates.';
    }
    if (!draft.contact.firstName.trim()) {
      nextErrors['contact.firstName'] = 'First name is required.';
    }
    if (!draft.contact.lastName.trim()) {
      nextErrors['contact.lastName'] = 'Last name is required.';
    }
    const phoneDigits = draft.contact.phone.replace(/\D/g, '');
    if (phoneDigits.length < 7) {
      nextErrors['contact.phone'] = 'Enter a valid phone number (at least 7 digits).';
    }

    // Step 2 — Shipping Address
    if (!draft.address.country.trim()) {
      nextErrors['address.country'] = 'Select a country or region.';
    }
    if (!draft.address.street.trim()) {
      nextErrors['address.street'] = 'Street address is required.';
    }
    if (!draft.address.city.trim()) {
      nextErrors['address.city'] = 'City is required.';
    }
    if (!draft.address.state.trim()) {
      nextErrors['address.state'] = 'State or region is required.';
    }
    if (draft.address.zipCode.trim().length < 3) {
      nextErrors['address.zipCode'] = 'Enter a valid postal or ZIP code.';
    }

    // Step 4 — Payment Demonstration
    if (paymentMethod === 'card') {
      if (!cardholderName.trim()) {
        nextErrors['payment.cardholderName'] = 'Cardholder name is required.';
      }
      const digits = cardNumber.replace(/\D/g, '');
      if (digits.length < 13 || digits.length > 16) {
        nextErrors['payment.cardNumber'] = 'Enter a valid 13–16 digit demonstration card number.';
      }
      if (!isValidExpiry(cardExpiry)) {
        nextErrors['payment.cardExpiry'] = 'Enter a valid future expiration date (MM/YY).';
      }
      if (!/^\d{3,4}$/.test(cardCvv.trim())) {
        nextErrors['payment.cardCvv'] = 'Enter a 3 or 4 digit security code.';
      }
    } else if (!altPaymentConfirmed) {
      nextErrors['payment.altConfirm'] = 'Confirm the demonstration payment selection to proceed.';
    }

    return nextErrors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartItems.length === 0 || isSubmitting) return;

    if (hasBlockingCartWarning) {
      setErrors((prev) => ({
        ...prev,
        'submit.server':
          'One or more items in your bag have unavailable lens options. Please remove or replace them before placing your order.',
      }));
      return;
    }

    if (!stockValidation.valid) {
      setErrors((prev) => ({
        ...prev,
        'stock.availability': stockValidation.errors[0],
      }));
      return;
    }

    const validationErrors = validateAll();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      const firstKey = Object.keys(validationErrors)[0];
      const targetEl = document.getElementById(`field-${firstKey}`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        targetEl.focus();
      }
      return;
    }

    setIsSubmitting(true);
    setErrors((prev) => {
      const next = { ...prev };
      delete next['submit.server'];
      delete next['stock.availability'];
      return next;
    });

    const cardDigits = cardNumber.replace(/\D/g, '');
    const cardBrand = detectCardBrand(cardDigits);

    const paymentPayload: PlaceOrderInput['payment'] =
      paymentMethod === 'card'
        ? {
            method: 'card',
            cardBrand,
            cardLast4: cardDigits.slice(-4),
          }
        : {
            method: paymentMethod,
          };

    try {
      const result = await placeOrder({
        contact: {
          email: draft.contact.email.trim(),
          firstName: draft.contact.firstName.trim(),
          lastName: draft.contact.lastName.trim(),
          phone: draft.contact.phone.trim(),
        },
        shippingAddress: {
          country: draft.address.country.trim(),
          street: draft.address.street.trim(),
          apartment: draft.address.apartment.trim(),
          city: draft.address.city.trim(),
          state: draft.address.state.trim(),
          zipCode: draft.address.zipCode.trim(),
        },
        shippingMethodId: draft.shippingMethodId,
        payment: paymentPayload,
        promoCode,
        idempotencyKey: idempotencyKeyRef.current,
      });

      idempotencyKeyRef.current = createOrderIdempotencyKey();
      setOrderCompleted(true);
      showToast(`Order #${result.order.orderNumber} created`);
      router.push(
        `/order-confirmation?orderNumber=${encodeURIComponent(result.order.orderNumber)}`
      );
    } catch (error) {
      setIsSubmitting(false);
      const message =
        error instanceof ApiClientError
          ? error.message
          : 'Unable to place your order right now. Your shopping bag is still saved.';

      if (error instanceof ApiClientError && error.status === 409) {
        if (message.toLowerCase().includes('idempotency')) {
          idempotencyKeyRef.current = createOrderIdempotencyKey();
        }
        setErrors((prev) => ({
          ...prev,
          'stock.availability': message,
        }));
        void refreshCatalog();
      } else {
        setErrors((prev) => ({
          ...prev,
          'submit.server': message,
        }));
      }

      showToast(message);
    }
  };

  if (!storeHydrated) {
    return (
      <section className="max-w-[920px] mx-auto px-4 lg:px-8 py-14 sm:py-20">
        <div className="rounded-2xl border border-gray-200 bg-[#F8FAFB] p-8 sm:p-12 text-center text-sm text-gray-500">
          Loading checkout...
        </div>
      </section>
    );
  }

  if (orderCompleted) {
    return (
      <section className="max-w-[920px] mx-auto px-4 lg:px-8 py-14 sm:py-20">
        <div className="rounded-2xl border border-emerald-200 bg-[#EBF7F4] p-8 sm:p-12 text-center space-y-3">
          <CheckCircle2 className="w-8 h-8 text-[#054A50] mx-auto" />
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
            Order created
          </h1>
          <p className="text-sm text-gray-600">Opening your order confirmation...</p>
        </div>
      </section>
    );
  }

  if (cartItems.length === 0) {
    return (
      <section className="max-w-[920px] mx-auto px-4 lg:px-8 py-14 sm:py-20">
        <div className="rounded-2xl border border-gray-200 bg-[#F8FAFB] p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-[#E3F2F6] text-[#054A50] flex items-center justify-center mx-auto">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-gray-950">
            Your shopping bag is empty
          </h1>
          <p className="text-sm text-gray-600 max-w-md mx-auto">
            Add frames or custom prescription lenses to your bag before checking out. Your saved favorites and collections are ready to browse.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="px-6 py-3 rounded-full bg-[#054A50] text-white text-sm font-bold hover:bg-[#03373C] transition-colors"
            >
              Browse Eyewear Frames
            </Link>
            <button
              type="button"
              onClick={handleBackToBag}
              className="px-6 py-3 rounded-full border border-gray-300 bg-white text-sm font-semibold text-gray-800 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Open Shopping Bag
            </button>
          </div>
        </div>
      </section>
    );
  }

  const inputBaseClass = (errorKey: string) =>
    `w-full h-11 px-3.5 rounded-lg border text-sm text-gray-900 placeholder:text-gray-400 bg-white focus:outline-none focus:ring-2 transition-colors ${
      errors[errorKey]
        ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/15'
        : 'border-gray-300 focus:border-[#054A50] focus:ring-[#054A50]/15'
    }`;

  return (
    <div className="bg-[#F8FAFB] border-t border-gray-200/80">
      <div className="max-w-[1320px] mx-auto px-4 lg:px-8 py-6 sm:py-10">
        {/* Top Checkout Sub-Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-gray-200">
          <div>
            <button
              type="button"
              onClick={handleBackToBag}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#054A50] hover:underline cursor-pointer mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Shopping Bag</span>
            </button>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-gray-950 tracking-tight">
              Checkout
            </h1>
            <p className="text-xs sm:text-sm text-gray-600 mt-1">
              Review your custom lenses, choose delivery, and complete this demo order.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-gray-600">
            <span>1. Contact</span>
            <span aria-hidden="true">·</span>
            <span>2. Address</span>
            <span aria-hidden="true">·</span>
            <span>3. Delivery</span>
            <span aria-hidden="true">·</span>
            <span>4. Payment</span>
          </div>
        </div>

        {/* Mobile Expandable Order Summary */}
        <div className="lg:hidden mt-6">
          <CheckoutOrderSummary
            items={cartItems}
            serverLineItems={serverPreview?.items}
            totals={totals}
            promotionSource={serverPreview?.promotionSource ?? null}
            appliedPromotionTitle={serverPreview?.appliedPromotionTitle ?? null}
            appliedPromotionScope={serverPreview?.appliedPromotionScope ?? null}
            shippingMethodId={draft.shippingMethodId}
            externalPromoFeedback={externalPromoFeedback}
            onApplyPromoCode={(nextCode, rule) => {
              setExternalPromoFeedback(null);
              setPromoCode(nextCode, rule);
            }}
            variant="mobile"
          />
        </div>

        {/* Main 2-Column Checkout Layout */}
        <div className="mt-6 lg:mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: 4-Step Checkout Form */}
          <form
            id="lumen-checkout-form"
            onSubmit={handleSubmit}
            noValidate
            className="lg:col-span-7 space-y-6"
          >
            {(previewError || hasBlockingCartWarning) && !errors['submit.server'] && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-900"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Lens configuration needs review</p>
                  <p className="mt-0.5 text-rose-700">
                    {previewError ||
                      'One or more items in your bag contain options that are no longer available. Please return to your bag to remove or reconfigure them.'}
                  </p>
                </div>
              </div>
            )}

            {errors['stock.availability'] && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-900"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Inventory availability updated</p>
                  <p className="mt-0.5 text-rose-700">{errors['stock.availability']}</p>
                </div>
              </div>
            )}

            {errors['submit.server'] && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-900"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Unable to complete checkout</p>
                  <p className="mt-0.5 text-rose-700">{errors['submit.server']}</p>
                </div>
              </div>
            )}

            {!stockValidation.valid && !errors['stock.availability'] && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-900"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Inventory availability updated</p>
                  <p className="mt-0.5 text-rose-700">
                    {stockValidation.errors.join(' ')}
                  </p>
                </div>
              </div>
            )}

            {Object.keys(errors).some(
              (k) => k !== 'stock.availability' && k !== 'submit.server'
            ) && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-900"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Please review the highlighted fields below</p>
                  <p className="mt-0.5 text-rose-700">
                    Complete all required contact, shipping address, and demo payment details to place your order.
                  </p>
                </div>
              </div>
            )}

            {/* Step 1 — Contact Information */}
            <section
              aria-labelledby="checkout-step-1"
              className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-7 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-gray-100 pb-3.5">
                <h2
                  id="checkout-step-1"
                  className="font-display font-extrabold text-lg text-gray-950"
                >
                  01. Contact Information
                </h2>
                <span className="text-xs text-gray-500">Order confirmation &amp; tracking</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="field-contact.email"
                    className="block text-xs font-semibold text-gray-800 mb-1.5"
                  >
                    Email Address <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="field-contact.email"
                    type="email"
                    autoComplete="email"
                    value={draft.contact.email}
                    onChange={(e) => updateContact('email', e.target.value)}
                    placeholder="you@example.com"
                    className={inputBaseClass('contact.email')}
                  />
                  {errors['contact.email'] && (
                    <p className="text-xs text-rose-600 mt-1">{errors['contact.email']}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="field-contact.firstName"
                    className="block text-xs font-semibold text-gray-800 mb-1.5"
                  >
                    First Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="field-contact.firstName"
                    type="text"
                    autoComplete="given-name"
                    value={draft.contact.firstName}
                    onChange={(e) => updateContact('firstName', e.target.value)}
                    placeholder="Jordan"
                    className={inputBaseClass('contact.firstName')}
                  />
                  {errors['contact.firstName'] && (
                    <p className="text-xs text-rose-600 mt-1">{errors['contact.firstName']}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="field-contact.lastName"
                    className="block text-xs font-semibold text-gray-800 mb-1.5"
                  >
                    Last Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="field-contact.lastName"
                    type="text"
                    autoComplete="family-name"
                    value={draft.contact.lastName}
                    onChange={(e) => updateContact('lastName', e.target.value)}
                    placeholder="Taylor"
                    className={inputBaseClass('contact.lastName')}
                  />
                  {errors['contact.lastName'] && (
                    <p className="text-xs text-rose-600 mt-1">{errors['contact.lastName']}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="field-contact.phone"
                    className="block text-xs font-semibold text-gray-800 mb-1.5"
                  >
                    Phone Number <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="field-contact.phone"
                    type="tel"
                    autoComplete="tel"
                    value={draft.contact.phone}
                    onChange={(e) => updateContact('phone', e.target.value)}
                    placeholder="(555) 234-5678"
                    className={inputBaseClass('contact.phone')}
                  />
                  {errors['contact.phone'] && (
                    <p className="text-xs text-rose-600 mt-1">{errors['contact.phone']}</p>
                  )}
                </div>
              </div>
            </section>

            {/* Step 2 — Shipping Address */}
            <section
              aria-labelledby="checkout-step-2"
              className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-7 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-gray-100 pb-3.5">
                <h2
                  id="checkout-step-2"
                  className="font-display font-extrabold text-lg text-gray-950"
                >
                  02. Shipping Address
                </h2>
                <span className="text-xs text-gray-500">Where we ship your frames</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
                <div className="sm:col-span-6">
                  <label
                    htmlFor="field-address.country"
                    className="block text-xs font-semibold text-gray-800 mb-1.5"
                  >
                    Country / Region <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="field-address.country"
                    value={draft.address.country}
                    onChange={(e) => updateAddress('country', e.target.value)}
                    className={inputBaseClass('address.country')}
                  >
                    {SHIPPING_COUNTRIES.map((country) => (
                      <option key={country} value={country}>
                        {country}
                      </option>
                    ))}
                  </select>
                  {errors['address.country'] && (
                    <p className="text-xs text-rose-600 mt-1">{errors['address.country']}</p>
                  )}
                </div>

                <div className="sm:col-span-6">
                  <label
                    htmlFor="field-address.street"
                    className="block text-xs font-semibold text-gray-800 mb-1.5"
                  >
                    Street Address <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="field-address.street"
                    type="text"
                    autoComplete="address-line1"
                    value={draft.address.street}
                    onChange={(e) => updateAddress('street', e.target.value)}
                    placeholder="742 Evergreen Terrace"
                    className={inputBaseClass('address.street')}
                  />
                  {errors['address.street'] && (
                    <p className="text-xs text-rose-600 mt-1">{errors['address.street']}</p>
                  )}
                </div>

                <div className="sm:col-span-6">
                  <label
                    htmlFor="field-address.apartment"
                    className="block text-xs font-semibold text-gray-800 mb-1.5"
                  >
                    Apartment, suite, or unit <span className="text-gray-400 font-normal">(optional)</span>
                  </label>
                  <input
                    id="field-address.apartment"
                    type="text"
                    autoComplete="address-line2"
                    value={draft.address.apartment}
                    onChange={(e) => updateAddress('apartment', e.target.value)}
                    placeholder="Apt 4B"
                    className={inputBaseClass('address.apartment')}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="field-address.city"
                    className="block text-xs font-semibold text-gray-800 mb-1.5"
                  >
                    City <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="field-address.city"
                    type="text"
                    autoComplete="address-level2"
                    value={draft.address.city}
                    onChange={(e) => updateAddress('city', e.target.value)}
                    placeholder="San Francisco"
                    className={inputBaseClass('address.city')}
                  />
                  {errors['address.city'] && (
                    <p className="text-xs text-rose-600 mt-1">{errors['address.city']}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="field-address.state"
                    className="block text-xs font-semibold text-gray-800 mb-1.5"
                  >
                    State / Region <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="field-address.state"
                    type="text"
                    autoComplete="address-level1"
                    value={draft.address.state}
                    onChange={(e) => updateAddress('state', e.target.value)}
                    placeholder="CA"
                    className={inputBaseClass('address.state')}
                  />
                  {errors['address.state'] && (
                    <p className="text-xs text-rose-600 mt-1">{errors['address.state']}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="field-address.zipCode"
                    className="block text-xs font-semibold text-gray-800 mb-1.5"
                  >
                    Postal / ZIP Code <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="field-address.zipCode"
                    type="text"
                    autoComplete="postal-code"
                    value={draft.address.zipCode}
                    onChange={(e) => updateAddress('zipCode', e.target.value)}
                    placeholder="94107"
                    className={inputBaseClass('address.zipCode')}
                  />
                  {errors['address.zipCode'] && (
                    <p className="text-xs text-rose-600 mt-1">{errors['address.zipCode']}</p>
                  )}
                </div>
              </div>
            </section>

            {/* Step 3 — Shipping Method */}
            <section
              aria-labelledby="checkout-step-3"
              className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-7 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-gray-100 pb-3.5">
                <h2
                  id="checkout-step-3"
                  className="font-display font-extrabold text-lg text-gray-950"
                >
                  03. Shipping Method
                </h2>
                <span className="text-xs text-gray-500">Custom optical lab dispatch</span>
              </div>

              <div className="space-y-3" role="radiogroup" aria-label="Shipping method">
                {shippingMethods.map((option) => {
                  const isSelected = draft.shippingMethodId === option.id;
                  const price =
                    option.id === 'express'
                      ? option.basePrice
                      : totals.subtotal >= freeShippingThreshold
                      ? 0
                      : option.basePrice;

                  return (
                    <label
                      key={option.id}
                      className={`flex items-start gap-3.5 p-4 rounded-xl border transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#054A50] bg-[#F2F9FA]'
                          : 'border-gray-200 bg-white hover:border-gray-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="shippingMethod"
                        checked={isSelected}
                        onChange={() => updateShippingMethod(option.id)}
                        className="mt-1 accent-[#054A50] w-4 h-4 cursor-pointer"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-gray-950 flex items-center gap-2">
                            <Truck className="w-4 h-4 text-[#054A50] shrink-0" />
                            <span>{option.label}</span>
                          </span>
                          <span className="font-bold text-sm text-gray-950 tabular-nums shrink-0">
                            {price === 0 ? 'FREE' : `$${price.toFixed(2)}`}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-[#054A50] mt-1">
                          {option.eta}
                        </p>
                        <p className="text-xs text-gray-600 mt-0.5">{option.description}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </section>

            {/* Step 4 — Payment (Frontend Demonstration) */}
            <section
              aria-labelledby="checkout-step-4"
              className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-7 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-gray-100 pb-3.5">
                <h2
                  id="checkout-step-4"
                  className="font-display font-extrabold text-lg text-gray-950"
                >
                  04. Payment
                </h2>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-600">
                  <Lock className="w-3.5 h-3.5 text-[#054A50]" />
                  Demo Checkout
                </span>
              </div>

              {/* Explicit Demo Payment Notice */}
              <div className="rounded-xl border border-sky-200 bg-sky-50/80 px-4 py-3 flex items-start gap-2.5 text-xs text-slate-800">
                <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-slate-950">Frontend Payment Demonstration Only</p>
                  <p className="mt-0.5 text-slate-700 leading-relaxed">
                    Do not enter real sensitive financial credentials. No live payment is processed and card numbers are never stored.
                  </p>
                </div>
              </div>

              {/* Payment Method Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="tablist" aria-label="Payment method">
                {PAYMENT_TABS.map((tab) => {
                  const active = paymentMethod === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setPaymentMethod(tab.id);
                        setErrors((prev) => {
                          const next = { ...prev };
                          Object.keys(next)
                            .filter((k) => k.startsWith('payment.'))
                            .forEach((k) => delete next[k]);
                          return next;
                        });
                      }}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#054A50] bg-[#F2F9FA] text-[#054A50]'
                          : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                      }`}
                    >
                      <span className="block text-xs font-bold whitespace-nowrap truncate">
                        {tab.label}
                      </span>
                      <span className="block text-[11px] text-gray-500 mt-0.5 truncate">
                        {tab.sublabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {paymentMethod === 'card' ? (
                <div className="space-y-4 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-[#054A50]" />
                      <span>Card Details (Demo)</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleFillDemoCard}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#054A50] hover:underline cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Use Sample Demo Card</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="field-payment.cardholderName"
                        className="block text-xs font-semibold text-gray-800 mb-1.5"
                      >
                        Cardholder Name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="field-payment.cardholderName"
                        type="text"
                        autoComplete="off"
                        value={cardholderName}
                        onChange={(e) => {
                          setCardholderName(e.target.value);
                          clearError('payment.cardholderName');
                        }}
                        placeholder="Name on card"
                        className={inputBaseClass('payment.cardholderName')}
                      />
                      {errors['payment.cardholderName'] && (
                        <p className="text-xs text-rose-600 mt-1">
                          {errors['payment.cardholderName']}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="field-payment.cardNumber"
                          className="block text-xs font-semibold text-gray-800"
                        >
                          Card Number <span className="text-rose-600">*</span>
                        </label>
                        {cardNumber.replace(/\D/g, '').length > 0 && (
                          <span className="text-[11px] font-bold text-[#054A50]">
                            {detectCardBrand(cardNumber)}
                          </span>
                        )}
                      </div>
                      <input
                        id="field-payment.cardNumber"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={cardNumber}
                        onChange={(e) => {
                          setCardNumber(formatCardNumber(e.target.value));
                          clearError('payment.cardNumber');
                        }}
                        placeholder="4242 4242 4242 4242"
                        className={`${inputBaseClass('payment.cardNumber')} tabular-nums`}
                      />
                      {errors['payment.cardNumber'] && (
                        <p className="text-xs text-rose-600 mt-1">
                          {errors['payment.cardNumber']}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="field-payment.cardExpiry"
                        className="block text-xs font-semibold text-gray-800 mb-1.5"
                      >
                        Expiry Date (MM/YY) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="field-payment.cardExpiry"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={cardExpiry}
                        onChange={(e) => {
                          setCardExpiry(formatCardExpiry(e.target.value));
                          clearError('payment.cardExpiry');
                        }}
                        placeholder="12/28"
                        className={`${inputBaseClass('payment.cardExpiry')} tabular-nums`}
                      />
                      {errors['payment.cardExpiry'] && (
                        <p className="text-xs text-rose-600 mt-1">
                          {errors['payment.cardExpiry']}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="field-payment.cardCvv"
                        className="block text-xs font-semibold text-gray-800 mb-1.5"
                      >
                        Security Code (CVV) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="field-payment.cardCvv"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        autoComplete="off"
                        value={cardCvv}
                        onChange={(e) => {
                          setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4));
                          clearError('payment.cardCvv');
                        }}
                        placeholder="424"
                        className={`${inputBaseClass('payment.cardCvv')} tabular-nums`}
                      />
                      {errors['payment.cardCvv'] && (
                        <p className="text-xs text-rose-600 mt-1">
                          {errors['payment.cardCvv']}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-gray-200 bg-[#F8FAFB] p-4 space-y-3">
                  <div className="flex items-start gap-2.5 text-xs text-gray-700">
                    <CheckCircle2 className="w-4 h-4 text-[#054A50] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-gray-950">
                        {paymentMethod === 'paypal'
                          ? 'PayPal Express Demo Authorization'
                          : paymentMethod === 'afterpay'
                          ? `Afterpay 4x Interest-Free Demo ($${(totals.total / 4).toFixed(2)} every 2 weeks)`
                          : 'FSA / HSA Vision Benefit Card Demo'}
                      </p>
                      <p className="mt-1 text-gray-600 leading-relaxed">
                        {paymentMethod === 'fsa'
                          ? 'Prescription eyewear and prescription sunglasses are eligible for FSA/HSA demonstration confirmation.'
                          : 'Clicking Place Order below simulates instant authorization without leaving this demo checkout.'}
                      </p>
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 text-xs font-medium text-gray-800 cursor-pointer pt-1">
                    <input
                      id="field-payment.altConfirm"
                      type="checkbox"
                      checked={altPaymentConfirmed}
                      onChange={(e) => {
                        setAltPaymentConfirmed(e.target.checked);
                        clearError('payment.altConfirm');
                      }}
                      className="w-4 h-4 accent-[#054A50] cursor-pointer"
                    />
                    <span>I confirm this demonstration payment option for order preview.</span>
                  </label>
                  {errors['payment.altConfirm'] && (
                    <p className="text-xs text-rose-600">{errors['payment.altConfirm']}</p>
                  )}
                </div>
              )}
            </section>

            {/* Primary Mobile / Bottom Place Order CTA */}
            <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="text-xs text-gray-500">Order Total (Demo)</p>
                <p className="font-display font-extrabold text-2xl text-gray-950 tabular-nums">
                  ${totals.total.toFixed(2)}
                </p>
              </div>
              <button
                type="submit"
                disabled={isSubmitting || !stockValidation.valid}
                className="w-full sm:w-auto px-8 py-3.5 rounded-full bg-[#054A50] text-white text-sm font-bold hover:bg-[#03373C] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                {isSubmitting ? 'Placing Demo Order...' : 'Place Order'}
              </button>
            </div>
          </form>

          {/* Right Column: Persistent Desktop Order Summary */}
          <div className="hidden lg:block lg:col-span-5">
            <CheckoutOrderSummary
              items={cartItems}
              serverLineItems={serverPreview?.items}
              totals={totals}
              promotionSource={serverPreview?.promotionSource ?? null}
              appliedPromotionTitle={serverPreview?.appliedPromotionTitle ?? null}
              appliedPromotionScope={serverPreview?.appliedPromotionScope ?? null}
              shippingMethodId={draft.shippingMethodId}
              externalPromoFeedback={externalPromoFeedback}
              onApplyPromoCode={(nextCode, rule) => {
                setExternalPromoFeedback(null);
                setPromoCode(nextCode, rule);
              }}
              formId="lumen-checkout-form"
              isSubmitting={isSubmitting || !stockValidation.valid}
              variant="desktop"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
