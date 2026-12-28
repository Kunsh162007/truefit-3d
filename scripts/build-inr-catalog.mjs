import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const PRODUCTS_DIR = path.join(process.cwd(), "public", "products");
const OUTPUT_JSON = path.join(process.cwd(), "src", "data", "products.sample.json");

const CATALOG_SPEC = [
  // =========================================================================
  // 1. PARTY COATS & BLAZERS ("coat", 8 unified multi-color outfits)
  // =========================================================================
  {
    id: "double-breasted-dinner-blazer",
    storeBase: "https://www.percivalclo.com",
    displayTitle: "Double-Breasted Dinner Suit Coat",
    subtitlePrefix: "Double-Breasted Party Coat",
    clothsyHint: "Double-Breasted Suit Blazer Coat",
    category: "coat",
    occasions: ["Party", "Office"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 2, drape: 2 },
    variants: [
      { handle: "clifton-double-breasted-blazer-linen-navy", name: "Midnight Navy", hex: "#212f47" },
      { handle: "clifton-pinstripe-double-breasted-blazer-wool-espresso", name: "Espresso Pinstripe", hex: "#433128" },
    ],
    extraSolidSwatches: [
      { name: "Ivory Cream", hex: "#ebe4d5" },
      { name: "Emerald Forest", hex: "#28473a" },
    ],
  },
  {
    id: "vigo-linen-party-blazer",
    storeBase: "https://waxlondon.com",
    displayTitle: "Vigo Double-Breasted Linen Party Blazer",
    subtitlePrefix: "Evening Party Blazer",
    clothsyHint: "Double-Breasted Evening Blazer Coat",
    category: "coat",
    occasions: ["Party", "Office"],
    intendedFit: "slim",
    fabricFeel: { stretch: 1, weight: 2, drape: 1 },
    variants: [
      { handle: "vigo-navy-linen-double-breasted-blazer", name: "Midnight Navy", hex: "#1f2c46" },
    ],
    extraSolidSwatches: [
      { name: "Tuxedo Black", hex: "#1b1d21" },
      { name: "Burgundy Wine", hex: "#682936" },
      { name: "Champagne Beige", hex: "#cbb79d" },
    ],
  },
  {
    id: "fintry-stripe-party-blazer",
    storeBase: "https://waxlondon.com",
    displayTitle: "Fintry Single-Breasted Striped Party Blazer",
    subtitlePrefix: "Tailored Party Blazer",
    clothsyHint: "Single-Breasted Tailored Blazer Coat",
    category: "coat",
    occasions: ["Party", "Office"],
    intendedFit: "slim",
    fabricFeel: { stretch: 1, weight: 2, drape: 2 },
    variants: [
      { handle: "fintry-natural-and-brown-stripe-linen-single-breasted-blazer", name: "Sand & Espresso", hex: "#cbb89f" },
    ],
    extraSolidSwatches: [
      { name: "Midnight Navy", hex: "#202f47" },
      { name: "Charcoal Slate", hex: "#353941" },
    ],
  },
  {
    id: "holland-pinstripe-dinner-coat",
    storeBase: "https://waxlondon.com",
    displayTitle: "Holland Pinstripe Cocktail Dinner Jacket",
    subtitlePrefix: "Pinstripe Dinner Coat",
    clothsyHint: "Wool Pinstripe Blazer Coat",
    category: "coat",
    occasions: ["Party", "Office"],
    intendedFit: "slim",
    fabricFeel: { stretch: 1, weight: 2, drape: 1 },
    variants: [
      { handle: "holland-dark-navy-wool-blend-stripe-jacket", name: "Dark Navy Pinstripe", hex: "#1e2a40" },
    ],
    extraSolidSwatches: [
      { name: "Charcoal Pinstripe", hex: "#2b2e35" },
      { name: "Royal Plum", hex: "#542a4e" },
    ],
  },
  {
    id: "twill-blazer",
    storeBase: "https://corridornyc.com",
    displayTitle: "Tailored 3-Button Twill Blazer Coat",
    subtitlePrefix: "3-Button Party Coat",
    clothsyHint: "Tailored Blazer Coat",
    category: "coat",
    occasions: ["Party", "Office"],
    intendedFit: "slim",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "twill-blazer-navy", name: "Navy", hex: "#223047" },
      { handle: "twill-blazer-black", name: "Black", hex: "#1c1e22" },
    ],
    extraSolidSwatches: [{ name: "Espresso Brown", hex: "#594030" }],
  },
  {
    id: "stan-wool-party-car-coat",
    storeBase: "https://waxlondon.com",
    displayTitle: "Stan Tailored Wool Party Car Coat",
    subtitlePrefix: "Wool Evening Overcoat",
    clothsyHint: "Tailored Wool Overcoat",
    category: "coat",
    occasions: ["Party", "Office", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "stan-black-plain-wool-twill-car-coat", name: "Jet Black", hex: "#1c1d21" },
      { handle: "stan-dark-brown-plain-wool-car-coat", name: "Dark Espresso", hex: "#4a372d" },
      { handle: "stan-brown-fleck-tweed-car-coat", name: "Tweed Brown", hex: "#6a5443" },
    ],
  },
  {
    id: "magnus-double-breasted-overcoat",
    storeBase: "https://waxlondon.com",
    displayTitle: "Magnus Double-Breasted Wool Party Overcoat",
    subtitlePrefix: "Double-Breasted Overcoat",
    clothsyHint: "Long Double-Breasted Wool Overcoat",
    category: "coat",
    occasions: ["Party", "Office"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 2 },
    variants: [
      { handle: "magnus-brown-herringbone-double-breasted-wool-overcoat", name: "Herringbone Brown", hex: "#5c4635" },
      { handle: "hugo-black-double-face-wool-coat", name: "Midnight Black", hex: "#1b1c20" },
    ],
  },
  {
    id: "navarino-twill-mac-coat",
    storeBase: "https://waxlondon.com",
    displayTitle: "Navarino Structured Twill Party Trench Coat",
    subtitlePrefix: "Tailored Trench Coat",
    clothsyHint: "Long Structured Trench Coat",
    category: "coat",
    occasions: ["Party", "Office", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 2, drape: 2 },
    variants: [
      { handle: "navarino-dark-navy-water-repellent-twill-mac", name: "Dark Navy", hex: "#1f2c43" },
      { handle: "navarino-stone-water-repellent-twill-mac", name: "Champagne Stone", hex: "#cfc2ad" },
    ],
  },

  // =========================================================================
  // 2. DENIM JEANS ("jeans", 4 unified multi-color outfits)
  // =========================================================================
  {
    id: "selvedge-5-pocket-jean",
    storeBase: "https://waxlondon.com",
    displayTitle: "Japanese Selvedge Loose-Fit Jeans",
    subtitlePrefix: "Selvedge Denim Jeans",
    clothsyHint: "Straight Selvedge Denim Jeans",
    category: "jeans",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "felix-rinse-wash-japanese-selvedge-loose-fit-denim-jeans", name: "Rinse Indigo", hex: "#25334a" },
      { handle: "felix-mid-blue-wash-selvedge-loose-fit-denim-jeans", name: "Mid Indigo", hex: "#45638c" },
      { handle: "felix-washed-vintage-black-loose-fit-denim-jeans", name: "Washed Black", hex: "#2a2c30" },
    ],
  },
  {
    id: "russell-straight-denim-jeans",
    storeBase: "https://waxlondon.com",
    displayTitle: "Russell Straight-Fit Cotton Denim Jeans",
    subtitlePrefix: "Classic Straight Jeans",
    clothsyHint: "Straight Fit Denim Jeans",
    category: "jeans",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "russell-mid-blue-straight-fit-denim-jeans", name: "Mid Blue Wash", hex: "#3d5e8c" },
      { handle: "russell-light-blue-wash-straight-fit-denim-jeans", name: "Ice Blue Wash", hex: "#85a3c4" },
      { handle: "russell-mid-blue-faded-vintage-straight-fit-denim-jeans", name: "Vintage Fade", hex: "#506f99" },
      { handle: "russell-mid-blue-wash-selvedge-straight-fit-denim-jeans", name: "Selvedge Blue", hex: "#33527d" },
    ],
  },
  {
    id: "felix-vintage-relaxed-jeans",
    storeBase: "https://waxlondon.com",
    displayTitle: "Felix Relaxed Vintage Wash Jeans",
    subtitlePrefix: "Relaxed Fit Jeans",
    clothsyHint: "Relaxed Fit Vintage Denim Jeans",
    category: "jeans",
    occasions: ["Casual", "Weekend"],
    intendedFit: "oversized",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "felix-dark-vintage-blue-wash-loose-fit-denim-jeans", name: "Dark Vintage Blue", hex: "#2d4363" },
      { handle: "felix-washed-vintage-black-loose-fit-denim-jeans", name: "Vintage Charcoal", hex: "#2f3237" },
    ],
  },
  {
    id: "ramsdale-barrel-fit-jeans",
    storeBase: "https://waxlondon.com",
    displayTitle: "Ramsdale Dark Rinse Barrel-Fit Jeans",
    subtitlePrefix: "Barrel-Fit Denim",
    clothsyHint: "Wide Leg Dark Denim Jeans",
    category: "jeans",
    occasions: ["Casual", "Weekend"],
    intendedFit: "oversized",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "ramsdale-dark-indigo-rinse-barrel-fit-denim-jeans", name: "Deep Rinse Indigo", hex: "#1e2a3d" },
    ],
    extraSolidSwatches: [
      { name: "Slate Grey", hex: "#4d535c" },
      { name: "Stone Bleach", hex: "#93aac2" },
    ],
  },

  // =========================================================================
  // 3. TROUSERS & CHINOS ("trousers", 6 unified multi-color outfits)
  // =========================================================================
  {
    id: "tyne-relaxed-poplin-trousers",
    storeBase: "https://waxlondon.com",
    displayTitle: "Tyne Loose-Fit Tailored Chinos",
    subtitlePrefix: "Cotton Poplin Trousers",
    clothsyHint: "Tailored Relaxed Trousers",
    category: "trousers",
    occasions: ["Office", "Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 2, weight: 2, drape: 2 },
    variants: [
      { handle: "tyne-navy-cotton-poplin-loose-fit-trousers", name: "Deep Navy", hex: "#223047" },
      { handle: "tyne-black-cotton-tencel-loose-fit-trousers", name: "Jet Black", hex: "#1d1f23" },
      { handle: "tyne-natural-chalk-stripe-trousers", name: "Chalk Stripe Cream", hex: "#e4dccb" },
    ],
  },
  {
    id: "kurt-organic-chino-trousers",
    storeBase: "https://waxlondon.com",
    displayTitle: "Kurt Organic Cotton Twill Trousers",
    subtitlePrefix: "Classic Twill Trousers",
    clothsyHint: "Straight Organic Cotton Chino Pants",
    category: "trousers",
    occasions: ["Office", "Casual"],
    intendedFit: "slim",
    fabricFeel: { stretch: 2, weight: 2, drape: 1 },
    variants: [
      { handle: "kurt-charcoal-organic-cotton-twill-trouser", name: "Charcoal", hex: "#383c42" },
      { handle: "kurt-dark-khaki-organic-cotton-twill-trouser", name: "Dark Khaki", hex: "#5a5c44" },
      { handle: "kurt-dark-tan-organic-cotton-twill-trouser", name: "Camel Tan", hex: "#9b7b58" },
    ],
  },
  {
    id: "kurt-corduroy-pleated-trousers",
    storeBase: "https://waxlondon.com",
    displayTitle: "Kurt Cotton Corduroy Dress Trousers",
    subtitlePrefix: "Corduroy Trousers",
    clothsyHint: "Corduroy Tailored Trousers",
    category: "trousers",
    occasions: ["Office", "Party", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "kurt-dark-brown-cotton-corduroy-trouser", name: "Tobacco Brown", hex: "#65442d" },
      { handle: "kurt-navy-cotton-corduroy-trouser", name: "Midnight Navy", hex: "#212e45" },
      { handle: "kurt-charcoal-cotton-corduroy-trouser", name: "Charcoal", hex: "#32363d" },
    ],
  },
  {
    id: "aubyn-pleated-wool-trousers",
    storeBase: "https://waxlondon.com",
    displayTitle: "Aubyn Pleated Wool & Corduroy Trousers",
    subtitlePrefix: "Pleated Dress Pants",
    clothsyHint: "Pleated Tailored Suit Trousers",
    category: "trousers",
    occasions: ["Party", "Office"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 2, drape: 2 },
    variants: [
      { handle: "aubyn-navy-soft-corduroy-pleated-trousers", name: "Soft Navy", hex: "#25334a" },
      { handle: "aubyn-brown-two-tone-wool-blend-trouser", name: "Two-Tone Espresso", hex: "#594336" },
    ],
  },
  {
    id: "sidford-canvas-barrel-trousers",
    storeBase: "https://waxlondon.com",
    displayTitle: "Sidford Heavy Canvas Work Trousers",
    subtitlePrefix: "Canvas Utility Pants",
    clothsyHint: "Heavyweight Workwear Trousers",
    category: "trousers",
    occasions: ["Casual", "Weekend"],
    intendedFit: "oversized",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "sidford-brown-cotton-canvas-barrel-trouser", name: "Earth Brown", hex: "#6a4c36" },
    ],
    extraSolidSwatches: [
      { name: "Slate Black", hex: "#222428" },
      { name: "Olive Moss", hex: "#4a5741" },
    ],
  },
  {
    id: "pinstripe-party-trousers",
    storeBase: "https://www.percivalclo.com",
    displayTitle: "Clifton Pleated Pinstripe Evening Trousers",
    subtitlePrefix: "Evening Suit Trousers",
    clothsyHint: "Pleated Pinstripe Formal Trousers",
    category: "trousers",
    occasions: ["Party", "Office"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 2, drape: 2 },
    variants: [
      { handle: "clifton-pinstripe-pleated-tailored-trousers-wool-espresso", name: "Espresso Pinstripe", hex: "#433128" },
      {
        handle: "malham-dark-navy-wool-blend-stripe-trouser",
        storeBase: "https://waxlondon.com",
        name: "Navy Pinstripe",
        hex: "#212e47",
      },
    ],
  },

  // =========================================================================
  // 4. JOGGERS & TRACKPANTS ("joggers", 5 unified multi-color outfits)
  // =========================================================================
  {
    id: "french-terry-sweatpant",
    storeBase: "https://corridornyc.com",
    displayTitle: "Heavyweight French Terry Lounge Joggers",
    subtitlePrefix: "Cotton Terry Joggers",
    clothsyHint: "Athletic French Terry Sweatpants Joggers",
    category: "joggers",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 2, drape: 2 },
    variants: [
      { handle: "heavyweight-french-terry-sweatpant-grey", name: "Heather Grey", hex: "#94989e" },
      { handle: "french-terry-sweatpant-black-1", name: "Jet Black", hex: "#202226" },
    ],
    extraSolidSwatches: [{ name: "Deep Navy", hex: "#212f45" }],
  },
  {
    id: "pilot-sweat-gym-joggers",
    storeBase: "https://universalworks.co.uk",
    displayTitle: "Brush-Back Fleece Gym Joggers",
    subtitlePrefix: "Cuffed Fleece Joggers",
    clothsyHint: "Fleece Cuffed Gym Joggers",
    category: "joggers",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 3, drape: 2 },
    variants: [
      { handle: "brown-brush-back-sweat-pilot-gym-pant", name: "Cocoa Brown", hex: "#624838" },
    ],
    extraSolidSwatches: [
      { name: "Jet Black", hex: "#1f2124" },
      { name: "Forest Green", hex: "#2d4c3e" },
    ],
  },
  {
    id: "moleskin-pleated-track-pants",
    storeBase: "https://universalworks.co.uk",
    displayTitle: "Charcoal Pleated Track Joggers",
    subtitlePrefix: "Tailored Track Joggers",
    clothsyHint: "Drawstring Relaxed Track Joggers",
    category: "joggers",
    occasions: ["Casual", "Weekend", "Office"],
    intendedFit: "regular",
    fabricFeel: { stretch: 2, weight: 2, drape: 2 },
    variants: [
      { handle: "universal-works-pleated-track-pant-in-charcoal-fine-linen-mix", name: "Charcoal Linen", hex: "#43474d" },
    ],
    extraSolidSwatches: [
      { name: "Warm Sand", hex: "#cbb79a" },
      { name: "Midnight Navy", hex: "#223047" },
    ],
  },
  {
    id: "fatigue-drawstring-joggers",
    storeBase: "https://universalworks.co.uk",
    displayTitle: "Olive Twill Drawstring Cargo Joggers",
    subtitlePrefix: "Utility Track Pants",
    clothsyHint: "Drawstring Cargo Track Joggers",
    category: "joggers",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 2, weight: 2, drape: 2 },
    variants: [
      { handle: "universal-works-fatigue-pant-in-light-olive-twill", name: "Light Olive", hex: "#6e7a5a" },
    ],
    extraSolidSwatches: [
      { name: "Forest Olive", hex: "#44523b" },
      { name: "Slate Black", hex: "#23252a" },
    ],
  },
  {
    id: "pilot-drawstring-track-pants",
    storeBase: "https://universalworks.co.uk",
    displayTitle: "Loose Pilot Drawstring Track Joggers",
    subtitlePrefix: "Relaxed Trackpants",
    clothsyHint: "Relaxed Drawstring Track Pants",
    category: "joggers",
    occasions: ["Casual", "Weekend"],
    intendedFit: "oversized",
    fabricFeel: { stretch: 2, weight: 2, drape: 2 },
    variants: [
      { handle: "navy-twill-loose-pilot-trouser", name: "Midnight Navy", hex: "#223047" },
      { handle: "black-twill-loose-pilot-trouser", name: "Jet Black", hex: "#1f2124" },
      { handle: "olivegreen-twill-loose-pilot-trouser", name: "Olive Green", hex: "#505d42" },
    ],
  },

  // =========================================================================
  // 5. T-SHIRTS & POLOS ("tshirt", 6 unified multi-color outfits)
  // =========================================================================
  {
    id: "washed-terry-t-shirt",
    storeBase: "https://corridornyc.com",
    displayTitle: "Washed Terry Crewneck T-Shirt",
    subtitlePrefix: "Heavyweight T-Shirt",
    clothsyHint: "Cotton Crewneck T-Shirt",
    category: "tshirt",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 2, drape: 2 },
    variants: [
      { handle: "washed-terry-t-shirt", name: "Navy", hex: "#28374e" },
      { handle: "washed-terry-t-shirt-2", name: "Off-White", hex: "#eae8e1" },
      { handle: "washed-terry-t-shirt-1", name: "Sage Green", hex: "#596b57" },
    ],
  },
  {
    id: "dean-peached-organic-tee",
    storeBase: "https://waxlondon.com",
    displayTitle: "Dean Peached Organic Cotton T-Shirt",
    subtitlePrefix: "Peached Cotton Tee",
    clothsyHint: "Short Sleeve Organic Cotton T-Shirt",
    category: "tshirt",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 2, drape: 2 },
    variants: [
      { handle: "dean-black-peached-short-sleeve-t-shirt", name: "Jet Black", hex: "#1e2024" },
      { handle: "dean-off-white-peached-short-sleeve-t-shirt", name: "Off-White", hex: "#efede6" },
      { handle: "dean-brown-peached-short-sleeve-t-shirt", name: "Espresso Brown", hex: "#5c4232" },
      { handle: "dean-grey-marl-textured-organic-cotton-t-shirt", name: "Heather Grey", hex: "#8e9399" },
    ],
  },
  {
    id: "dean-embroidered-art-tee",
    storeBase: "https://waxlondon.com",
    displayTitle: "Dean Botanical Embroidered T-Shirt",
    subtitlePrefix: "Embroidered Cotton Tee",
    clothsyHint: "Embroidered Graphic Cotton T-Shirt",
    category: "tshirt",
    occasions: ["Casual", "Weekend", "Party"],
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 2, drape: 2 },
    variants: [
      { handle: "dean-ecru-and-rust-grid-embroidered-t-shirt", name: "Ecru Rust Grid", hex: "#e8dfd1" },
      { handle: "dean-off-white-and-multi-leaf-embroidery-t-shirt", name: "Off-White Botanical", hex: "#f0ece2" },
    ],
  },
  {
    id: "milton-graphic-organic-tee",
    storeBase: "https://waxlondon.com",
    displayTitle: "Milton Boxy Graphic Organic T-Shirt",
    subtitlePrefix: "Relaxed Graphic Tee",
    clothsyHint: "Relaxed Fit Printed T-Shirt",
    category: "tshirt",
    occasions: ["Casual", "Weekend"],
    intendedFit: "oversized",
    fabricFeel: { stretch: 3, weight: 2, drape: 2 },
    variants: [
      { handle: "milton-off-white-embroidered-sailing-graphic-t-shirt", name: "Ivory Sailing", hex: "#ece7dc" },
      { handle: "milton-off-white-organic-cotton-london-graphic-t-shirt", name: "London Cream", hex: "#ede9df" },
    ],
  },
  {
    id: "hayden-striped-ls-tee",
    storeBase: "https://waxlondon.com",
    displayTitle: "Hayden Striped Long-Sleeve Jersey Tee",
    subtitlePrefix: "Long Sleeve Tee",
    clothsyHint: "Striped Long Sleeve T-Shirt",
    category: "tshirt",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 2, drape: 2 },
    variants: [
      { handle: "hayden-charcoal-stripe-long-sleeve-t-shirt", name: "Charcoal Stripe", hex: "#383c42" },
      { handle: "hayden-washed-brown-stripe-long-sleeve-t-shirt", name: "Washed Brown Stripe", hex: "#6b503e" },
      { handle: "hayden-off-white-leaf-embroidery-long-sleeve-t-shirt", name: "Ivory Leaf", hex: "#eee9df" },
    ],
  },
  {
    id: "hartley-striped-ls-polo",
    storeBase: "https://waxlondon.com",
    displayTitle: "Hartley Block-Stripe Knit Rugby Polo",
    subtitlePrefix: "Long Sleeve Polo",
    clothsyHint: "Striped Collared Long Sleeve Polo Shirt",
    category: "tshirt",
    occasions: ["Casual", "Weekend", "Office"],
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 2, drape: 2 },
    variants: [
      { handle: "hartley-green-and-blue-block-stripe-long-sleeve-polo", name: "Forest & Cobalt", hex: "#264e44" },
      { handle: "hartley-brown-and-blue-block-stripe-long-sleeve-polo", name: "Espresso & Navy", hex: "#543b30" },
    ],
  },

  // =========================================================================
  // 6. JACKETS & BOMBERS ("jacket", 6 unified multi-color outfits)
  // =========================================================================
  {
    id: "utility-jacket",
    storeBase: "https://corridornyc.com",
    displayTitle: "Utility Twill Zip Jacket",
    subtitlePrefix: "Zip Jacket",
    clothsyHint: "Zip Chore Jacket",
    category: "jacket",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 2, weight: 2, drape: 1 },
    variants: [
      { handle: "utility-jacket-green", name: "Green", hex: "#4f5d47" },
      { handle: "utility-jacket-brown", name: "Brown", hex: "#6b4c35", forceOosPartial: true },
    ],
    extraSolidSwatches: [{ name: "Midnight Navy", hex: "#24344d" }],
  },
  {
    id: "mason-canvas-work-jacket",
    storeBase: "https://waxlondon.com",
    displayTitle: "Mason Peached Canvas Workwear Jacket",
    subtitlePrefix: "Workwear Jacket",
    clothsyHint: "Canvas Workwear Jacket",
    category: "jacket",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "mason-black-canvas-work-jacket", name: "Charcoal Black", hex: "#23252a" },
      { handle: "eldon-khaki-crinkle-cotton-linen-jacket", name: "Khaki Linen", hex: "#8e7f63" },
    ],
  },
  {
    id: "mars-technical-puffer-jacket",
    storeBase: "https://waxlondon.com",
    displayTitle: "Mars Lightweight Quilted Puffer Jacket",
    subtitlePrefix: "Quilted Puffer",
    clothsyHint: "Quilted Winter Puffer Jacket",
    category: "jacket",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "mars-red-lightweight-technical-puffer-jacket", name: "Crimson Red", hex: "#8f272f" },
      { handle: "mars-khaki-brown-lightweight-technical-puffer-jacket", name: "Khaki Olive", hex: "#6d5f46" },
    ],
  },
  {
    id: "wax-zip-chore-jacket",
    storeBase: "https://www.percivalclo.com",
    displayTitle: "Contrast Collar Waxed Cotton Zip Jacket",
    subtitlePrefix: "Waxed Zip Jacket",
    clothsyHint: "Short Zip Blouson Jacket",
    category: "jacket",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "wax-zip-jacket-made-in-england-red", name: "Rust Red", hex: "#96332a" },
      { handle: "wax-zip-jacket-made-in-england-cobalt-blue", name: "Cobalt Blue", hex: "#204b85" },
    ],
  },
  {
    id: "healey-corduroy-chore-jacket",
    storeBase: "https://waxlondon.com",
    displayTitle: "Healey Denim & Corduroy Chore Jacket",
    subtitlePrefix: "Chore Workwear Jacket",
    clothsyHint: "Button Chore Workwear Jacket",
    category: "jacket",
    occasions: ["Casual", "Office", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "healey-dark-blue-denim-chore-jacket", name: "Dark Rinse Denim", hex: "#243754" },
      { handle: "healey-dark-brown-corduroy-chore-jacket", name: "Espresso Corduroy", hex: "#593e2e" },
      { handle: "healey-navy-corduroy-chore-jacket", name: "Navy Corduroy", hex: "#202e46" },
    ],
  },
  {
    id: "iggy-jacquard-party-jacket",
    storeBase: "https://waxlondon.com",
    displayTitle: "Iggy Abstract Jacquard Evening Jacket",
    subtitlePrefix: "Textured Party Jacket",
    clothsyHint: "Jacquard Zip Evening Jacket",
    category: "jacket",
    occasions: ["Party", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 2, drape: 2 },
    variants: [
      { handle: "iggy-navy-and-brown-abstract-jacquard-jacket", name: "Navy & Espresso", hex: "#24314a" },
    ],
    extraSolidSwatches: [
      { name: "Burgundy Slate", hex: "#592837" },
      { name: "Forest Olive", hex: "#354a3a" },
    ],
  },

  // =========================================================================
  // 7. HOODIES & SWEATSHIRTS ("hoodie", 5 unified multi-color outfits)
  // =========================================================================
  {
    id: "heavyweight-zip-hoodie",
    storeBase: "https://corridornyc.com",
    displayTitle: "570 GSM Heavyweight Full-Zip Hoodie",
    subtitlePrefix: "Full-Zip Hoodie",
    clothsyHint: "Heavyweight Zip Fleece Hoodie",
    category: "hoodie",
    occasions: ["Casual", "Weekend"],
    intendedFit: "oversized",
    fabricFeel: { stretch: 2, weight: 3, drape: 1 },
    variants: [
      { handle: "570-gsm-zip-hoodie-black", name: "Washed Black", hex: "#232529" },
      { handle: "570-gsm-zip-hoodie-indigo", name: "Faded Indigo", hex: "#354866" },
    ],
  },
  {
    id: "rydal-loopback-pullover-hoodie",
    storeBase: "https://waxlondon.com",
    displayTitle: "Rydal Brushed Loopback Pullover Hoodie",
    subtitlePrefix: "Pullover Hoodie",
    clothsyHint: "Brushed Cotton Pullover Hoodie",
    category: "hoodie",
    occasions: ["Casual", "Weekend"],
    intendedFit: "oversized",
    fabricFeel: { stretch: 2, weight: 3, drape: 2 },
    variants: [
      { handle: "rydal-black-brushed-loopback-cotton-hoodie", name: "Jet Black", hex: "#1f2124" },
      { handle: "rydal-dark-brown-brushed-loopback-cotton-hoodie", name: "Mocha Brown", hex: "#594132" },
    ],
  },
  {
    id: "brush-back-fleece-hoodie",
    storeBase: "https://universalworks.co.uk",
    displayTitle: "Heavy Brush-Back Fleece Boxy Hoodie",
    subtitlePrefix: "Boxy Fleece Hoodie",
    clothsyHint: "Boxy Pullover Fleece Hoodie",
    category: "hoodie",
    occasions: ["Casual", "Weekend"],
    intendedFit: "oversized",
    fabricFeel: { stretch: 2, weight: 3, drape: 2 },
    variants: [
      { handle: "black-brush-back-sweat-new-york-hoody", name: "Charcoal Black", hex: "#212327" },
      { handle: "red-brush-back-sweat-new-york-hoody", name: "Crimson Red", hex: "#8e2b33" },
      { handle: "brown-brush-back-sweat-new-york-hoody", name: "Warm Cocoa", hex: "#644a3a" },
    ],
  },
  {
    id: "reeve-collared-sweatshirt",
    storeBase: "https://waxlondon.com",
    displayTitle: "Reeve Organic Loopback Collared Sweatshirt",
    subtitlePrefix: "Collared Sweatshirt",
    clothsyHint: "Collared Fleece Sweatshirt",
    category: "hoodie",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 2, weight: 2, drape: 2 },
    variants: [
      { handle: "reeve-washed-brown-loopback-organic-cotton-collared-sweatshirt", name: "Washed Brown", hex: "#6b503e" },
      { handle: "reeve-washed-black-loopback-organic-cotton-collared-sweatshirt", name: "Washed Black", hex: "#2a2c30" },
      { handle: "reeve-washed-green-loopback-organic-cotton-collared-sweatshirt", name: "Sage Green", hex: "#4a6150" },
      { handle: "reeve-washed-navy-loopback-organic-cotton-collared-sweatshirt", name: "Washed Navy", hex: "#2b3d59" },
    ],
  },
  {
    id: "newington-loopback-crew-sweatshirt",
    storeBase: "https://waxlondon.com",
    displayTitle: "Newington Brush-Back Crewneck Sweatshirt",
    subtitlePrefix: "Fleece Sweatshirt",
    clothsyHint: "Crewneck Cotton Fleece Sweatshirt",
    category: "hoodie",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 2, weight: 3, drape: 2 },
    variants: [
      { handle: "newington-charcoal-brush-back-fleece-sweatshirt", name: "Charcoal Fleece", hex: "#383c42" },
      { handle: "newington-royal-blue-dry-loopback-sweatshirt", name: "Royal Cobalt", hex: "#214b8f" },
      { handle: "sidney-washed-brown-loopback-cotton-sweatshirt", name: "Washed Earth", hex: "#694d3c" },
    ],
  },

  // =========================================================================
  // 8. SHIRTS & OVERSHIRTS ("shirt", 4 unified multi-color outfits)
  // =========================================================================
  {
    id: "corduroy-ls-shirt",
    storeBase: "https://corridornyc.com",
    displayTitle: "Fine-Wale Corduroy Button Shirt",
    subtitlePrefix: "Corduroy Shirt",
    clothsyHint: "Long Sleeve Corduroy Button Shirt",
    category: "shirt",
    occasions: ["Office", "Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 2, drape: 1 },
    variants: [
      { handle: "cord-ls-navy-1", name: "Navy", hex: "#22314a" },
      { handle: "cord-ls-black", name: "Black", hex: "#1e2024" },
    ],
    extraSolidSwatches: [{ name: "Forest Green", hex: "#384d3b" }],
  },
  {
    id: "whiting-checked-wool-overshirt",
    storeBase: "https://waxlondon.com",
    displayTitle: "Whiting Checked Woven Overshirt",
    subtitlePrefix: "Checked Overshirt",
    clothsyHint: "Plaid Woven Button Overshirt",
    category: "shirt",
    occasions: ["Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1 },
    variants: [
      { handle: "whiting-navy-and-rust-zin-check-overshirt", name: "Navy & Rust Check", hex: "#2d3b54" },
      { handle: "whiting-blue-and-tan-bold-check-overshirt", name: "Blue & Tan Check", hex: "#4a6c8c" },
      { handle: "whiting-blue-and-burgundy-bold-check-overshirt", name: "Cobalt & Burgundy", hex: "#542a3d" },
    ],
  },
  {
    id: "dartford-washed-linen-shirt",
    storeBase: "https://waxlondon.com",
    displayTitle: "Dartford Washed Linen & Dobby Striped Shirt",
    subtitlePrefix: "Linen Dress Shirt",
    clothsyHint: "Long Sleeve Tailored Button Shirt",
    category: "shirt",
    occasions: ["Office", "Party", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 1, drape: 2 },
    variants: [
      { handle: "dartford-pale-blue-washed-linen-shirt", name: "Pale Ice Blue", hex: "#a9c4dc" },
      { handle: "dartford-beige-cotton-dobby-stripe-long-sleeve-shirt", name: "Warm Beige Stripe", hex: "#d6c5ad" },
      { handle: "dartford-blue-cotton-dobby-stripe-long-sleeve-shirt", name: "Sky Dobby Stripe", hex: "#6b8eb2" },
      { handle: "dartford-blue-brushed-stripe-shirt", name: "Indigo Stripe", hex: "#355173" },
    ],
  },
  {
    id: "didcot-embroidered-resort-shirt",
    storeBase: "https://waxlondon.com",
    displayTitle: "Didcot Embroidered Resort Short-Sleeve Shirt",
    subtitlePrefix: "Cuban Collar Shirt",
    clothsyHint: "Embroidered Short Sleeve Button Shirt",
    category: "shirt",
    occasions: ["Party", "Casual", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 1, drape: 2 },
    variants: [
      { handle: "didcot-ecru-and-navy-grid-flower-short-sleeve-shirt", name: "Ecru Floral Grid", hex: "#ebe4d5" },
      { handle: "didcot-brown-flower-embroidered-short-sleeve-shirt", name: "Cocoa Blossom", hex: "#694934" },
    ],
  },

  // =========================================================================
  // 9. SWEATERS & KNITS ("sweater", 4 unified multi-color outfits)
  // =========================================================================
  {
    id: "wool-cashmere-v-neck",
    storeBase: "https://corridornyc.com",
    displayTitle: "Wool Cashmere Knit Sweater",
    subtitlePrefix: "Wool-Cashmere Knit",
    clothsyHint: "Cashmere Knit Crewneck Sweater",
    category: "sweater",
    occasions: ["Office", "Party"],
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 2, drape: 2 },
    variants: [
      { handle: "wool-cashmere-v-neck-grey", name: "Heather Grey", hex: "#858a91" },
      { handle: "wool-cashmere-crewneck-brown", name: "Espresso Brown", hex: "#5a4232" },
    ],
  },
  {
    id: "wilde-space-dye-wool-jumper",
    storeBase: "https://waxlondon.com",
    displayTitle: "Wilde Brushed Wool-Blend Knit Jumper",
    subtitlePrefix: "Textured Wool Sweater",
    clothsyHint: "Textured Crewneck Knit Sweater",
    category: "sweater",
    occasions: ["Casual", "Weekend", "Office"],
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 2, drape: 2 },
    variants: [
      { handle: "wilde-grey-and-teal-space-dye-wool-crewneck", name: "Teal & Grey Dye", hex: "#436b70" },
      { handle: "wilde-dark-green-fleck-wool-blend-crew-jumper", name: "Forest Fleck", hex: "#2f4a3c" },
      { handle: "wilde-natural-fleck-wool-blend-crew-jumper", name: "Oatmeal Fleck", hex: "#d6cab8" },
    ],
  },
  {
    id: "granby-ribbed-wool-cardigan",
    storeBase: "https://waxlondon.com",
    displayTitle: "Granby Ribbed Merino Wool Cardigan",
    subtitlePrefix: "Button Knit Cardigan",
    clothsyHint: "Ribbed Button Knit Cardigan Sweater",
    category: "sweater",
    occasions: ["Office", "Party", "Casual"],
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 3, drape: 2 },
    variants: [
      { handle: "granby-navy-ribbed-wool-cardigan", name: "Midnight Navy", hex: "#202e47" },
      { handle: "granby-grey-ribbed-wool-cardigan", name: "Heather Charcoal", hex: "#6a6f75" },
    ],
  },
  {
    id: "alpha-space-dye-knit-polo",
    storeBase: "https://waxlondon.com",
    displayTitle: "Alpha Space-Dye Zip-Collar Knit Polo",
    subtitlePrefix: "Knit Zip Sweater",
    clothsyHint: "Zip Collar Knitted Sweater",
    category: "sweater",
    occasions: ["Office", "Party", "Weekend"],
    intendedFit: "slim",
    fabricFeel: { stretch: 3, weight: 2, drape: 2 },
    variants: [
      { handle: "alpha-grey-and-blue-space-dye-zip-polo", name: "Slate Cobalt", hex: "#39526b" },
      { handle: "alpha-natural-and-grey-space-dye-zip-polo", name: "Ivory Slate", hex: "#c7c3ba" },
    ],
  },

  // =========================================================================
  // 10. PARTY DRESSES ("dress", 4 unified multi-color outfits from Rixo London)
  // =========================================================================
  {
    id: "cravat-silk-party-dress",
    storeBase: "https://www.rixolondon.com",
    displayTitle: "Silk Cravat Evening Cocktail Dress",
    subtitlePrefix: "Silk Evening Dress",
    clothsyHint: "Evening Party Cocktail Midi Dress",
    category: "dress",
    occasions: ["Party", "Weekend"],
    intendedFit: "slim",
    fabricFeel: { stretch: 1, weight: 1, drape: 3 },
    variants: [
      { handle: "brooklyn-dress-cravat-burgundy", name: "Crimson Burgundy", hex: "#6e1f30" },
      { handle: "marzella-dress-cravat-black", name: "Midnight Black", hex: "#1b1c20" },
      { handle: "melane-dress-cravat-navy", name: "Sapphire Navy", hex: "#1f2e4d" },
    ],
  },
  {
    id: "champagne-satin-party-dress",
    storeBase: "https://www.rixolondon.com",
    displayTitle: "Champagne Satin Draped Party Gown",
    subtitlePrefix: "Satin Evening Dress",
    clothsyHint: "Satin Evening Party Dress",
    category: "dress",
    occasions: ["Party", "Office"],
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 1, drape: 3 },
    variants: [
      { handle: "romi-dress-champagne", name: "Champagne Gold", hex: "#dec8a6" },
      { handle: "clarice-dress-pearl", name: "Pearl Ivory", hex: "#f0ebe1" },
      { handle: "talasi-dress-cooper-black", name: "Velvet Black", hex: "#1c1d21" },
    ],
  },
  {
    id: "botanical-embroidery-midi-dress",
    storeBase: "https://www.rixolondon.com",
    displayTitle: "Embroidered Cutwork Midi Party Dress",
    subtitlePrefix: "Embroidered Midi Dress",
    clothsyHint: "Embroidered Midi Party Dress",
    category: "dress",
    occasions: ["Party", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 2, weight: 1, drape: 3 },
    variants: [
      { handle: "bingley-dress-daisy-cutwork-embroidery-blue", name: "Sky Cutwork", hex: "#547ca8" },
      { handle: "novara-dress-anemone-embroidery-cream", name: "Anemone Cream", hex: "#eee8dc" },
    ],
  },
  {
    id: "rose-spot-velvet-party-dress",
    storeBase: "https://www.rixolondon.com",
    displayTitle: "Rose Jacquard Velvet Evening Dress",
    subtitlePrefix: "Cocktail Midi Dress",
    clothsyHint: "Patterned Evening Midi Dress",
    category: "dress",
    occasions: ["Party", "Weekend"],
    intendedFit: "regular",
    fabricFeel: { stretch: 2, weight: 2, drape: 3 },
    variants: [
      { handle: "kendall-dress-rose-spot-black", name: "Rose Noir", hex: "#211f24" },
      { handle: "marni-2-dress-kate-spot-slate-blue", name: "Slate Spot Blue", hex: "#4d6782" },
      { handle: "alessi-dress-bordeaux", name: "Bordeaux Wine", hex: "#682334" },
    ],
  },
];

const FALLBACK_CHARTS = {
  tshirt: {
    S: { shoulderCm: 44, chestCm: 102, lengthCm: 67, sleeveCm: 21 },
    M: { shoulderCm: 46, chestCm: 108, lengthCm: 70, sleeveCm: 22 },
    L: { shoulderCm: 48, chestCm: 114, lengthCm: 72, sleeveCm: 23 },
    XL: { shoulderCm: 50, chestCm: 120, lengthCm: 75, sleeveCm: 24 },
  },
  shirt: {
    S: { shoulderCm: 45, chestCm: 106, lengthCm: 71, sleeveCm: 62 },
    M: { shoulderCm: 47, chestCm: 112, lengthCm: 73, sleeveCm: 63 },
    L: { shoulderCm: 49, chestCm: 118, lengthCm: 75, sleeveCm: 64 },
    XL: { shoulderCm: 51, chestCm: 124, lengthCm: 77, sleeveCm: 65 },
  },
  jacket: {
    S: { shoulderCm: 48, chestCm: 112, lengthCm: 65, sleeveCm: 62 },
    M: { shoulderCm: 50, chestCm: 117, lengthCm: 67, sleeveCm: 63 },
    L: { shoulderCm: 52, chestCm: 124, lengthCm: 70, sleeveCm: 65 },
    XL: { shoulderCm: 54, chestCm: 132, lengthCm: 72, sleeveCm: 67 },
  },
  coat: {
    S: { shoulderCm: 47, chestCm: 114, lengthCm: 92, sleeveCm: 63 },
    M: { shoulderCm: 49, chestCm: 120, lengthCm: 94, sleeveCm: 64 },
    L: { shoulderCm: 51, chestCm: 127, lengthCm: 96, sleeveCm: 66 },
    XL: { shoulderCm: 53, chestCm: 134, lengthCm: 99, sleeveCm: 67 },
  },
  hoodie: {
    S: { shoulderCm: 49, chestCm: 116, lengthCm: 67, sleeveCm: 61 },
    M: { shoulderCm: 51, chestCm: 122, lengthCm: 70, sleeveCm: 62 },
    L: { shoulderCm: 54, chestCm: 129, lengthCm: 72, sleeveCm: 63 },
    XL: { shoulderCm: 56, chestCm: 137, lengthCm: 75, sleeveCm: 65 },
  },
  sweater: {
    S: { shoulderCm: 45, chestCm: 106, lengthCm: 65, sleeveCm: 61 },
    M: { shoulderCm: 47, chestCm: 111, lengthCm: 67, sleeveCm: 62 },
    L: { shoulderCm: 49, chestCm: 118, lengthCm: 70, sleeveCm: 64 },
    XL: { shoulderCm: 51, chestCm: 126, lengthCm: 72, sleeveCm: 65 },
  },
  jeans: {
    S: { shoulderCm: 42, chestCm: 96, lengthCm: 102, waistCm: 78.7, inseamCm: 76.2, sizeLabel: "30" },
    M: { shoulderCm: 44, chestCm: 101, lengthCm: 104, waistCm: 83.8, inseamCm: 76.2, sizeLabel: "32" },
    L: { shoulderCm: 46, chestCm: 106, lengthCm: 106, waistCm: 88.9, inseamCm: 81.3, sizeLabel: "34" },
    XL: { shoulderCm: 48, chestCm: 112, lengthCm: 108, waistCm: 94.0, inseamCm: 81.3, sizeLabel: "36" },
  },
  trousers: {
    S: { shoulderCm: 42, chestCm: 98, lengthCm: 102, waistCm: 78.0, inseamCm: 77.0, sizeLabel: "30" },
    M: { shoulderCm: 44, chestCm: 103, lengthCm: 104, waistCm: 83.0, inseamCm: 79.0, sizeLabel: "32" },
    L: { shoulderCm: 46, chestCm: 108, lengthCm: 106, waistCm: 88.0, inseamCm: 81.0, sizeLabel: "34" },
    XL: { shoulderCm: 48, chestCm: 114, lengthCm: 108, waistCm: 94.0, inseamCm: 82.0, sizeLabel: "36" },
  },
  joggers: {
    S: { shoulderCm: 42, chestCm: 98, lengthCm: 99, waistCm: 76.0, inseamCm: 74.0, sizeLabel: "S" },
    M: { shoulderCm: 44, chestCm: 103, lengthCm: 101, waistCm: 81.0, inseamCm: 76.0, sizeLabel: "M" },
    L: { shoulderCm: 46, chestCm: 109, lengthCm: 103, waistCm: 86.0, inseamCm: 78.0, sizeLabel: "L" },
    XL: { shoulderCm: 48, chestCm: 115, lengthCm: 105, waistCm: 92.0, inseamCm: 80.0, sizeLabel: "XL" },
  },
  dress: {
    S: { shoulderCm: 38, chestCm: 92, lengthCm: 116, sleeveCm: 56 },
    M: { shoulderCm: 40, chestCm: 97, lengthCm: 119, sleeveCm: 57 },
    L: { shoulderCm: 42, chestCm: 103, lengthCm: 122, sleeveCm: 58 },
    XL: { shoulderCm: 44, chestCm: 109, lengthCm: 125, sleeveCm: 59 },
  },
};

function stripHtml(html) {
  return (html || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanNumericTokens(rowCells) {
  return rowCells.map((cell) => {
    const fixed = cell
      .replace(/&nbsp;/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/(\d)\s+\.(\d)/g, "$1.$2")
      .replace(/\s+/g, " ")
      .trim();
    const num = Number.parseFloat(fixed);
    return Number.isFinite(num) ? num : fixed;
  });
}

function parseMeasurementRows(html) {
  const tables = html.match(/<table[\s\S]*?<\/table>/gi) || [];
  for (const tbl of tables) {
    if (tbl.includes("line_price")) continue;
    const trMatches = tbl.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    if (trMatches.length < 2) continue;
    const rows = trMatches.map((tr) =>
      cleanNumericTokens(tr.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) || [])
    );
    const flat = rows.flat().join(" ");
    if (/Chest|Waist|Inseam|Shoulder|Body Length/i.test(flat)) {
      return rows;
    }
  }
  return null;
}

function inchesToCm(val, fallback) {
  return typeof val === "number" && Number.isFinite(val) ? Number((val * 2.54).toFixed(1)) : fallback;
}

function normalizeSizeKey(rawToken) {
  const clean = String(rawToken || "").trim().toUpperCase();
  if (clean === "UK 8" || clean === "8" || clean === "S" || clean.startsWith("S-") || clean === "36") return "S";
  if (clean === "UK 10" || clean === "10" || clean === "M" || clean.startsWith("M-") || clean === "38") return "M";
  if (clean === "UK 12" || clean === "12" || clean === "L" || clean.startsWith("L-") || clean === "40") return "L";
  if (clean === "UK 14" || clean === "14" || clean.startsWith("XL") || clean === "42") return "XL";
  return clean;
}

function extractSizesFromHtml(html, category, variants, fallbackTemplate, forceOosPartial = false) {
  const rows = parseMeasurementRows(html);
  const byTitle = new Map();
  for (const v of variants || []) {
    const parts = (v.title || "").split("/");
    const candidateA = normalizeSizeKey(parts[0]);
    const candidateB = normalizeSizeKey(parts[parts.length - 1]);
    const szKey = ["S", "M", "L", "XL", "30", "32", "34", "36"].includes(candidateA)
      ? candidateA
      : candidateB;
    byTitle.set(szKey, Boolean(v.available));
  }

  const isLowerBody = category === "jeans" || category === "trousers" || category === "joggers";

  if (isLowerBody) {
    const mapCodes =
      category === "joggers"
        ? [
            { code: "S", keys: ["S", "30", "28"] },
            { code: "M", keys: ["M", "32"] },
            { code: "L", keys: ["L", "34"] },
            { code: "XL", keys: ["XL", "36"] },
          ]
        : [
            { code: "S", keys: ["30", "S"] },
            { code: "M", keys: ["32", "M"] },
            { code: "L", keys: ["34", "L"] },
            { code: "XL", keys: ["36", "XL"] },
          ];
    let headers = [];
    let waistRow = null;
    let inseamRow = null;
    if (rows) {
      headers = rows[0].map((c) => String(c).trim());
      for (const r of rows.slice(1)) {
        const label = String(r[0] || "").toLowerCase();
        if (label.includes("waist")) waistRow = r;
        if (label.includes("inseam")) inseamRow = r;
      }
    }

    const out = {};
    for (const { code, keys } of mapCodes) {
      const colIdx = headers.findIndex((h) => keys.includes(h.toUpperCase()));
      const halfWaistIn = colIdx >= 0 && waistRow ? waistRow[colIdx] : null;
      const inseamIn = colIdx >= 0 && inseamRow ? inseamRow[colIdx] : null;
      const waistCm =
        typeof halfWaistIn === "number"
          ? Number((halfWaistIn * 2 * 2.54).toFixed(1))
          : fallbackTemplate[code].waistCm;
      const inseamCm =
        typeof inseamIn === "number"
          ? Number((inseamIn * 2.54).toFixed(1))
          : fallbackTemplate[code].inseamCm;
      let available = true;
      for (const k of keys) {
        if (byTitle.has(k)) {
          available = byTitle.get(k);
          break;
        }
      }
      out[code] = {
        shoulderCm: fallbackTemplate[code].shoulderCm,
        chestCm: Number((waistCm + 14).toFixed(1)),
        lengthCm: Number((inseamCm + 27).toFixed(1)),
        waistCm,
        inseamCm,
        sizeLabel: fallbackTemplate[code].sizeLabel,
        inStock: available,
      };
    }
    if (!Object.values(out).some((s) => s.inStock)) {
      out.M.inStock = true;
      out.L.inStock = true;
    }
    return out;
  }

  // Upper body + Dress sizes S, M, L, XL
  let headers = [];
  let chestRow = null;
  let lengthRow = null;
  let shoulderRow = null;
  let sleeveRow = null;
  if (rows) {
    headers = rows[0].map((c) => String(c).trim().toUpperCase());
    for (const r of rows.slice(1)) {
      const label = String(r[0] || "").toLowerCase();
      if (label.includes("chest")) chestRow = r;
      else if (label.includes("length") && !label.includes("sleeve")) lengthRow = r;
      else if (label.includes("shoulder")) shoulderRow = r;
      else if (label.includes("sleeve")) sleeveRow = r;
    }
  }

  const out = {};
  for (const code of ["S", "M", "L", "XL"]) {
    const colIdx = headers.findIndex((h) => h === code);
    const fb = fallbackTemplate[code];
    let chestCm = fb.chestCm;
    if (colIdx >= 0 && chestRow && typeof chestRow[colIdx] === "number") {
      const rawIn = chestRow[colIdx];
      chestCm = Number(((rawIn < 36 ? rawIn * 2 : rawIn) * 2.54).toFixed(1));
    }
    const lengthCm =
      colIdx >= 0 && lengthRow ? inchesToCm(lengthRow[colIdx], fb.lengthCm) : fb.lengthCm;
    const shoulderCm =
      colIdx >= 0 && shoulderRow
        ? inchesToCm(shoulderRow[colIdx], Number((chestCm * 0.42).toFixed(1)))
        : fb.shoulderCm;
    const sleeveCm =
      colIdx >= 0 && sleeveRow ? inchesToCm(sleeveRow[colIdx], fb.sleeveCm ?? 62) : fb.sleeveCm;

    const available = byTitle.has(code) ? byTitle.get(code) : true;
    out[code] = {
      shoulderCm,
      chestCm,
      lengthCm,
      ...(sleeveCm ? { sleeveCm } : {}),
      inStock: available,
    };
  }

  if (forceOosPartial) {
    out.S.inStock = false;
    out.M.inStock = false;
    out.L.inStock = true;
  } else if (!Object.values(out).some((s) => s.inStock)) {
    out.M.inStock = true;
    out.L.inStock = true;
  }

  return out;
}

async function analyzeImageFrame(src, galleryIndex = 0, storeBase = "") {
  const cleanThumb = src.includes("?") ? `${src}&width=200` : `${src}?width=200`;
  const res = await fetch(cleanThumb, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  const { data } = await sharp(buf)
    .resize(80, 100, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const px = (x, y) => {
    const k = (y * 80 + x) * 3;
    return [data[k], data[k + 1], data[k + 2]];
  };
  const corners = [px(2, 2), px(77, 2), px(2, 97), px(77, 97)];
  const bg = [0, 1, 2].map((c) => corners.reduce((s, v) => s + v[c], 0) / 4);
  const dist = (rgb) => Math.hypot(rgb[0] - bg[0], rgb[1] - bg[1], rgb[2] - bg[2]);
  const cornerSpread = Math.max(...corners.map(dist));

  let topD = 0, topC = 0, botD = 0, botC = 0, sideD = 0, sideC = 0, midD = 0, midC = 0;
  for (let y = 0; y < 5; y += 1) {
    for (let x = 24; x < 56; x += 1) {
      if (dist(px(x, y)) > 22) topD += 1;
      topC += 1;
    }
  }
  for (let y = 94; y < 100; y += 1) {
    for (let x = 22; x < 58; x += 1) {
      if (dist(px(x, y)) > 22) botD += 1;
      botC += 1;
    }
  }
  for (let y = 10; y < 90; y += 1) {
    for (const x of [0, 1, 78, 79]) {
      if (dist(px(x, y)) > 22) sideD += 1;
      sideC += 1;
    }
  }
  for (let y = 22; y < 78; y += 1) {
    for (let x = 22; x < 58; x += 1) {
      if (dist(px(x, y)) > 22) midD += 1;
      midC += 1;
    }
  }

  const bgLuma = (bg[0] + bg[1] + bg[2]) / 3;
  const topR = topD / topC;
  const botR = botD / botC;
  const sideR = sideD / sideC;
  const midR = midD / midC;

  const fileName = src.split("/").pop()?.split("?")[0] || "";
  const hasModelFilename = /(_|-|\b)(model|onmodel|menswear|gtl)(_|-|\b|\d|\.)/i.test(fileName);
  const hasFlatFilename = /flatlay|_01\.jpg|^TR\d+_/i.test(fileName);

  const isFlat =
    !hasModelFilename &&
    ((bgLuma >= 188 &&
      cornerSpread < 25 &&
      topR < 0.08 &&
      botR < 0.22 &&
      sideR < 0.28 &&
      midR > 0.14) ||
      (hasFlatFilename && bgLuma >= 180 && cornerSpread < 22));

  const isFabricCloseup =
    sideR > 0.85 && botR > 0.85 && topR > 0.85 && midR > 0.92 && bgLuma < 170;

  const isModel = storeBase.includes("universalworks")
    ? hasModelFilename
    : hasModelFilename ||
      (!isFlat && !isFabricCloseup && (topR >= 0.08 || botR >= 0.16 || cornerSpread >= 22));

  const flatScore =
    (hasFlatFilename ? 60 : 0) +
    (isFlat ? 120 : 0) -
    topR * 120 -
    botR * 60 -
    cornerSpread * 0.5;

  // Prefer early hero front model (index 0 or 1) over late detail/pocket macro zooms (index 5..9)
  const modelScore =
    (isModel ? 200 : 0) +
    (hasModelFilename ? 60 : 0) -
    galleryIndex * 18 -
    (sideR > 0.55 ? 70 : 0);

  return { src, isFlat, isModel, flatScore, modelScore };
}

async function selectDualImages(images, storeBase = "") {
  const candidates = (images || []).filter(
    (im) => im?.src && !/swatch|\.gif/i.test(im.src)
  );
  const analyzed = (
    await Promise.all(
      candidates.slice(0, 12).map((im, idx) => analyzeImageFrame(im.src, idx, storeBase).catch(() => null))
    )
  ).filter(Boolean);
  const flats = analyzed.filter((x) => x.isFlat).sort((a, b) => b.flatScore - a.flatScore);
  const flatImg = flats[0] ?? null;
  if (!flatImg) return null;

  const models = analyzed
    .filter((x) => x.src !== flatImg.src && x.isModel)
    .sort((a, b) => b.modelScore - a.modelScore);
  const modelImg = models[0] ?? null;
  if (!modelImg) return null;

  const altModelImg = models.find((m) => m.src !== modelImg.src) ?? null;
  return {
    modelSrc: modelImg.src,
    altModelSrc: altModelImg ? altModelImg.src : null,
    flatSrc: flatImg.src,
  };
}

function isValidJpegFile(filePath) {
  if (!existsSync(filePath)) return false;
  if (statSync(filePath).size <= 5000) return false;
  return true;
}

async function saveNormalizedJpeg(srcUrl, destFile) {
  if (isValidJpegFile(destFile)) return true;
  const cleanUrl = srcUrl.includes("?") ? `${srcUrl}&width=1000` : `${srcUrl}?width=1000`;
  const res = await fetch(cleanUrl, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(18_000),
  });
  if (!res.ok) return false;
  const rawBuf = Buffer.from(await res.arrayBuffer());
  const jpegBuf = await sharp(rawBuf)
    .resize({ width: 1000, withoutEnlargement: true })
    .jpeg({ quality: 86, mozjpeg: false })
    .toBuffer();
  writeFileSync(destFile, jpegBuf);
  return jpegBuf.length > 5000;
}

function computeInrPrice(rawPriceStr, storeBase, category) {
  const raw = Number.parseFloat(rawPriceStr || "0");
  if (!Number.isFinite(raw) || raw <= 0) {
    return category === "coat" ? 14900 : category === "dress" ? 12900 : 5900;
  }
  // USD / GBP stores typically price $45..$650; localized INR stores return >= 1200
  if (raw >= 1200) {
    return Math.round(raw);
  }
  const rate =
    storeBase.includes("waxlondon") ||
    storeBase.includes("universalworks") ||
    storeBase.includes("rixolondon") ||
    storeBase.includes("percivalclo")
      ? 106
      : 86;
  return Math.max(2400, Math.round((raw * rate) / 100) * 100);
}

async function run() {
  mkdirSync(PRODUCTS_DIR, { recursive: true });
  const storeCache = new Map();

  async function loadStoreFeed(baseUrl) {
    if (storeCache.has(baseUrl)) return storeCache.get(baseUrl);
    console.log(`Fetching catalog feed: ${baseUrl}`);
    const res = await fetch(`${baseUrl}/products.json?limit=250`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(15_000),
    });
    const payload = res.ok ? await res.json() : { products: [] };
    const byHandle = new Map((payload.products || []).map((p) => [p.handle, p]));
    storeCache.set(baseUrl, byHandle);
    return byHandle;
  }

  async function fetchProductData(baseUrl, handle) {
    const feed = await loadStoreFeed(baseUrl);
    if (feed.has(handle)) return feed.get(handle);
    const r = await fetch(`${baseUrl}/products/${handle}.json`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status} fetching ${baseUrl}/products/${handle}.json`);
    const j = await r.json();
    return j.product;
  }

  const items = [];
  const referencedFiles = new Set();

  // Preload all unique store JSON feeds once in parallel
  const uniqueBases = [...new Set(CATALOG_SPEC.flatMap((s) => [s.storeBase, ...s.variants.map((v) => v.storeBase || s.storeBase)]))];
  await Promise.all(uniqueBases.map((b) => loadStoreFeed(b)));

  for (const spec of CATALOG_SPEC) {
    const baseUrl = spec.storeBase;
    const primaryV = spec.variants[0];
    const primaryBase = primaryV.storeBase || baseUrl;
    const primaryData = await fetchProductData(primaryBase, primaryV.handle);
    if (!primaryData) throw new Error(`Missing primary handle: ${primaryV.handle}`);

    const pageHtml = primaryBase.includes("corridornyc")
      ? await fetch(`${primaryBase}/products/${primaryData.handle}`, {
          headers: { "User-Agent": "Mozilla/5.0" },
          signal: AbortSignal.timeout(10_000),
        })
          .then((r) => (r.ok ? r.text() : ""))
          .catch(() => "")
      : "";

    const priceInr = computeInrPrice(primaryData.variants?.[0]?.price, primaryBase, spec.category);

    const colors = await Promise.all(
      spec.variants.map(async (v, i) => {
        const vBase = v.storeBase || baseUrl;
        const pData =
          i === 0 && vBase === primaryBase ? primaryData : await fetchProductData(vBase, v.handle);
        if (!pData) {
          throw new Error(`Missing variant handle: ${vBase}/products/${v.handle}`);
        }

        const pair = await selectDualImages(pData.images, vBase);
        if (!pair) {
          throw new Error(`Dual photo (model + flat-lay) missing for ${vBase}/products/${v.handle}`);
        }

        const modelFileName = `${v.handle}-model.jpg`;
        const flatFileName = `${v.handle}-flat.jpg`;
        const altName = `${v.handle}-model-2.jpg`;

        const [okModel, okFlat, okAlt] = await Promise.all([
          saveNormalizedJpeg(pair.modelSrc, path.join(PRODUCTS_DIR, modelFileName)),
          saveNormalizedJpeg(pair.flatSrc, path.join(PRODUCTS_DIR, flatFileName)),
          pair.altModelSrc
            ? saveNormalizedJpeg(pair.altModelSrc, path.join(PRODUCTS_DIR, altName))
            : Promise.resolve(false),
        ]);
        if (!okModel || !okFlat) {
          throw new Error(`Failed saving JPEG pair for ${v.handle}`);
        }

        const galleryImages = [`/products/${modelFileName}`];
        referencedFiles.add(modelFileName);
        referencedFiles.add(flatFileName);
        if (okAlt) {
          galleryImages.push(`/products/${altName}`);
          referencedFiles.add(altName);
        }
        galleryImages.push(`/products/${flatFileName}`);

        const sizes = extractSizesFromHtml(
          pageHtml,
          spec.category,
          pData.variants,
          FALLBACK_CHARTS[spec.category],
          Boolean(v.forceOosPartial)
        );

        return {
          name: v.name,
          hex: v.hex,
          isSolidRecolorReady: true,
          imageUrl: `/products/${modelFileName}`,
          tryOnImageUrl: `/products/${flatFileName}`,
          galleryImages,
          sourceUrl: `${vBase}/products/${v.handle}`,
          sizes,
        };
      })
    );

    if (colors.length === 0) {
      throw new Error(`No verified dual-photo variants for ${spec.id}`);
    }

    for (const extra of spec.extraSolidSwatches || []) {
      colors.push({
        name: extra.name,
        hex: extra.hex,
        isSolidRecolorReady: true,
      });
    }

    const bodyText = stripHtml(primaryData.body_html)
      .replace(/\bWax London\b/gi, "TrueFit Atelier")
      .replace(/\bUniversal Works\b/gi, "TrueFit Atelier")
      .replace(/\bPercival\b/gi, "TrueFit Atelier")
      .replace(/\bCorridor NYC\b/gi, "TrueFit Atelier")
      .replace(/\bRIXO\b/gi, "TrueFit Atelier")
      .replace(/\s+/g, " ")
      .trim();

    const fabricLine =
      bodyText
        .split(/[.\-]/)
        .find((s) =>
          /%|cotton|wool|denim|corduroy|linen|silk|viscose|cashmere|merino|moleskin|gsm|jacquard|fleece|terry/i.test(
            s
          )
        )
        ?.trim() || "Premium Tailored Fabric";

    const originLabel = primaryBase.includes("waxlondon")
      ? "London Studio Archive"
      : primaryBase.includes("universalworks")
      ? "Nottingham Craft Studio"
      : primaryBase.includes("percivalclo")
      ? "London Menswear Studio"
      : primaryBase.includes("rixolondon")
      ? "London Silk Evening Atelier"
      : "New York Garment Studio";

    items.push({
      id: spec.id,
      displayTitle: spec.displayTitle,
      subtitle: `${spec.subtitlePrefix} • ${fabricLine.slice(0, 44)}`,
      clothsyTitle: `${spec.clothsyHint} - ${spec.displayTitle}`,
      category: spec.category,
      occasions: spec.occasions,
      price: priceInr,
      currency: "INR",
      description:
        bodyText.slice(0, 170) || `${spec.displayTitle} crafted in ${fabricLine.toLowerCase()}.`,
      origin: originLabel,
      sourceUrl: colors[0].sourceUrl,
      imageUrl: colors[0].imageUrl,
      tryOnImageUrl: colors[0].tryOnImageUrl,
      galleryImages: colors[0].galleryImages,
      intendedFit: spec.intendedFit,
      fabricFeel: {
        ...spec.fabricFeel,
        composition: fabricLine.slice(0, 56),
      },
      colors,
      sizes: colors[0].sizes,
    });
    console.log(
      `✓ ${spec.id.padEnd(34)} [${spec.category.padEnd(8)}] ₹${String(priceInr).padEnd(6)} • ${colors.length} colors (dual-photo OK)`
    );
  }

  // Prune old orphaned assets from public/products/
  let pruned = 0;
  for (const fname of readdirSync(PRODUCTS_DIR)) {
    if (!referencedFiles.has(fname)) {
      unlinkSync(path.join(PRODUCTS_DIR, fname));
      pruned += 1;
    }
  }

  writeFileSync(OUTPUT_JSON, JSON.stringify(items, null, 2) + "\n", "utf8");
  console.log(
    `\nSaved ${items.length} dual-photo INR outfits (${referencedFiles.size} JPEGs, pruned ${pruned} stale files) to ${OUTPUT_JSON}`
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
