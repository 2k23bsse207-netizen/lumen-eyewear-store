export type FrameShape =
  | 'square'
  | 'rectangle'
  | 'round'
  | 'cat-eye'
  | 'oval'
  | 'aviator'
  | 'browline'
  | 'geometric';

export type LensTintType =
  | 'clear'
  | 'sun-green'
  | 'bluelight'
  | 'sport-iridium'
  | 'transition-amber'
  | 'rose-tint';

export type EyewearImageAngle =
  | 'front'
  | 'angled'
  | 'side'
  | 'model'
  | 'case'
  | 'detail';

export interface ProductImageAsset {
  id: string;
  url: string;
  alt?: string;
  angle?: EyewearImageAngle;
  sortOrder: number;
  width?: number;
  height?: number;
}

export interface FrameSwatch {
  id: string;
  name: string;
  hex: string;
  secondaryHex?: string;
  pattern?: 'solid' | 'tortoise' | 'crystal' | 'two-tone';
  sku?: string;
  priceDelta?: number;
  /** Per-colour stock. Present on every swatch (variant tracking) or absent on all (pooled). */
  stock?: number;
  images?: ProductImageAsset[];
  coverImageId?: string;
  coverImageUrl?: string;
}

export interface FrameSpecifications {
  frameWidthMm?: number;
  lensWidthMm: number;
  bridgeWidthMm: number;
  templeLengthMm: number;
  lensHeightMm?: number;
  weightGrams?: number;
  sizeLabel: 'Narrow' | 'Medium' | 'Wide';
  material: string;
  rimType?: string;
  nosePads?: string;
  springHinges?: boolean;
  pdRange?: string;
}

export interface EyewearProduct {
  id: string;
  slug: string;
  sku: string;
  name: string;
  brandLine: string;
  price: number;
  originalPrice?: number;
  rating: number;
  reviewCount: string;
  badge?: string;
  deliveryNote: string;
  shape: FrameShape;
  lensType?: LensTintType;
  categoryTags: string[];
  swatches: FrameSwatch[];
  description: string;
  features: string[];
  specifications: FrameSpecifications;
  stock?: number;
  status?: 'active' | 'inactive';
  imageUrl?: string;
  coverImageId?: string;
  galleryImages?: ProductImageAsset[];
}

export interface EyeRxValues {
  sph: string;
  cyl: string;
  axis: string;
  add: string;
}

export type PrescriptionMethod = 'manual' | 'upload' | 'later' | 'non-rx';

export interface PrescriptionData {
  method: PrescriptionMethod;
  od: EyeRxValues;
  os: EyeRxValues;
  pdMode: 'single' | 'dual';
  pdSingle: string;
  pdRight: string;
  pdLeft: string;
  uploadedFileName?: string;
  uploadedFileSize?: string;
  uploadedFileBytes?: number;
  uploadedFileType?: string;
  uploadedFileStored?: boolean;
  clinicName?: string;
}

export type LensUsageId =
  | 'single-vision'
  | 'progressive-premium'
  | 'progressive-standard'
  | 'progressive-mid'
  | 'progressive-near'
  | 'readers'
  | 'bifocal'
  | 'non-prescription';

export type LensTypeId =
  | 'clear'
  | 'bluelight'
  | 'transitions'
  | 'sunglasses'
  | 'id-guard'
  | 'night-driving'
  | 'fl-41';

export type LensIndexId =
  | '1.57-standard'
  | '1.59-poly'
  | '1.61-high'
  | '1.67-ultra';

export type CoatingId =
  | 'standard-uv'
  | 'ar-hydrophobic'
  | 'oleophobic-anti-fog'
  | 'id-guard-ar';

export interface EngravingConfig {
  insideEnabled: boolean;
  insideText: string;
  outsideEnabled: boolean;
  outsideText: string;
  outsideColor: string;
  outsideFont: 'Arial' | 'Times' | 'Script' | 'Calligraphy';
}

export interface LensCustomizationSummary {
  configKey: string;
  usageId: LensUsageId;
  usageLabel: string;
  prescriptionSummary: string;
  prescriptionData?: PrescriptionData;
  lensTypeId?: LensTypeId;
  lensTypeLabel: string;
  lensIndexId?: LensIndexId;
  lensIndexLabel: string;
  coatingId?: CoatingId;
  coatingLabel: string;
  isPolarized?: boolean;
  insideEngraving?: boolean;
  outsideEngraving?: boolean;
  extraAddOnIds?: string[];
  enhancementsSummary: string[];
  breakdown: { label: string; price: number }[];
}

export interface CartItem {
  lineId?: string;
  product: EyewearProduct;
  swatch: FrameSwatch;
  quantity: number;
  lensOption: string;
  unitPrice?: number;
  customization?: LensCustomizationSummary;
}

export interface FrameShapeItem {
  id: FrameShape;
  label: string;
  defaultSwatch: FrameSwatch;
}

export interface PromoCardItem {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  bgColor: string;
  textColor: 'light' | 'dark';
  imageUrl?: string;
  graphicTheme?: 'holiday-sparkle' | 'crimson-drop' | 'sage-classic' | 'blue-defense';
  badgeIcon?: 'night' | 'uv' | 'bluelight';
  filterTag: string;
  collectionSlug: string;
}

export interface FaceShapeItem {
  id: string;
  label: string;
  shapeKind: 'round' | 'heart' | 'diamond' | 'oval' | 'square';
  bgColor: string;
  skinTone: string;
  hairColor: string;
  hairStyle: 'waves' | 'bob' | 'short' | 'long' | 'curly';
  frameShape: FrameShape;
  frameColor: string;
}

export interface LifeCategoryItem {
  id: string;
  label: string;
  shape: FrameShape;
  lensType: LensTintType;
  frameColor: string;
  filterTag: string;
  collectionSlug: string;
}

export interface NavCategory {
  id: string;
  label: string;
  highlight?: boolean;
  isDeal?: boolean;
  filterTag: string;
  collectionSlug?: string;
}

export interface QuickFilterChip {
  id: string;
  label: string;
  collectionSlug: string;
  iconName:
    | 'tag'
    | 'sparkles'
    | 'award'
    | 'leaf'
    | 'zap'
    | 'maximize'
    | 'flame'
    | 'glasses'
    | 'gem'
    | 'percent';
}

export type ReviewFitRating = 'Tight' | 'True to Size' | 'Loose';
export type ReviewQualityRating = 'Low' | 'Average' | 'High';

export interface ProductReview {
  id: string;
  productId: string;
  userId?: string | null;
  author: string;
  date: string;
  rating: 1 | 2 | 3 | 4 | 5;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  fit?: ReviewFitRating;
  quality?: ReviewQualityRating;
  helpfulCount: number;
}

export interface CollectionDefinition {
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  promoBadge?: string;
  bannerBg: string;
  bannerTextColor?: 'light' | 'dark';
  bannerImageUrl?: string;
  subLinks?: { label: string; slug: string }[];
  onlyDiscounted?: boolean;
  requiredTags?: string[];
  shapeFilter?: FrameShape;
  maxPrice?: number;
  lensTypes?: LensTintType[];
}

export type ShippingMethodId = 'standard' | 'express';

export type PaymentMethodType = 'card' | 'paypal' | 'afterpay' | 'fsa';

export interface CheckoutContactInfo {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
}

export interface CheckoutShippingAddress {
  country: string;
  street: string;
  apartment: string;
  city: string;
  state: string;
  zipCode: string;
}

export interface CheckoutDraft {
  contact: CheckoutContactInfo;
  address: CheckoutShippingAddress;
  shippingMethodId: ShippingMethodId;
}

export type OrderStatusLabel =
  | 'Confirmed (Demo)'
  | 'Processing Optical Lab (Demo)'
  | 'Shipped (Demo)'
  | 'Delivered (Demo)'
  | 'Cancelled (Demo)';

export type OrderPaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export interface OrderStatusHistoryEntry {
  status: OrderStatusLabel;
  timestamp: string;
  note?: string;
}

export interface CompletedOrder {
  orderNumber: string;
  userId?: string | null;
  placedAt: string;
  status?: OrderStatusLabel;
  paymentStatus?: OrderPaymentStatus;
  statusHistory?: OrderStatusHistoryEntry[];
  items: CartItem[];
  contact: CheckoutContactInfo;
  address: CheckoutShippingAddress;
  shippingMethod: {
    id: ShippingMethodId;
    label: string;
    eta: string;
    price: number;
  };
  paymentSummary: {
    method: PaymentMethodType;
    label: string;
    cardLast4?: string;
    cardBrand?: string;
  };
  pricing: {
    subtotal: number;
    promoCode: string | null;
    discountAmount: number;
    shippingCost: number;
    total: number;
  };
}

export interface DemoUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  preferredPd?: string;
  memberSince: string;
}

export interface SavedAddress {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  country: string;
  street: string;
  apartment: string;
  city: string;
  state: string;
  zipCode: string;
  isDefault: boolean;
}

export interface CustomerAccountSettings {
  communication: {
    marketingEmails: boolean;
    orderUpdates: boolean;
    promotionalNotifications: boolean;
  };
  preferences: {
    currency: 'USD' | 'CAD' | 'EUR' | 'GBP';
    language: 'English (US)' | 'English (UK)' | 'French' | 'Spanish';
  };
}

export interface DemoAccountSession {
  isAuthenticated: boolean;
  user: DemoUser | null;
  addressesByUserId: Record<string, SavedAddress[]>;
  settingsByUserId: Record<string, CustomerAccountSettings>;
  registeredProfiles: DemoUser[];
  // Legacy migration field
  addresses?: SavedAddress[];
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  roleTitle: string;
}

export interface AdminSession {
  isAuthenticated: boolean;
  admin: AdminUser | null;
}
