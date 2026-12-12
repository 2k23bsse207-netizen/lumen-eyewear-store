import {
  FaceShapeItem,
  FrameShapeItem,
  LifeCategoryItem,
  NavCategory,
  PromoCardItem,
  QuickFilterChip,
} from '../types/eyewear';
export { HOLIDAY_BEST_SELLERS, TRENDING_NOW_PRODUCTS, ALL_PRODUCTS } from '../lib/data';

export const HERO_IMAGE_URL = '/src/assets/images/hero_friends_family_eyewear_1797063695202.jpg';
export const MENS_PROMO_IMAGE_URL = '/src/assets/images/promo_mens_fall_winter_1797063692400.jpg';
export const WOMENS_PROMO_IMAGE_URL = '/src/assets/images/promo_womens_fall_winter_1797063693109.jpg';
export const BLING_PROMO_IMAGE_URL = '/src/assets/images/promo_bling_collection_1797063694466.jpg';
export const NIGHT_DRIVING_IMAGE_URL = '/src/assets/images/promo_night_driving_1797063693799.jpg';
export const ALL_IN_ONE_SUN_IMAGE_URL = '/src/assets/images/promo_all_in_one_sun_1797063695187.jpg';

export const PRIMARY_NAV_CATEGORIES: NavCategory[] = [
  { id: 'eyeglasses', label: 'Eyeglasses', filterTag: 'eyeglasses', collectionSlug: 'eyeglasses' },
  { id: 'sunglasses', label: 'Sunglasses', filterTag: 'sunglasses', collectionSlug: 'sunglasses' },
  { id: 'lenses', label: 'Lenses', filterTag: 'lenses', collectionSlug: 'lenses' },
  { id: 'sports', label: 'Sports', filterTag: 'sports', collectionSlug: 'sports' },
  { id: 'collabs', label: 'Collections & Collabs', filterTag: 'collabs', collectionSlug: 'collabs' },
  { id: 'accessories', label: 'Accessories', filterTag: 'accessories', collectionSlug: 'accessories' },
  { id: 'try-on', label: 'Virtual Try-On', highlight: true, filterTag: 'try-on' },
  { id: 'deals', label: 'Deals', isDeal: true, filterTag: 'on-sale', collectionSlug: 'on-sale' },
];

export const QUICK_FILTER_CHIPS: QuickFilterChip[] = [
  { id: 'under-30', label: 'Under $30', collectionSlug: 'under-30', iconName: 'tag' },
  { id: 'collabs', label: 'Brand Collabs', collectionSlug: 'collabs', iconName: 'sparkles' },
  { id: 'best-sellers', label: 'Best Sellers', collectionSlug: 'holiday-best-sellers', iconName: 'award' },
  { id: 'eco-friendly', label: 'Eco-friendly', collectionSlug: 'eco-friendly', iconName: 'leaf' },
  { id: 'new-arrivals', label: 'New Arrivals', collectionSlug: 'new-arrivals', iconName: 'zap' },
  { id: 'oversized', label: 'Oversized', collectionSlug: 'oversized', iconName: 'maximize' },
  { id: 'trendy-bold', label: 'Trendy & Bold', collectionSlug: 'trendy-bold', iconName: 'flame' },
  { id: 'cat-eye', label: 'Cat-Eye', collectionSlug: 'cat-eye', iconName: 'glasses' },
  { id: 'premium', label: 'Premium', collectionSlug: 'premium', iconName: 'gem' },
  { id: 'on-sale', label: 'On Sale', collectionSlug: 'on-sale', iconName: 'percent' },
];

export const FRAME_SHAPES: FrameShapeItem[] = [
  {
    id: 'square',
    label: 'SQUARE',
    defaultSwatch: { id: 'sq-tort', name: 'Warm Tortoise', hex: '#7C4A21', secondaryHex: '#C68B45', pattern: 'tortoise' },
  },
  {
    id: 'rectangle',
    label: 'RECTANGLE',
    defaultSwatch: { id: 'rect-blk', name: 'Matte Obsidian', hex: '#1F2937', pattern: 'solid' },
  },
  {
    id: 'round',
    label: 'ROUND',
    defaultSwatch: { id: 'rnd-crys', name: 'Rose Crystal', hex: '#E6D3D1', secondaryHex: '#B8897E', pattern: 'crystal' },
  },
  {
    id: 'cat-eye',
    label: 'CAT-EYE',
    defaultSwatch: { id: 'cat-burg', name: 'Burgundy & Gold', hex: '#631D2B', secondaryHex: '#C9A461', pattern: 'two-tone' },
  },
  {
    id: 'oval',
    label: 'OVAL',
    defaultSwatch: { id: 'ov-tort', name: 'Espresso Tortoise', hex: '#4B2E1E', secondaryHex: '#9A6B3F', pattern: 'tortoise' },
  },
  {
    id: 'aviator',
    label: 'AVIATOR',
    defaultSwatch: { id: 'av-gold', name: 'Brushed Amber Gold', hex: '#9A6324', secondaryHex: '#E0B973', pattern: 'two-tone' },
  },
];

export const SEASONAL_PROMO_CARDS: PromoCardItem[] = [
  {
    id: 'tis-the-season',
    title: "'TIS THE SEASON",
    subtitle: 'Frames for every festive side of you.',
    ctaLabel: 'Shop now',
    bgColor: '#5D1A22',
    textColor: 'light',
    graphicTheme: 'holiday-sparkle',
    filterTag: 'best-sellers',
    collectionSlug: 'tis-the-season',
  },
  {
    id: 'mens-fall-winter',
    title: "MEN'S FALL/WINTER 2026",
    subtitle: 'Elevated classics built for the season.',
    ctaLabel: "Shop men's",
    bgColor: '#0B4950',
    textColor: 'light',
    imageUrl: MENS_PROMO_IMAGE_URL,
    filterTag: 'eyeglasses',
    collectionSlug: 'mens-fall-winter',
  },
  {
    id: 'new-frames',
    title: 'NEW FRAMES',
    subtitle: 'Fresh silhouettes & limited-edition acetates.',
    ctaLabel: 'Explore arrivals',
    bgColor: '#98111D',
    textColor: 'light',
    graphicTheme: 'crimson-drop',
    filterTag: 'new-arrivals',
    collectionSlug: 'new-frames',
  },
];

export const SPOTLIGHT_PROMO_CARDS: PromoCardItem[] = [
  {
    id: 'bling-collection',
    title: 'BLING COLLECTION',
    subtitle: 'Glitz and glam for your evening frames.',
    ctaLabel: 'Shop now',
    bgColor: '#690C19',
    textColor: 'light',
    imageUrl: BLING_PROMO_IMAGE_URL,
    filterTag: 'trendy-bold',
    collectionSlug: 'bling-collection',
  },
  {
    id: 'womens-fall-winter',
    title: "WOMEN'S FALL/WINTER 2026",
    subtitle: 'All the trends, tailored to every mood.',
    ctaLabel: "Shop women's",
    bgColor: '#0A444A',
    textColor: 'light',
    imageUrl: WOMENS_PROMO_IMAGE_URL,
    filterTag: 'cat-eye',
    collectionSlug: 'womens-fall-winter',
  },
  {
    id: 'classic-reimagined',
    title: 'CLASSIC REIMAGINED',
    subtitle: 'Timeless optical craft with featherlight fit.',
    ctaLabel: 'Shop classics',
    bgColor: '#485241',
    textColor: 'light',
    graphicTheme: 'sage-classic',
    filterTag: 'eco-friendly',
    collectionSlug: 'classic-reimagined',
  },
];

export const DEFENSE_CARDS: PromoCardItem[] = [
  {
    id: 'night-driving',
    title: 'NIGHT DRIVING CLARITY',
    subtitle: 'Reduce headlight glare for sharper vision after dark.',
    ctaLabel: 'Shop now',
    bgColor: '#1E293B',
    textColor: 'light',
    imageUrl: NIGHT_DRIVING_IMAGE_URL,
    badgeIcon: 'night',
    filterTag: 'lenses',
    collectionSlug: 'night-driving',
  },
  {
    id: 'all-in-one',
    title: 'ALL-IN-ONE PROTECTION',
    subtitle: 'Seamless indoor-to-outdoor Transitions® & UV defense.',
    ctaLabel: 'Shop now',
    bgColor: '#0B4950',
    textColor: 'light',
    imageUrl: ALL_IN_ONE_SUN_IMAGE_URL,
    badgeIcon: 'uv',
    filterTag: 'sunglasses',
    collectionSlug: 'all-in-one',
  },
  {
    id: 'blue-defense',
    title: 'BLUE LIGHT DEFENSE',
    subtitle: 'Filter digital screen glare for all-day eye comfort.',
    ctaLabel: 'Shop now',
    bgColor: '#253D47',
    textColor: 'light',
    graphicTheme: 'blue-defense',
    badgeIcon: 'bluelight',
    filterTag: 'bluelight',
    collectionSlug: 'blue-defense',
  },
];

export const FACE_SHAPES: FaceShapeItem[] = [
  {
    id: 'face-round',
    label: 'ROUND',
    shapeKind: 'round',
    bgColor: '#F6B8C4',
    skinTone: '#C68B66',
    hairColor: '#261C18',
    hairStyle: 'waves',
    frameShape: 'square',
    frameColor: '#2E1E16',
  },
  {
    id: 'face-heart',
    label: 'HEART',
    shapeKind: 'heart',
    bgColor: '#F5D52A',
    skinTone: '#E8BC9F',
    hairColor: '#8B7D75',
    hairStyle: 'bob',
    frameShape: 'round',
    frameColor: '#6D4B34',
  },
  {
    id: 'face-diamond',
    label: 'DIAMOND',
    shapeKind: 'diamond',
    bgColor: '#F26659',
    skinTone: '#F0CBB0',
    hairColor: '#1C1B20',
    hairStyle: 'short',
    frameShape: 'cat-eye',
    frameColor: '#8A303E',
  },
  {
    id: 'face-oval',
    label: 'OVAL',
    shapeKind: 'oval',
    bgColor: '#E8851C',
    skinTone: '#F1C6AB',
    hairColor: '#7A4E2D',
    hairStyle: 'long',
    frameShape: 'aviator',
    frameColor: '#9C6D34',
  },
  {
    id: 'face-square',
    label: 'SQUARE',
    shapeKind: 'square',
    bgColor: '#0A565D',
    skinTone: '#D49E7A',
    hairColor: '#3B281E',
    hairStyle: 'curly',
    frameShape: 'oval',
    frameColor: '#1F2937',
  },
];

export const LIFE_CATEGORIES: LifeCategoryItem[] = [
  { id: 'life-eyeglasses', label: 'EYEGLASSES', shape: 'round', lensType: 'clear', frameColor: '#52301C', filterTag: 'eyeglasses', collectionSlug: 'eyeglasses' },
  { id: 'life-sunglasses', label: 'SUNGLASSES', shape: 'aviator', lensType: 'sun-green', frameColor: '#1F2937', filterTag: 'sunglasses', collectionSlug: 'sunglasses' },
  { id: 'life-bluelight', label: 'BLUELIGHT', shape: 'rectangle', lensType: 'bluelight', frameColor: '#18181B', filterTag: 'lenses', collectionSlug: 'bluelight' },
  { id: 'life-sports', label: 'SPORTS', shape: 'geometric', lensType: 'sport-iridium', frameColor: '#1E3A8A', filterTag: 'sports', collectionSlug: 'sports' },
  { id: 'life-transitions', label: 'TRANSITIONS®', shape: 'square', lensType: 'transition-amber', frameColor: '#27272A', filterTag: 'lenses', collectionSlug: 'all-in-one' },
  { id: 'life-eyesolenz', label: 'EYESOLENZ™', shape: 'cat-eye', lensType: 'rose-tint', frameColor: '#6D283A', filterTag: 'sunglasses', collectionSlug: 'sunglasses' },
];

export const PRICE_TIERS = [
  { id: 'under-10', label: 'Under $10', maxPrice: 10 },
  { id: 'under-20', label: 'Under $20', maxPrice: 20 },
  { id: 'under-30', label: 'Under $30', maxPrice: 30 },
  { id: 'all-frames', label: 'All Frames', maxPrice: 999 },
];

export const FOOTER_COLUMNS = [
  {
    title: 'SHOP ALL',
    links: [
      'Eyeglasses',
      'Sunglasses',
      "Women's Glasses",
      "Men's Glasses",
      "Kids' Glasses",
      'Prescription Sunglasses',
      'Blue Light Glasses',
      'Sports Glasses',
      'Gift Cards',
    ],
  },
  {
    title: 'SHOP BY STYLE',
    links: [
      'Round Glasses',
      'Square Glasses',
      'Cat-Eye Glasses',
      'Aviator Glasses',
      'Browline Glasses',
      'Oversized Frames',
      'Rimless Glasses',
      'Clear Frames',
      'Tortoiseshell',
    ],
  },
  {
    title: 'TRENDING NOW',
    links: [
      'Holiday Best Sellers',
      'Friends & Family Sale',
      'Fall/Winter 2026',
      'Bling Collection',
      'Eco-Friendly ReMakes',
    ],
  },
  {
    title: 'ABOUT',
    links: [
      'Our Story',
      'Why Zenni',
      'Zenni Gives',
      'Careers',
      'Press & Media',
      'Optical Blog',
      'Customer Reviews',
      'Sustainability',
      'Affiliate Program',
    ],
  },
  {
    title: 'ADDITIONAL SERVICES',
    links: [
      'FSA & HSA Dollars',
      'Insurance Guide',
      'Prescription Guide',
      'Pupillary Distance',
      '3D Virtual Try-On',
      'Zenni Rewards',
      'Military & Student Discount',
    ],
  },
  {
    title: 'PROGRAMS',
    links: [
      'Zenni Business',
      'Safety Eyewear',
      'Campus Ambassadors',
      'Refer a Friend',
      'Bulk Orders',
      'Partnered Eyewear',
    ],
  },
];
