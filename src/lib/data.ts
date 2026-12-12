import {
  CollectionDefinition,
  EyewearProduct,
  ProductReview,
} from '../types/eyewear';

export const HOLIDAY_BEST_SELLERS: EyewearProduct[] = [
  {
    id: 'prod-1124125',
    slug: 'marseille-round',
    sku: '1124125',
    name: 'Marseille Round',
    brandLine: 'Zenni Classics',
    price: 25.95,
    originalPrice: 32.95,
    rating: 4.8,
    reviewCount: '2.4k',
    badge: 'BEST SELLER',
    deliveryNote: 'Next-day lenses available',
    shape: 'round',
    categoryTags: ['best-sellers', 'under-30', 'eyeglasses', 'round', 'on-sale'],
    swatches: [
      { id: 'c1', name: 'Classic Tortoise', hex: '#6F411E', secondaryHex: '#B87C44', pattern: 'tortoise' },
      { id: 'c2', name: 'Jet Black', hex: '#18181B', pattern: 'solid' },
      { id: 'c3', name: 'Champagne Crystal', hex: '#E5DDD5', pattern: 'crystal' },
    ],
    description:
      'Hand-finished from lightweight cellulose acetate, the Marseille Round pairs vintage keyhole-bridge charm with modern everyday balance. Subtle temple bevels and calibrated nose pads keep this silhouette comfortable from morning commute to late evening.',
    features: [
      'Hand-polished optical acetate frame with wire-core temples',
      'Sculpted keyhole nose bridge for even weight distribution',
      'Prescription ready for single-vision, progressives, and Blokz® blue light',
      'Includes protective hard case and microfiber cleaning cloth',
    ],
    specifications: {
      frameWidthMm: 136,
      lensWidthMm: 49,
      bridgeWidthMm: 20,
      templeLengthMm: 145,
      lensHeightMm: 44,
      weightGrams: 18,
      sizeLabel: 'Medium',
      material: 'Acetate',
      rimType: 'Full Rim',
      nosePads: 'Integrated Saddle Bridge',
      springHinges: false,
      pdRange: '57–74 mm',
    },
  },
  {
    id: 'prod-2034125',
    slug: 'benson-square',
    sku: '2034125',
    name: 'Benson Square',
    brandLine: 'Zenni Studio',
    price: 29.95,
    originalPrice: 36.95,
    rating: 4.9,
    reviewCount: '1.8k',
    badge: 'BEST SELLER',
    deliveryNote: 'Next-day lenses available',
    shape: 'square',
    categoryTags: ['best-sellers', 'under-30', 'eyeglasses', 'square', 'eco-friendly', 'on-sale'],
    swatches: [
      { id: 'c1', name: 'Caramel Tortoise', hex: '#8A5A2B', secondaryHex: '#D4A86A', pattern: 'tortoise' },
      { id: 'c2', name: 'Slate Navy', hex: '#1E3A5F', pattern: 'solid' },
      { id: 'c3', name: 'Clear Amber', hex: '#DFC7A7', pattern: 'crystal' },
    ],
    description:
      'Architectural angles meet effortless wearability in the Benson Square. Crafted with bio-based acetate and reinforced stainless-steel barrel hinges, it brings crisp definition to round and oval face shapes without feeling heavy.',
    features: [
      'Sustainably sourced bio-acetate construction',
      '5-barrel stainless steel hinges for lasting alignment',
      'Compatible with high-index 1.67 lenses and Transitions® Gen S',
      'Includes protective hard case and microfiber cloth',
    ],
    specifications: {
      frameWidthMm: 140,
      lensWidthMm: 52,
      bridgeWidthMm: 18,
      templeLengthMm: 145,
      lensHeightMm: 42,
      weightGrams: 21,
      sizeLabel: 'Medium',
      material: 'Bio-Acetate',
      rimType: 'Full Rim',
      nosePads: 'Integrated Saddle Bridge',
      springHinges: true,
      pdRange: '59–76 mm',
    },
  },
  {
    id: 'prod-4451218',
    slug: 'lumina-cat-eye',
    sku: '4451218',
    name: 'Lumina Cat-Eye',
    brandLine: 'Zenni Muse',
    price: 27.95,
    originalPrice: 34.95,
    rating: 4.7,
    reviewCount: '940',
    badge: 'BEST SELLER',
    deliveryNote: 'Free shipping eligible',
    shape: 'cat-eye',
    categoryTags: ['best-sellers', 'under-30', 'eyeglasses', 'cat-eye', 'on-sale', 'womens-fall-winter'],
    swatches: [
      { id: 'c1', name: 'Berry Ombre', hex: '#7A2E3F', secondaryHex: '#E4BAC3', pattern: 'two-tone' },
      { id: 'c2', name: 'Midnight Black', hex: '#141416', pattern: 'solid' },
      { id: 'c3', name: 'Soft Sage', hex: '#7E9689', pattern: 'crystal' },
    ],
    description:
      'An expressive, softly upswept silhouette designed to brighten the browline. The Lumina Cat-Eye features a translucent two-tone fade along the lower rim, catching natural light while maintaining a refined optical profile.',
    features: [
      'Gradient dual-laminate acetate finish',
      'Featherweight tapered temple tips for all-day ear comfort',
      'Ideal for reading, office work, and polarized sun tinting',
      'Includes Zenni hard shell case and lens cloth',
    ],
    specifications: {
      frameWidthMm: 135,
      lensWidthMm: 51,
      bridgeWidthMm: 17,
      templeLengthMm: 142,
      lensHeightMm: 41,
      weightGrams: 17,
      sizeLabel: 'Medium',
      material: 'TR90 / Acetate',
      rimType: 'Full Rim',
      nosePads: 'Integrated Sculpted Fit',
      springHinges: false,
      pdRange: '56–72 mm',
    },
  },
  {
    id: 'prod-7810221',
    slug: 'solstice-keyhole',
    sku: '7810221',
    name: 'Solstice Keyhole',
    brandLine: 'Zenni Heritage',
    price: 32.95,
    originalPrice: 39.95,
    rating: 4.9,
    reviewCount: '3.1k',
    badge: 'BEST SELLER',
    deliveryNote: 'Next-day lenses available',
    shape: 'round',
    categoryTags: ['best-sellers', 'eyeglasses', 'round', 'trendy-bold', 'on-sale', 'classic-reimagined'],
    swatches: [
      { id: 'c1', name: 'Honey Amber', hex: '#B46924', secondaryHex: '#E0A35C', pattern: 'crystal' },
      { id: 'c2', name: 'Chestnut Tortoise', hex: '#5C3317', secondaryHex: '#A66E3E', pattern: 'tortoise' },
      { id: 'c3', name: 'Forest Green', hex: '#264E46', pattern: 'solid' },
    ],
    description:
      'Inspired by mid-century literary frames, the Solstice Keyhole blends a rich honey-amber sheen with subtle metallic pin rivets at the endpieces. Built for daily versatility with generous vertical lens height for progressive prescriptions.',
    features: [
      'Classic pin-rivet endpiece accents with internal steel core',
      'Deep lens aperture ideal for progressive and bifocal lenses',
      'Flexible spring hinges adapt comfortably to varied head widths',
      'Includes protective case and microfiber pouch',
    ],
    specifications: {
      frameWidthMm: 139,
      lensWidthMm: 50,
      bridgeWidthMm: 21,
      templeLengthMm: 146,
      lensHeightMm: 45,
      weightGrams: 20,
      sizeLabel: 'Medium',
      material: 'Italian Acetate',
      rimType: 'Full Rim',
      nosePads: 'Keyhole Bridge',
      springHinges: true,
      pdRange: '58–75 mm',
    },
  },
  {
    id: 'prod-3091121',
    slug: 'mercer-rectangle',
    sku: '3091121',
    name: 'Mercer Rectangle',
    brandLine: 'Zenni Everyday',
    price: 19.95,
    rating: 4.8,
    reviewCount: '1.5k',
    badge: 'BEST SELLER',
    deliveryNote: 'Under $20 favorite',
    shape: 'rectangle',
    categoryTags: ['best-sellers', 'under-20', 'under-30', 'eyeglasses', 'rectangle', 'mens-fall-winter'],
    swatches: [
      { id: 'c1', name: 'Espresso Black', hex: '#23201E', pattern: 'solid' },
      { id: 'c2', name: 'Teal Tortoise', hex: '#144B52', secondaryHex: '#599299', pattern: 'tortoise' },
    ],
    description:
      'Clean, sharp, and endlessly practical, the Mercer Rectangle delivers crisp minimalist tailoring at an everyday price. Its slim profile sits close to the face for distortion-free peripheral clarity.',
    features: [
      'Ultra-lightweight TR90 polymer resists bending and impact',
      'Low-profile rectangular lenses minimize edge thickness',
      'Anti-slip temple interior texture for active days',
      'Includes protective hard case and microfiber cloth',
    ],
    specifications: {
      frameWidthMm: 138,
      lensWidthMm: 53,
      bridgeWidthMm: 17,
      templeLengthMm: 144,
      lensHeightMm: 35,
      weightGrams: 14,
      sizeLabel: 'Medium',
      material: 'TR90 Polymer',
      rimType: 'Full Rim',
      nosePads: 'Integrated Saddle Bridge',
      springHinges: true,
      pdRange: '58–75 mm',
    },
  },
];

export const TRENDING_NOW_PRODUCTS: EyewearProduct[] = [
  {
    id: 'trend-662011',
    slug: 'aurelia-oval',
    sku: '662011',
    name: 'Aurelia Oval',
    brandLine: 'Zenni Atelier',
    price: 35.95,
    rating: 4.9,
    reviewCount: '620',
    badge: 'NEW',
    deliveryNote: 'Next-day lenses available',
    shape: 'oval',
    categoryTags: ['new-arrivals', 'eyeglasses', 'oval', 'premium', 'bling-collection', 'womens-fall-winter'],
    swatches: [
      { id: 't1', name: 'Blush Rose', hex: '#C68C8E', pattern: 'crystal' },
      { id: 't2', name: 'Champagne Gold', hex: '#C5A059', pattern: 'solid' },
      { id: 't3', name: 'Ink Black', hex: '#18181B', pattern: 'solid' },
    ],
    description:
      'Delicate proportions and jewel-toned transparency define the Aurelia Oval. Designed in our Atelier studio, it softens angular jawlines with an effortless 90s-inspired silhouette that feels weightless on the bridge.',
    features: [
      'Slim-profile optical acetate with luminous finish',
      'Balanced oval curve complements square and diamond faces',
      'Available with custom pastel fashion tints and anti-reflective coating',
      'Includes Zenni Atelier case and suede-feel cloth',
    ],
    specifications: {
      frameWidthMm: 133,
      lensWidthMm: 49,
      bridgeWidthMm: 19,
      templeLengthMm: 140,
      lensHeightMm: 37,
      weightGrams: 15,
      sizeLabel: 'Narrow',
      material: 'Acetate',
      rimType: 'Full Rim',
      nosePads: 'Integrated Saddle Bridge',
      springHinges: false,
      pdRange: '54–69 mm',
    },
  },
  {
    id: 'trend-883104',
    slug: 'verona-cat-eye',
    sku: '883104',
    name: 'Verona Cat-Eye',
    brandLine: 'Zenni ReMakes',
    price: 29.95,
    rating: 4.8,
    reviewCount: '1.1k',
    badge: 'TOP RATED',
    deliveryNote: '100% recycled acetate',
    shape: 'cat-eye',
    categoryTags: ['eco-friendly', 'under-30', 'eyeglasses', 'cat-eye', 'classic-reimagined', 'womens-fall-winter'],
    swatches: [
      { id: 't1', name: 'Pine Forest', hex: '#284D47', pattern: 'solid' },
      { id: 't2', name: 'Warm Tortoise', hex: '#6B3E1B', secondaryHex: '#B67B3E', pattern: 'tortoise' },
      { id: 't3', name: 'Pearl Ivory', hex: '#E4DFD7', pattern: 'crystal' },
    ],
    description:
      'Part of our Zenni ReMakes eco-conscious line, the Verona Cat-Eye pairs sculpted wingtips with 100% post-consumer recycled materials. Rich pine and pearl tones make it a standout everyday statement piece.',
    features: [
      'Crafted from 100% GRS-certified recycled optical resin',
      'Sculpted brow lift frames the eyes naturally',
      'Hypoallergenic finish free from harsh solvents',
      'Includes recycled felt protective pouch',
    ],
    specifications: {
      frameWidthMm: 137,
      lensWidthMm: 52,
      bridgeWidthMm: 18,
      templeLengthMm: 143,
      lensHeightMm: 40,
      weightGrams: 16,
      sizeLabel: 'Medium',
      material: 'Recycled Resin',
      rimType: 'Full Rim',
      nosePads: 'Integrated Saddle Bridge',
      springHinges: true,
      pdRange: '57–73 mm',
    },
  },
  {
    id: 'trend-994210',
    slug: 'crystalline-lift',
    sku: '994210',
    name: 'Crystalline Lift',
    brandLine: 'Zenni Muse',
    price: 24.95,
    rating: 4.7,
    reviewCount: '890',
    badge: 'TOP RATED',
    deliveryNote: 'Blue light ready',
    shape: 'cat-eye',
    categoryTags: ['under-30', 'eyeglasses', 'cat-eye', 'new-arrivals', 'bluelight', 'lenses'],
    swatches: [
      { id: 't1', name: 'Ice Crystal', hex: '#C9D6DF', pattern: 'crystal' },
      { id: 't2', name: 'Rose Quartz', hex: '#DFB6B2', pattern: 'crystal' },
      { id: 't3', name: 'Jet Black', hex: '#1F2937', pattern: 'solid' },
    ],
    description:
      'Sheer translucent rims give the Crystalline Lift a barely-there aesthetic that pairs effortlessly with any wardrobe. Engineered with spring hinges and wide-field lenses for crisp screen-to-street comfort.',
    features: [
      'High-clarity crystal acetate resists yellowing over time',
      'Recommended pairing with Blokz® Blue Light lenses',
      'Lightweight frame geometry eliminates bridge pressure marks',
      'Includes protective hard case and microfiber cloth',
    ],
    specifications: {
      frameWidthMm: 136,
      lensWidthMm: 51,
      bridgeWidthMm: 17,
      templeLengthMm: 142,
      lensHeightMm: 42,
      weightGrams: 16,
      sizeLabel: 'Medium',
      material: 'Crystal Acetate',
      rimType: 'Full Rim',
      nosePads: 'Integrated Saddle Bridge',
      springHinges: true,
      pdRange: '56–72 mm',
    },
  },
  {
    id: 'trend-512088',
    slug: 'modena-oversized',
    sku: '512088',
    name: 'Modena Oversized',
    brandLine: 'Zenni Bold',
    price: 39.95,
    rating: 4.9,
    reviewCount: '1.4k',
    badge: 'TOP RATED',
    deliveryNote: 'Next-day lenses available',
    shape: 'square',
    categoryTags: ['oversized', 'trendy-bold', 'eyeglasses', 'square', 'premium', 'bling-collection', 'womens-fall-winter'],
    swatches: [
      { id: 't1', name: 'Chunky Tortoise', hex: '#4F2D18', secondaryHex: '#BA7E3E', pattern: 'tortoise' },
      { id: 't2', name: 'Obsidian Gloss', hex: '#111827', pattern: 'solid' },
      { id: 't3', name: 'Cobalt Blue', hex: '#1D4ED8', pattern: 'solid' },
    ],
    description:
      'Command the room with the Modena Oversized. Cut from thick 6mm Italian-style acetate with beveled inner edges, this bold square frame delivers dramatic editorial presence while remaining remarkably balanced.',
    features: [
      'Substantial 6mm sculpted acetate front with chamfered inner rims',
      'Generous oversized coverage ideal for polarized sun upgrades',
      'Reinforced 7-barrel hinges for enduring tension',
      'Includes oversized hard case and cleaning cloth',
    ],
    specifications: {
      frameWidthMm: 145,
      lensWidthMm: 54,
      bridgeWidthMm: 19,
      templeLengthMm: 148,
      lensHeightMm: 47,
      weightGrams: 26,
      sizeLabel: 'Wide',
      material: 'Heavyweight Acetate',
      rimType: 'Full Rim',
      nosePads: 'Integrated Saddle Bridge',
      springHinges: false,
      pdRange: '62–79 mm',
    },
  },
  {
    id: 'trend-441092',
    slug: 'hudson-browline',
    sku: '441092',
    name: 'Hudson Browline',
    brandLine: 'Zenni Heritage',
    price: 34.95,
    rating: 4.8,
    reviewCount: '730',
    badge: 'NEW',
    deliveryNote: 'Free shipping eligible',
    shape: 'browline',
    categoryTags: ['new-arrivals', 'eyeglasses', 'collabs', 'mens-fall-winter', 'classic-reimagined'],
    swatches: [
      { id: 't1', name: 'Deep Teal', hex: '#0F4C5C', secondaryHex: '#C5A059', pattern: 'two-tone' },
      { id: 't2', name: 'Charcoal Silver', hex: '#334155', secondaryHex: '#94A3B8', pattern: 'two-tone' },
    ],
    description:
      'A contemporary take on the iconic 1950s clubmaster silhouette, the Hudson Browline pairs rich acetate upper brows with brushed gold-tone stainless steel lower rims and micro-adjustable silicone nose pads.',
    features: [
      'Mixed-material acetate brow and corrosion-resistant metal eyewire',
      'Adjustable silicone nose pads for custom bridge height',
      'Sleek metal temples with acetate comfort tips',
      'Includes protective hard case and microfiber cloth',
    ],
    specifications: {
      frameWidthMm: 141,
      lensWidthMm: 51,
      bridgeWidthMm: 20,
      templeLengthMm: 145,
      lensHeightMm: 43,
      weightGrams: 19,
      sizeLabel: 'Medium',
      material: 'Mixed Acetate & Steel',
      rimType: 'Semi-Rimless Browline',
      nosePads: 'Adjustable Silicone',
      springHinges: true,
      pdRange: '59–76 mm',
    },
  },
];

export const ADDITIONAL_PRODUCTS: EyewearProduct[] = [
  {
    id: 'sun-5501920',
    slug: 'solaris-polarized-aviator',
    sku: '5501920',
    name: 'Solaris Polarized Aviator',
    brandLine: 'Zunnies Sun',
    price: 24.95,
    originalPrice: 34.95,
    rating: 4.8,
    reviewCount: '1.9k',
    badge: 'POLARIZED',
    deliveryNote: 'UV400 glare protection',
    shape: 'aviator',
    lensType: 'sun-green',
    categoryTags: ['sunglasses', 'aviator', 'on-sale', 'under-30', 'best-sellers', 'mens-fall-winter', 'all-in-one'],
    swatches: [
      { id: 's1', name: 'Brushed Gold & Green', hex: '#A47528', secondaryHex: '#254236', pattern: 'two-tone' },
      { id: 's2', name: 'Gunmetal Slate', hex: '#374151', pattern: 'solid' },
      { id: 's3', name: 'Matte Obsidian', hex: '#111827', pattern: 'solid' },
    ],
    description:
      'Engineered for road trips, waterfront afternoons, and bright city commutes, the Solaris Polarized Aviator pairs a classic double-bridge stainless frame with crisp UV400 polarized lenses that eliminate harsh surface glare.',
    features: [
      'Polarized UV400 sun lenses block 99.9% of reflected glare',
      'Lightweight stainless-steel double bridge with adjustable silicone pads',
      'Available in non-prescription or custom single-vision/progressive RX',
      'Includes rigid sun case and lens polishing cloth',
    ],
    specifications: {
      frameWidthMm: 142,
      lensWidthMm: 56,
      bridgeWidthMm: 16,
      templeLengthMm: 145,
      lensHeightMm: 46,
      weightGrams: 22,
      sizeLabel: 'Wide',
      material: 'Stainless Steel',
      rimType: 'Full Rim',
      nosePads: 'Adjustable Silicone',
      springHinges: true,
      pdRange: '60–78 mm',
    },
  },
  {
    id: 'sport-7710432',
    slug: 'apex-sport-wrap',
    sku: '7710432',
    name: 'Apex Sport Shield',
    brandLine: 'Zenni Active',
    price: 36.95,
    originalPrice: 44.95,
    rating: 4.9,
    reviewCount: '740',
    badge: 'ACTIVE RX',
    deliveryNote: 'Impact-resistant wrap',
    shape: 'geometric',
    lensType: 'sport-iridium',
    categoryTags: ['sports', 'sunglasses', 'lenses', 'on-sale', 'premium', 'all-in-one'],
    swatches: [
      { id: 'sp1', name: 'Cobalt Iridium', hex: '#1E3A8A', secondaryHex: '#38BDF8', pattern: 'two-tone' },
      { id: 'sp2', name: 'Graphite Charcoal', hex: '#1F2937', pattern: 'solid' },
    ],
    description:
      'Built for cycling, running, and high-tempo court play, the Apex Sport Shield features a wrap-around TR90 chassis, textured hydrophilic temple grips, and impact-rated polycarbonate lenses with iridium mirror protection.',
    features: [
      'High-wrap TR90 frame stays locked during high-motion sprints',
      'Hydrophilic rubber nose bridge and temple grips prevent slipping',
      'Shatter-resistant polycarbonate lenses with full UV400 filter',
      'Includes ventilated zip sport case and lanyard strap',
    ],
    specifications: {
      frameWidthMm: 144,
      lensWidthMm: 58,
      bridgeWidthMm: 17,
      templeLengthMm: 138,
      lensHeightMm: 44,
      weightGrams: 19,
      sizeLabel: 'Wide',
      material: 'TR90 + Silicone Grip',
      rimType: 'Full Rim',
      nosePads: 'Textured Rubber',
      springHinges: false,
      pdRange: '60–77 mm',
    },
  },
  {
    id: 'val-1049201',
    slug: 'claire-everyday-rectangle',
    sku: '1049201',
    name: 'Claire Everyday',
    brandLine: 'Zenni Essentials',
    price: 9.95,
    originalPrice: 14.95,
    rating: 4.6,
    reviewCount: '4.2k',
    badge: 'UNDER $10',
    deliveryNote: 'Value pick · Ships in 48 hrs',
    shape: 'rectangle',
    lensType: 'clear',
    categoryTags: ['eyeglasses', 'rectangle', 'under-10', 'under-20', 'under-30', 'on-sale', 'best-sellers'],
    swatches: [
      { id: 'v1', name: 'Jet Black', hex: '#18181B', pattern: 'solid' },
      { id: 'v2', name: 'Crystal Clear', hex: '#E2E8F0', pattern: 'crystal' },
      { id: 'v3', name: 'Deep Burgundy', hex: '#681E2B', pattern: 'solid' },
    ],
    description:
      'Proof that dependable optical eyewear needs no luxury markup. The Claire Everyday offers an ultra-lightweight composite rectangular silhouette with smooth temple curves—ideal as your daily driver or an easy backup pair.',
    features: [
      'Complete with anti-scratch 1.57 single-vision lenses at $9.95',
      'Featherweight 13g frame for effortless all-day wear',
      'Versatile rectangular geometry suits round and oval faces',
      'Includes protective case and cleaning cloth',
    ],
    specifications: {
      frameWidthMm: 136,
      lensWidthMm: 52,
      bridgeWidthMm: 17,
      templeLengthMm: 142,
      lensHeightMm: 34,
      weightGrams: 13,
      sizeLabel: 'Medium',
      material: 'Optical Polymer',
      rimType: 'Full Rim',
      nosePads: 'Integrated Saddle Bridge',
      springHinges: false,
      pdRange: '57–74 mm',
    },
  },
  {
    id: 'blue-3391044',
    slug: 'horizon-bluelight-square',
    sku: '3391044',
    name: 'Horizon Blue Defense',
    brandLine: 'Blokz® Series',
    price: 19.95,
    originalPrice: 27.95,
    rating: 4.8,
    reviewCount: '2.1k',
    badge: 'BLOKZ® READY',
    deliveryNote: 'Digital eye comfort',
    shape: 'square',
    lensType: 'bluelight',
    categoryTags: ['eyeglasses', 'lenses', 'bluelight', 'square', 'under-20', 'under-30', 'on-sale', 'accessories', 'collabs'],
    swatches: [
      { id: 'b1', name: 'Matte Slate', hex: '#334155', pattern: 'solid' },
      { id: 'b2', name: 'Amber Tortoise', hex: '#7C4A21', secondaryHex: '#C68B45', pattern: 'tortoise' },
      { id: 'b3', name: 'Smoky Quartz', hex: '#94A3B8', pattern: 'crystal' },
    ],
    description:
      'Designed for long studio sessions and late-night drives, the Horizon Blue Defense pairs clean square proportions with glare-reducing lens architecture. Helps ease digital eye fatigue while keeping colors crisp and natural.',
    features: [
      'Optimized lens bevels for Blokz® blue light and night-driving AR',
      'Balanced temple tension reduces headset pressure during calls',
      'Lightweight matte finish resists smudges and fingerprints',
      'Includes microfiber cleaning cloth and hardshell case',
    ],
    specifications: {
      frameWidthMm: 140,
      lensWidthMm: 53,
      bridgeWidthMm: 18,
      templeLengthMm: 145,
      lensHeightMm: 41,
      weightGrams: 17,
      sizeLabel: 'Medium',
      material: 'TR90 Matte Composite',
      rimType: 'Full Rim',
      nosePads: 'Integrated Saddle Bridge',
      springHinges: true,
      pdRange: '59–76 mm',
    },
  },
];

export const ALL_PRODUCTS: EyewearProduct[] = [
  ...HOLIDAY_BEST_SELLERS,
  ...TRENDING_NOW_PRODUCTS,
  ...ADDITIONAL_PRODUCTS,
];

const INITIAL_STOCK_BY_ID: Record<string, number> = {
  'prod-1124125': 42,
  'prod-2034125': 7,
  'prod-4451218': 28,
  'prod-7810221': 4,
  'prod-3091121': 64,
  'trend-662011': 19,
  'trend-883104': 8,
  'trend-994210': 35,
  'trend-512088': 14,
  'trend-441092': 22,
  'sun-5501920': 31,
  'sport-7710432': 6,
  'val-1049201': 85,
  'blue-3391044': 49,
};

export function getInitialCatalogProducts(): EyewearProduct[] {
  return ALL_PRODUCTS.map((p) => ({
    ...p,
    stock: typeof p.stock === 'number' ? p.stock : INITIAL_STOCK_BY_ID[p.id] ?? 25,
    status: p.status || 'active',
  }));
}

export function getActiveCatalogProducts(products: EyewearProduct[]): EyewearProduct[] {
  return products.filter((p) => p.status !== 'inactive');
}

export function getProductBySlug(
  slug: string,
  products: EyewearProduct[] = ALL_PRODUCTS
): EyewearProduct | undefined {
  return products.find((p) => p.slug === slug && p.status !== 'inactive');
}

export function getRelatedProducts(
  product: EyewearProduct,
  limit = 4,
  products: EyewearProduct[] = ALL_PRODUCTS
): EyewearProduct[] {
  const others = products.filter((p) => p.id !== product.id && p.status !== 'inactive');
  const scored = others.map((candidate) => {
    let score = 0;
    if (candidate.shape === product.shape) score += 3;
    const sharedTags = candidate.categoryTags.filter((t) =>
      product.categoryTags.includes(t)
    ).length;
    score += sharedTags;
    return { candidate, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.candidate);
}

export function getPrimaryCategoryForProduct(product: EyewearProduct): {
  label: string;
  slug: string;
} {
  if (product.categoryTags.includes('sports')) {
    return { label: 'Sports Eyewear', slug: 'sports' };
  }
  if (product.categoryTags.includes('sunglasses')) {
    return { label: 'Sunglasses', slug: 'sunglasses' };
  }
  if (product.categoryTags.includes('bluelight')) {
    return { label: 'Blue Light & Lenses', slug: 'bluelight' };
  }
  const shapeLabel =
    product.shape.charAt(0).toUpperCase() +
    product.shape.slice(1).replace('-', ' ');
  return { label: `${shapeLabel} Eyeglasses`, slug: product.shape };
}

export const PRODUCT_REVIEWS: ProductReview[] = [
  {
    id: 'rev-101',
    productId: 'prod-1124125',
    author: 'Elena M.',
    date: 'Dec 04, 2026',
    rating: 5,
    title: 'Perfect weight and classic keyhole bridge',
    comment:
      'I have worn expensive boutique frames for years and the Marseille Round rivals them effortlessly. The Classic Tortoise catches the light warmly and never slides down my nose.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 18,
  },
  {
    id: 'rev-102',
    productId: 'prod-1124125',
    author: 'Marcus T.',
    date: 'Nov 26, 2026',
    rating: 5,
    title: 'My daily go-to pair with Blokz lenses',
    comment:
      'Ordered these with blue-light filtering for software work. Zero headaches after 9-hour days and the hinges feel super solid.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 11,
  },
  {
    id: 'rev-103',
    productId: 'prod-1124125',
    author: 'Hannah R.',
    date: 'Nov 14, 2026',
    rating: 4,
    title: 'Lovely vintage silhouette',
    comment:
      'Champagne Crystal looks gorgeous in person. Slightly snug out of the box, but a quick warm-water temple adjustment made them spot on.',
    verifiedPurchase: true,
    fit: 'Tight',
    quality: 'High',
    helpfulCount: 6,
  },
  {
    id: 'rev-104',
    productId: 'prod-1124125',
    author: 'Devon K.',
    date: 'Oct 29, 2026',
    rating: 5,
    title: 'Second pair I have ordered in this style',
    comment:
      'First pair lasted over two years of travel. Grabbed a fresh prescription in Jet Black during the holiday sale and delivery took only 6 days.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 9,
  },
  {
    id: 'rev-201',
    productId: 'prod-2034125',
    author: 'Jordan P.',
    date: 'Dec 06, 2026',
    rating: 5,
    title: 'Crisp lines and featherlight bio-acetate',
    comment:
      'The Caramel Tortoise color is rich without being too loud. Spring hinges make putting them on and taking them off effortless.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 14,
  },
  {
    id: 'rev-202',
    productId: 'prod-2034125',
    author: 'Priya S.',
    date: 'Nov 21, 2026',
    rating: 5,
    title: 'Great with progressive lenses',
    comment:
      'Plenty of vertical lens depth for my progressive prescription. Vision feels sharp edge to edge and the Slate Navy looks super professional.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 8,
  },
  {
    id: 'rev-203',
    productId: 'prod-2034125',
    author: 'Noah W.',
    date: 'Nov 03, 2026',
    rating: 4,
    title: 'Very sturdy build for under $30',
    comment:
      'The 5-barrel hinges really make a difference. They feel substantial without leaving marks on the nose bridge.',
    verifiedPurchase: false,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 4,
  },
  {
    id: 'rev-301',
    productId: 'prod-4451218',
    author: 'Camille D.',
    date: 'Dec 05, 2026',
    rating: 5,
    title: 'Berry Ombre fade is stunning',
    comment:
      'I get compliments every single time I wear these. The subtle cat-eye lift brightens the face without feeling over the top.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 15,
  },
  {
    id: 'rev-302',
    productId: 'prod-4451218',
    author: 'Tessa L.',
    date: 'Nov 19, 2026',
    rating: 4,
    title: 'Super light and flattering',
    comment:
      'Soft Sage is translucent and airy—blends nicely with winter sweaters. A tiny bit loose if looking straight down, easily fixed at an optician.',
    verifiedPurchase: true,
    fit: 'Loose',
    quality: 'Average',
    helpfulCount: 5,
  },
  {
    id: 'rev-401',
    productId: 'prod-7810221',
    author: 'Arthur B.',
    date: 'Dec 02, 2026',
    rating: 5,
    title: 'Timeless heritage feel',
    comment:
      'Honey Amber looks like a $250 independent optical frame. Love the pin rivets and deep lens aperture.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 21,
  },
  {
    id: 'rev-402',
    productId: 'prod-7810221',
    author: 'Sonia G.',
    date: 'Nov 12, 2026',
    rating: 5,
    title: 'Comfortable all day long',
    comment:
      'No pinching behind the ears thanks to the spring hinges. Prescription accuracy was spot on right out of the box.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 9,
  },
  {
    id: 'rev-501',
    productId: 'prod-3091121',
    author: 'Liam C.',
    date: 'Dec 01, 2026',
    rating: 5,
    title: 'Best value rectangular frame',
    comment:
      'At 14 grams I honestly forget I am wearing glasses. Teal Tortoise has a subtle pop of color up close.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 13,
  },
  {
    id: 'rev-601',
    productId: 'trend-662011',
    author: 'Claire V.',
    date: 'Dec 07, 2026',
    rating: 5,
    title: 'Finally a narrow-fit oval frame that fits!',
    comment:
      'It is so hard to find petite/narrow frames that still look modern. Blush Rose is delicate and chic.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 12,
  },
  {
    id: 'rev-701',
    productId: 'trend-883104',
    author: 'Maya N.',
    date: 'Nov 28, 2026',
    rating: 5,
    title: 'Love that it is 100% recycled resin',
    comment:
      'Pine Forest is such a refined deep green. Great build quality and comes in a recycled pouch too.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 10,
  },
  {
    id: 'rev-801',
    productId: 'trend-994210',
    author: 'Zoe H.',
    date: 'Dec 03, 2026',
    rating: 5,
    title: 'Clear ice crystal goes with everything',
    comment:
      'Added Blokz blue light coating and wear them at my desk every day. Zero glare on video calls.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 7,
  },
  {
    id: 'rev-901',
    productId: 'trend-512088',
    author: 'Nadia F.',
    date: 'Dec 06, 2026',
    rating: 5,
    title: 'Editorial oversized look without sliding',
    comment:
      'Chunky Tortoise makes an instant statement. Even with thicker acetate, the bridge balance keeps them centered.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 16,
  },
  {
    id: 'rev-1001',
    productId: 'trend-441092',
    author: 'Evan R.',
    date: 'Nov 30, 2026',
    rating: 5,
    title: 'Sharp browline with adjustable nose pads',
    comment:
      'Deep Teal + brushed gold accents look super tailored. Silicone pads let me dial in the exact height.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 9,
  },
  {
    id: 'rev-1101',
    productId: 'sun-5501920',
    author: 'Carlos M.',
    date: 'Dec 05, 2026',
    rating: 5,
    title: 'Crystal clear driving vision',
    comment:
      'The polarized lenses completely cut windshield and wet-road reflections. Light enough for 6-hour highway drives.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 19,
  },
  {
    id: 'rev-1201',
    productId: 'sport-7710432',
    author: 'Kieran O.',
    date: 'Nov 24, 2026',
    rating: 5,
    title: 'Locked in place on gravel rides',
    comment:
      'Sweat-proof nose grip and zero bounce when sprinting. Love having my actual prescription in a true sport shield.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 14,
  },
  {
    id: 'rev-1301',
    productId: 'val-1049201',
    author: 'Rebecca T.',
    date: 'Dec 02, 2026',
    rating: 5,
    title: 'Unbeatable at $9.95',
    comment:
      'Bought two pairs—one for my nightstand and one for my bag. Clean, light, and prescription is spot on.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'Average',
    helpfulCount: 22,
  },
  {
    id: 'rev-1401',
    productId: 'blue-3391044',
    author: 'Samira K.',
    date: 'Dec 08, 2026',
    rating: 5,
    title: 'Huge relief for late-night screen work',
    comment:
      'Matte Slate never reflects overhead office lights and feels comfortable even under over-ear headphones.',
    verifiedPurchase: true,
    fit: 'True to Size',
    quality: 'High',
    helpfulCount: 11,
  },
];

export function getReviewsForProduct(
  productId: string,
  customReviews: ProductReview[] = []
): ProductReview[] {
  const custom = customReviews.filter((r) => r.productId === productId);
  const seeded = PRODUCT_REVIEWS.filter((r) => r.productId === productId);
  return [...custom, ...seeded];
}

export function computeReviewStats(
  product: EyewearProduct,
  reviews: ProductReview[],
  hasCustomReviews: boolean
) {
  const totalCount = reviews.length;
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;

  for (const r of reviews) {
    counts[r.rating] += 1;
    sum += r.rating;
  }

  const averageRating =
    totalCount > 0 && hasCustomReviews
      ? Number((sum / totalCount).toFixed(1))
      : product.rating;

  // Calculate Fit & Quality meter percentages (0..100)
  const fitScores = reviews
    .filter((r) => r.fit)
    .map((r) => (r.fit === 'Tight' ? 15 : r.fit === 'Loose' ? 85 : 50));
  const fitPosition =
    fitScores.length > 0
      ? Math.round(fitScores.reduce((a, b) => a + b, 0) / fitScores.length)
      : 50;

  const qualityScores = reviews
    .filter((r) => r.quality)
    .map((r) => (r.quality === 'Low' ? 20 : r.quality === 'Average' ? 58 : 92));
  const qualityPosition =
    qualityScores.length > 0
      ? Math.round(qualityScores.reduce((a, b) => a + b, 0) / qualityScores.length)
      : 88;

  return {
    averageRating,
    totalCount,
    counts,
    fitPosition,
    qualityPosition,
  };
}

export const COLLECTIONS: CollectionDefinition[] = [
  {
    slug: 'friends-and-family-sale',
    title: 'Friends & Family Sale — 20% Off',
    subtitle: 'LIMITED-TIME MARKDOWNS · CODE FF20',
    description:
      'Save on bestselling optical frames, polarized sun styles, and blue-light favorites marked down for Friends & Family.',
    promoBadge: 'ON SALE NOW',
    bannerBg: '#CBE6EE',
    bannerTextColor: 'dark',
    bannerImageUrl: '/src/assets/images/hero_friends_family_eyewear_1797063695202.jpg',
    onlyDiscounted: true,
    subLinks: [
      { label: 'All On Sale', slug: 'on-sale' },
      { label: 'Under $30', slug: 'under-30' },
      { label: 'Best Sellers', slug: 'holiday-best-sellers' },
      { label: 'Polarized Sun', slug: 'sunglasses' },
    ],
  },
  {
    slug: 'on-sale',
    title: 'Eyewear Deals & Markdowns',
    subtitle: 'DISCOUNTED FRAMES & SUNGLASSES',
    description:
      'Shop frames with active markdowns across optical, polarized sun, and blue-light ready silhouettes.',
    promoBadge: 'SAVE UP TO 33%',
    bannerBg: '#5D1A22',
    bannerTextColor: 'light',
    onlyDiscounted: true,
    subLinks: [
      { label: 'Under $10', slug: 'under-10' },
      { label: 'Under $20', slug: 'under-20' },
      { label: 'Under $30', slug: 'under-30' },
      { label: 'Friends & Family', slug: 'friends-and-family-sale' },
    ],
  },
  {
    slug: 'holiday-best-sellers',
    title: 'Holiday Best Sellers',
    subtitle: 'MOST-LOVED FRAMES OF THE SEASON',
    description:
      'Our highest-rated, customer-favorite frames ready for next-day lens crafting and holiday gifting.',
    promoBadge: 'TOP RATED',
    bannerBg: '#054A50',
    bannerTextColor: 'light',
    requiredTags: ['best-sellers'],
    subLinks: [
      { label: 'Trending Now', slug: 'trending-now' },
      { label: 'On Sale', slug: 'on-sale' },
      { label: 'Round Frames', slug: 'round' },
      { label: 'Square Frames', slug: 'square' },
    ],
  },
  {
    slug: 'best-sellers',
    title: 'Best Sellers',
    subtitle: 'CUSTOMER FAVORITES',
    description:
      'Proven everyday optical and sun silhouettes backed by thousands of 5-star reviews.',
    promoBadge: 'MOST POPULAR',
    bannerBg: '#054A50',
    bannerTextColor: 'light',
    requiredTags: ['best-sellers'],
  },
  {
    slug: 'trending-now',
    title: 'Trending Now & New Arrivals',
    subtitle: 'FRESH DROP · WINTER 2026',
    description:
      'Discover new studio acetates, featherweight recycled resins, and modern browlines turning heads right now.',
    promoBadge: 'NEW ARRIVALS',
    bannerBg: '#0A444A',
    bannerTextColor: 'light',
    requiredTags: ['new-arrivals', 'trendy-bold', 'premium'],
    subLinks: [
      { label: 'Bling Collection', slug: 'bling-collection' },
      { label: "Women's F/W 2026", slug: 'womens-fall-winter' },
      { label: 'Eco-Friendly', slug: 'eco-friendly' },
    ],
  },
  {
    slug: 'new-arrivals',
    title: 'New Arrivals',
    subtitle: 'JUST LANDED',
    description: 'The latest shapes, translucent acetates, and mixed-material silhouettes.',
    promoBadge: 'NEW',
    bannerBg: '#98111D',
    bannerTextColor: 'light',
    requiredTags: ['new-arrivals'],
  },
  {
    slug: 'new-frames',
    title: 'New Frames Collection',
    subtitle: 'FRESH SILHOUETTES & LIMITED ACETATES',
    description: 'Newly released optical silhouettes designed for crisp fit and seasonal colorways.',
    promoBadge: 'JUST IN',
    bannerBg: '#98111D',
    bannerTextColor: 'light',
    requiredTags: ['new-arrivals'],
  },
  {
    slug: 'tis-the-season',
    title: "'Tis The Season Edit",
    subtitle: 'FESTIVE FAVORITES & GIFT-READY FRAMES',
    description:
      'Frames for every festive side of you—curated from our most gifted best sellers and seasonal favorites.',
    promoBadge: 'HOLIDAY EDIT',
    bannerBg: '#5D1A22',
    bannerTextColor: 'light',
    requiredTags: ['best-sellers', 'on-sale'],
  },
  {
    slug: 'mens-fall-winter',
    title: "Men's Fall/Winter 2026",
    subtitle: 'ELEVATED CLASSICS BUILT FOR THE SEASON',
    description:
      'Architectural squares, crisp browlines, and double-bridge aviators in warm amber, slate, and espresso finishes.',
    promoBadge: 'FALL / WINTER 2026',
    bannerBg: '#0B4950',
    bannerTextColor: 'light',
    bannerImageUrl: '/src/assets/images/promo_mens_fall_winter_1797063692400.jpg',
    requiredTags: ['mens-fall-winter', 'square', 'rectangle', 'browline', 'aviator'],
  },
  {
    slug: 'womens-fall-winter',
    title: "Women's Fall/Winter 2026",
    subtitle: 'ALL THE TRENDS, TAILORED TO EVERY MOOD',
    description:
      'Sculpted cat-eyes, jewel-toned ovals, and bold oversized acetates crafted for effortless seasonal layering.',
    promoBadge: 'FALL / WINTER 2026',
    bannerBg: '#0A444A',
    bannerTextColor: 'light',
    bannerImageUrl: '/src/assets/images/promo_womens_fall_winter_1797063693109.jpg',
    requiredTags: ['womens-fall-winter', 'cat-eye', 'oval'],
  },
  {
    slug: 'bling-collection',
    title: 'Bling Collection',
    subtitle: 'GLITZ & GLAM FOR YOUR EVENING FRAMES',
    description:
      'Statement-making silhouettes with luminous acetates, dramatic bevels, and jewel-toned crystal accents.',
    promoBadge: 'SPOTLIGHT',
    bannerBg: '#690C19',
    bannerTextColor: 'light',
    bannerImageUrl: '/src/assets/images/promo_bling_collection_1797063694466.jpg',
    requiredTags: ['bling-collection', 'trendy-bold', 'premium'],
  },
  {
    slug: 'classic-reimagined',
    title: 'Classic Reimagined',
    subtitle: 'TIMELESS OPTICAL CRAFT WITH FEATHERLIGHT FIT',
    description:
      'Heritage keyholes, sustainable bio-acetates, and refined browlines updated for modern all-day comfort.',
    promoBadge: 'HERITAGE & ECO',
    bannerBg: '#485241',
    bannerTextColor: 'light',
    requiredTags: ['classic-reimagined', 'eco-friendly'],
  },
  {
    slug: 'eyeglasses',
    title: 'Prescription Eyeglasses',
    subtitle: 'OPTICAL FRAMES FOR EVERY PRESCRIPTION',
    description:
      'Browse our full line of single-vision, progressive, and reading eyeglasses crafted from lightweight acetate, TR90, and titanium.',
    bannerBg: '#E3F2F6',
    bannerTextColor: 'dark',
    requiredTags: ['eyeglasses'],
    subLinks: [
      { label: 'Square', slug: 'square' },
      { label: 'Round', slug: 'round' },
      { label: 'Cat-Eye', slug: 'cat-eye' },
      { label: 'Under $20', slug: 'under-20' },
    ],
  },
  {
    slug: 'sunglasses',
    title: 'Polarized & Prescription Sunglasses',
    subtitle: 'ZUNNIES™ SUN & OUTDOOR PROTECTION',
    description:
      'Polarized lenses cut glare off water, pavement, and windshields—with full UV400 defense in prescription or non-RX.',
    promoBadge: 'UV400 POLARIZED',
    bannerBg: '#0B4950',
    bannerTextColor: 'light',
    bannerImageUrl: '/src/assets/images/promo_all_in_one_sun_1797063695187.jpg',
    requiredTags: ['sunglasses'],
    subLinks: [
      { label: 'All-In-One Transitions', slug: 'all-in-one' },
      { label: 'Sports Eyewear', slug: 'sports' },
      { label: 'Aviators', slug: 'aviator' },
    ],
  },
  {
    slug: 'lenses',
    title: 'Specialty Lenses & Screen Defense',
    subtitle: 'BLOKZ®, TRANSITIONS® & ANTI-GLARE',
    description:
      'Frames pre-engineered for Blokz® blue-light filtering, night-driving anti-reflective clarity, and light-adaptive Transitions®.',
    promoBadge: 'OPTICAL TECH',
    bannerBg: '#1E293B',
    bannerTextColor: 'light',
    bannerImageUrl: '/src/assets/images/promo_night_driving_1797063693799.jpg',
    requiredTags: ['lenses', 'bluelight'],
  },
  {
    slug: 'night-driving',
    title: 'Night Driving Clarity',
    subtitle: 'REDUCE HEADLIGHT GLARE AFTER DARK',
    description:
      'Wide-field frames optimized for precision anti-reflective coatings that minimize halos and streetlamp glare at night.',
    promoBadge: 'NIGHT CLARITY',
    bannerBg: '#1E293B',
    bannerTextColor: 'light',
    bannerImageUrl: '/src/assets/images/promo_night_driving_1797063693799.jpg',
    requiredTags: ['lenses', 'bluelight'],
  },
  {
    slug: 'all-in-one',
    title: 'All-In-One Protection',
    subtitle: 'SEAMLESS INDOOR-TO-OUTDOOR TRANSITIONS® & UV',
    description:
      'Frames ready for light-adaptive Transitions® Gen S™ and polarized sun tinting so one pair handles every forecast.',
    promoBadge: 'INDOOR + OUTDOOR',
    bannerBg: '#0B4950',
    bannerTextColor: 'light',
    bannerImageUrl: '/src/assets/images/promo_all_in_one_sun_1797063695187.jpg',
    requiredTags: ['all-in-one', 'sunglasses', 'lenses'],
  },
  {
    slug: 'bluelight',
    title: 'Blokz® Blue Light Defense',
    subtitle: 'FILTER DIGITAL SCREEN GLARE',
    description:
      'All-day comfort for laptops, tablets, and studio monitors—without amber color distortion.',
    promoBadge: 'SCREEN COMFORT',
    bannerBg: '#253D47',
    bannerTextColor: 'light',
    requiredTags: ['bluelight', 'lenses'],
  },
  {
    slug: 'blue-defense',
    title: 'Blue Light Defense Collection',
    subtitle: 'BLOKZ® DIGITAL EYE PROTECTION',
    description:
      'Filter high-energy blue light during long work and gaming sessions with lightweight everyday silhouettes.',
    promoBadge: 'BLOKZ® TECH',
    bannerBg: '#253D47',
    bannerTextColor: 'light',
    requiredTags: ['bluelight', 'lenses'],
  },
  {
    slug: 'sports',
    title: 'Sports & Active Eyewear',
    subtitle: 'IMPACT-RATED PERFORMANCE FRAMES',
    description:
      'Stay locked in on the trail, court, or road with wrap-around TR90 shields and non-slip hydrophilic grips.',
    promoBadge: 'ACTIVE RX',
    bannerBg: '#1E3A8A',
    bannerTextColor: 'light',
    requiredTags: ['sports'],
  },
  {
    slug: 'collabs',
    title: 'Collections & Brand Collabs',
    subtitle: 'DESIGNER & CURATED CAPSULES',
    description: 'Signature mixed-material frames and curated designer capsules from our studio partners.',
    promoBadge: 'CURATED',
    bannerBg: '#054A50',
    bannerTextColor: 'light',
    requiredTags: ['collabs'],
  },
  {
    slug: 'accessories',
    title: 'Optical Add-Ons & Essentials',
    subtitle: 'LENS CARE, CASES & BLUE-LIGHT FAVORITES',
    description:
      'Protective companions and quick-ship frames engineered for daily commutes and screen protection.',
    bannerBg: '#E3F2F6',
    bannerTextColor: 'dark',
    requiredTags: ['accessories', 'lenses'],
  },
  {
    slug: 'eco-friendly',
    title: 'Zenni ReMakes — Eco-Friendly',
    subtitle: '100% RECYCLED & BIO-BASED ACETATES',
    description:
      'Sustainably crafted optical frames made from GRS-certified recycled resin and renewable bio-acetates.',
    promoBadge: 'SUSTAINABLE',
    bannerBg: '#284D47',
    bannerTextColor: 'light',
    requiredTags: ['eco-friendly'],
  },
  {
    slug: 'oversized',
    title: 'Oversized Frames',
    subtitle: 'WIDE-FIT & EDITORIAL PRESENCE',
    description:
      'Generous lens heights and bold proportions ideal for wide fits, statement looks, and sun tint upgrades.',
    bannerBg: '#111827',
    bannerTextColor: 'light',
    requiredTags: ['oversized', 'premium'],
  },
  {
    slug: 'trendy-bold',
    title: 'Trendy & Bold Frames',
    subtitle: 'EXPRESSIVE SILHOUETTES',
    description: 'Thick-rimmed acetates, rich tortoise patterns, and expressive shapes built to stand out.',
    bannerBg: '#4F2D18',
    bannerTextColor: 'light',
    requiredTags: ['trendy-bold', 'oversized'],
  },
  {
    slug: 'premium',
    title: 'Zenni Atelier & Premium',
    subtitle: 'ITALIAN ACETATE & TITANIUM CRAFTSMANSHIP',
    description: 'Elevated finishes, custom hardware, and bespoke beveling from our Atelier design lab.',
    promoBadge: 'ATELIER',
    bannerBg: '#1F2937',
    bannerTextColor: 'light',
    requiredTags: ['premium'],
  },
  {
    slug: 'under-10',
    title: 'Glasses Under $10',
    subtitle: 'COMPLETE WITH PRESCRIPTION LENSES',
    description: 'Everyday comfort and durable polymer construction starting at just $9.95.',
    promoBadge: '$9.95 VALUE',
    bannerBg: '#054A50',
    bannerTextColor: 'light',
    maxPrice: 10,
  },
  {
    slug: 'under-20',
    title: 'Glasses Under $20',
    subtitle: 'EVERYDAY ESSENTIALS UNDER $20',
    description: 'Lightweight optical frames and Blokz®-ready squares priced under $20 with single-vision lenses included.',
    promoBadge: 'UNDER $20',
    bannerBg: '#054A50',
    bannerTextColor: 'light',
    maxPrice: 20,
  },
  {
    slug: 'under-30',
    title: 'Glasses Under $30',
    subtitle: 'BESTSELLERS & SUN STYLES UNDER $30',
    description: 'Hand-finished acetates, cat-eyes, and polarized aviators all under $30.',
    promoBadge: 'UNDER $30',
    bannerBg: '#E3F2F6',
    bannerTextColor: 'dark',
    maxPrice: 30,
  },
  {
    slug: 'all-frames',
    title: 'All Eyewear & Sunglasses',
    subtitle: 'COMPLETE STUDIO CATALOG',
    description: 'Explore every prescription frame, polarized sunglass, and sport shield in our catalog.',
    bannerBg: '#E3F2F6',
    bannerTextColor: 'dark',
  },
  {
    slug: 'eyewear-for-everyone',
    title: 'Eyewear For Everyone®',
    subtitle: 'STYLE & FIT FOR EVERY FACE SHAPE',
    description: 'Prescription frames crafted for every style, face proportion, and everyday budget.',
    bannerBg: '#93CADB',
    bannerTextColor: 'dark',
  },
  // Frame Shape collections
  {
    slug: 'square',
    title: 'Square Eyeglasses & Sunglasses',
    subtitle: 'CRISP ARCHITECTURAL ANGLES',
    description: 'Balances round and oval face shapes with clean structure and classic everyday proportions.',
    bannerBg: '#D8EEF4',
    bannerTextColor: 'dark',
    shapeFilter: 'square',
  },
  {
    slug: 'rectangle',
    title: 'Rectangle Eyeglasses',
    subtitle: 'SLIM & TAILORED PROFILES',
    description: 'Low-profile rectangular silhouettes offering distortion-free peripheral clarity.',
    bannerBg: '#D8EEF4',
    bannerTextColor: 'dark',
    shapeFilter: 'rectangle',
  },
  {
    slug: 'round',
    title: 'Round Eyeglasses',
    subtitle: 'VINTAGE KEYHOLE & INTELLECTUAL CHARM',
    description: 'Softens square and angular jawlines with balanced curves and retro-inspired bridges.',
    bannerBg: '#D8EEF4',
    bannerTextColor: 'dark',
    shapeFilter: 'round',
  },
  {
    slug: 'cat-eye',
    title: 'Cat-Eye Glasses',
    subtitle: 'UPSWEPT & EXPRESSIVE SILHOUETTES',
    description: 'Sculpted upswept browlines designed to lift and frame the eyes.',
    bannerBg: '#D8EEF4',
    bannerTextColor: 'dark',
    shapeFilter: 'cat-eye',
  },
  {
    slug: 'oval',
    title: 'Oval Eyeglasses',
    subtitle: 'DELICATE & BALANCED CURVES',
    description: 'Weightless oval frames inspired by timeless 90s studio minimalism.',
    bannerBg: '#D8EEF4',
    bannerTextColor: 'dark',
    shapeFilter: 'oval',
  },
  {
    slug: 'aviator',
    title: 'Aviator Eyewear',
    subtitle: 'DOUBLE-BRIDGE CLASSICS',
    description: 'Iconic teardrop silhouettes built for sunny highways and crisp everyday style.',
    bannerBg: '#D8EEF4',
    bannerTextColor: 'dark',
    shapeFilter: 'aviator',
  },
  {
    slug: 'browline',
    title: 'Browline Glasses',
    subtitle: 'MID-CENTURY MIXED MATERIAL',
    description: 'Sculpted acetate upper rims paired with brushed stainless steel.',
    bannerBg: '#D8EEF4',
    bannerTextColor: 'dark',
    shapeFilter: 'browline',
  },
  {
    slug: 'geometric',
    title: 'Geometric & Sport Shield Eyewear',
    subtitle: 'MODERN ANGULAR & WRAP DESIGNS',
    description: 'Dynamic sculpted silhouettes built for standout style and active motion.',
    bannerBg: '#D8EEF4',
    bannerTextColor: 'dark',
    shapeFilter: 'geometric',
  },
];

export function getCollectionBySlug(slug: string): CollectionDefinition | undefined {
  return COLLECTIONS.find((c) => c.slug === slug);
}

export function getProductsForCollection(
  collection: CollectionDefinition,
  products: EyewearProduct[] = ALL_PRODUCTS
): EyewearProduct[] {
  return products.filter((product) => {
    if (product.status === 'inactive') return false;
    if (collection.onlyDiscounted) {
      const isDiscounted =
        (typeof product.originalPrice === 'number' && product.originalPrice > product.price) ||
        product.categoryTags.includes('on-sale');
      if (!isDiscounted) return false;
    }
    if (collection.shapeFilter && product.shape !== collection.shapeFilter) {
      return false;
    }
    if (typeof collection.maxPrice === 'number' && product.price > collection.maxPrice) {
      return false;
    }
    if (collection.lensTypes && collection.lensTypes.length > 0) {
      if (!product.lensType || !collection.lensTypes.includes(product.lensType)) {
        return false;
      }
    }
    if (collection.requiredTags && collection.requiredTags.length > 0) {
      const matchesAny = collection.requiredTags.some(
        (tag) => product.categoryTags.includes(tag) || product.shape === tag
      );
      if (!matchesAny) return false;
    }
    return true;
  });
}

