import { ProductItem } from "@/types/truefit";

export interface HybridSearchResult {
  items: ProductItem[];
  totalMatches: number;
  querySummary: string | null;
  priceFilterLabel?: string | null;
  semanticTags: string[];
}

const SYNONYM_MAP: Record<string, string[]> = {
  tee: ["tshirt", "t-shirt", "polo"],
  tshirt: ["tshirt", "t-shirt", "tee", "polo"],
  "t-shirt": ["tshirt", "t-shirt", "tee"],
  polo: ["tshirt", "shirt", "sweater"],
  chino: ["trousers", "chinos", "twill"],
  chinos: ["trousers", "twill"],
  trouser: ["trousers", "pants", "slacks"],
  trousers: ["trousers", "pants", "chinos"],
  pant: ["trousers", "joggers", "jeans"],
  pants: ["trousers", "joggers", "jeans"],
  jogger: ["joggers", "sweatpant", "track", "fleece", "gym"],
  joggers: ["joggers", "sweatpant", "track", "fleece", "gym"],
  sweatpant: ["joggers", "fleece", "track"],
  sweatpants: ["joggers", "fleece", "track"],
  trackpant: ["joggers", "track", "pleated"],
  trackpants: ["joggers", "track", "pleated"],
  denim: ["jeans", "selvedge"],
  jean: ["jeans", "denim"],
  jeans: ["jeans", "denim"],
  blazer: ["coat", "blazer", "dinner", "suit", "party"],
  suit: ["coat", "trousers", "blazer", "dinner"],
  overcoat: ["coat", "trench", "mac", "wool"],
  trench: ["coat", "mac", "twill"],
  coat: ["coat", "blazer", "overcoat", "trench", "jacket"],
  gown: ["dress", "satin", "evening"],
  cocktail: ["dress", "party", "coat", "dinner"],
  dress: ["dress", "gown", "midi"],
  jumper: ["sweater", "knit", "wool"],
  cardigan: ["sweater", "knit", "button"],
  sweater: ["sweater", "knit", "cardigan", "wool", "cashmere"],
  sweatshirt: ["hoodie", "loopback", "fleece"],
  pullover: ["hoodie", "sweater"],
  hoodie: ["hoodie", "fleece", "zip", "sweatshirt"],
  overshirt: ["shirt", "plaid", "check", "corduroy"],
  shirt: ["shirt", "linen", "dobby", "corduroy", "overshirt"],
  bomber: ["jacket", "zip", "chore"],
  puffer: ["jacket", "quilted", "winter"],
  jacket: ["jacket", "chore", "puffer", "coat"],
  party: ["party", "cocktail", "dinner", "evening", "blazer", "dress"],
  office: ["office", "formal", "trousers", "blazer", "shirt", "linen"],
  formal: ["office", "party", "trousers", "blazer", "pinstripe", "coat"],
};

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "for",
  "with",
  "and",
  "or",
  "in",
  "on",
  "of",
  "me",
  "wear",
  "outfit",
  "clothes",
  "clothing",
  "rs",
  "inr",
  "rupees",
]);

interface ConceptDef {
  label: string;
  queryTerms: RegExp;
  productMatch: (p: ProductItem, text: string) => number;
}

// 8-D fashion intent & material concept axes
const CONCEPTS: ConceptDef[] = [
  {
    label: "Party & Evening",
    queryTerms: /\b(party|wedding|reception|cocktail|dinner|evening|night|date|festive|celebration|prom|gala)\b/i,
    productMatch: (p, txt) =>
      (p.occasions.includes("Party") ? 1.0 : 0) +
      (/\b(blazer|dinner|silk|satin|velvet|jacquard|pinstripe|embroid|cocktail)\b/i.test(txt) ? 0.6 : 0),
  },
  {
    label: "Office & Formal",
    queryTerms: /\b(office|work|formal|meeting|interview|business|smart|corporate|tailored)\b/i,
    productMatch: (p, txt) =>
      (p.occasions.includes("Office") ? 1.0 : 0) +
      (/\b(tailored|blazer|trouser|pinstripe|linen|chino|merino)\b/i.test(txt) ? 0.5 : 0),
  },
  {
    label: "Casual & Streetwear",
    queryTerms: /\b(casual|everyday|street|streetwear|weekend|hangout|college|daily|chill)\b/i,
    productMatch: (p, txt) =>
      (p.occasions.includes("Casual") || p.occasions.includes("Weekend") ? 0.9 : 0) +
      (/\b(denim|tee|hoodie|chore|canvas|graphic|washed)\b/i.test(txt) ? 0.45 : 0),
  },
  {
    label: "Summer Breathable",
    queryTerms: /\b(summer|hot|breathable|light|lightweight|beach|resort|vacation|tropical|sunny)\b/i,
    productMatch: (p, txt) =>
      (p.fabricFeel.weight === 1 ? 1.0 : p.fabricFeel.weight === 2 ? 0.35 : 0) +
      (/\b(linen|short-sleeve|resort|cuban|silk|cotton|poplin|dobby|satin)\b/i.test(txt) ? 0.7 : 0),
  },
  {
    label: "Winter Warmth",
    queryTerms: /\b(winter|cold|warm|cozy|layered|layering|heavy|heavyweight|chilly|monsoon)\b/i,
    productMatch: (p, txt) =>
      (p.fabricFeel.weight === 3 ? 1.0 : 0.25) +
      (/\b(wool|cashmere|fleece|puffer|overcoat|car coat|570 gsm|corduroy|flannel|knit|cardigan)\b/i.test(txt)
        ? 0.8
        : 0),
  },
  {
    label: "Sport & Lounge",
    queryTerms: /\b(gym|sport|athletic|lounge|comfy|comfortable|jog|run|travel|flight|home)\b/i,
    productMatch: (p, txt) =>
      (p.category === "joggers" || p.category === "hoodie" ? 1.0 : 0) +
      (p.fabricFeel.stretch === 3 ? 0.65 : p.fabricFeel.stretch === 2 ? 0.25 : 0) +
      (/\b(terry|fleece|drawstring|sweatpant|gym|track|loopback)\b/i.test(txt) ? 0.7 : 0),
  },
  {
    label: "Slim & Fitted",
    queryTerms: /\b(slim|fitted|sharp|tailored|structured|narrow)\b/i,
    productMatch: (p) => (p.intendedFit === "slim" ? 1.0 : p.intendedFit === "regular" ? 0.3 : 0),
  },
  {
    label: "Oversized & Relaxed",
    queryTerms: /\b(oversized|baggy|loose|boxy|relaxed|wide)\b/i,
    productMatch: (p, txt) =>
      (p.intendedFit === "oversized" ? 1.0 : 0) +
      (/\b(loose|wide|barrel|boxy|relaxed)\b/i.test(txt) ? 0.6 : 0),
  },
];

function parseNumericToken(token: string): number | null {
  const clean = token.replace(/[₹,\s]/g, "").toLowerCase();
  const match = clean.match(/^(\d+(?:\.\d+)?)(k)?$/);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  if (!Number.isFinite(num)) return null;
  return match[2] ? Math.round(num * 1000) : Math.round(num);
}

function extractPriceBounds(raw: string): {
  minPrice: number | null;
  maxPrice: number | null;
  label: string | null;
  remainingText: string;
} {
  let working = raw;
  let minPrice: number | null = null;
  let maxPrice: number | null = null;
  let label: string | null = null;

  // Range: "10000 to 25000" or "10k-20k"
  const rangeMatch = working.match(
    /(?:between\s+)?₹?\s*(\d+(?:,\d+)*(?:\.\d+)?k?)\s*(?:-|to)\s*₹?\s*(\d+(?:,\d+)*(?:\.\d+)?k?)\b/i
  );
  if (rangeMatch) {
    const a = parseNumericToken(rangeMatch[1]);
    const b = parseNumericToken(rangeMatch[2]);
    if (a !== null && b !== null) {
      minPrice = Math.min(a, b);
      maxPrice = Math.max(a, b);
      label = `₹${minPrice.toLocaleString("en-IN")}–₹${maxPrice.toLocaleString("en-IN")}`;
      working = working.replace(rangeMatch[0], " ");
    }
  }

  // Upper cap: "under 30000", "below 15k", "< 20000"
  const underMatch = working.match(
    /\b(?:under|below|less\s+than|max|upto|up\s+to)\s+₹?\s*(\d+(?:,\d+)*(?:\.\d+)?k?)\b|(?:<=|<)\s*₹?\s*(\d+(?:,\d+)*(?:\.\d+)?k?)/i
  );
  if (underMatch) {
    const val = parseNumericToken(underMatch[1] || underMatch[2]);
    if (val !== null) {
      maxPrice = val;
      label = `Under ₹${val.toLocaleString("en-IN")}`;
      working = working.replace(underMatch[0], " ");
    }
  }

  // Lower bound: "above 20000", "over 15k", "> 20000"
  const overMatch = working.match(
    /\b(?:above|over|more\s+than|min)\s+₹?\s*(\d+(?:,\d+)*(?:\.\d+)?k?)\b|(?:>=|>)\s*₹?\s*(\d+(?:,\d+)*(?:\.\d+)?k?)/i
  );
  if (overMatch) {
    const val = parseNumericToken(overMatch[1] || overMatch[2]);
    if (val !== null) {
      minPrice = val;
      label = minPrice && maxPrice ? label : `Above ₹${val.toLocaleString("en-IN")}`;
      working = working.replace(overMatch[0], " ");
    }
  }

  return { minPrice, maxPrice, label, remainingText: working.trim() };
}

function editDistanceOneOrTwo(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[b.length];
}

function productSearchText(p: ProductItem): {
  titleLower: string;
  colorLower: string;
  fullLower: string;
  words: string[];
} {
  const titleLower = `${p.displayTitle} ${p.category}`.toLowerCase();
  const colorLower = p.colors.map((c) => c.name).join(" ").toLowerCase();
  const fullLower = [
    p.displayTitle,
    p.subtitle,
    p.category,
    p.intendedFit,
    p.fabricFeel.composition ?? "",
    p.occasions.join(" "),
    colorLower,
    p.description,
  ]
    .join(" ")
    .toLowerCase();
  const words = Array.from(new Set(fullLower.split(/[^a-z0-9]+/).filter((w) => w.length >= 2)));
  return { titleLower, colorLower, fullLower, words };
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export function hybridSearchProducts(products: ProductItem[], rawQuery: string): HybridSearchResult {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return {
      items: products,
      totalMatches: products.length,
      querySummary: null,
      priceFilterLabel: null,
      semanticTags: [],
    };
  }

  const { minPrice, maxPrice, label: priceFilterLabel, remainingText } = extractPriceBounds(trimmed);
  let priceFiltered = products;
  if (minPrice !== null) {
    priceFiltered = priceFiltered.filter((p) => p.price >= minPrice);
  }
  if (maxPrice !== null) {
    priceFiltered = priceFiltered.filter((p) => p.price <= maxPrice);
  }

  const tokens = remainingText
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  // Build semantic intent vector for the query
  const queryConceptVec = CONCEPTS.map((c) => (c.queryTerms.test(remainingText) ? 1 : 0));
  const semanticTags = CONCEPTS.filter((_, i) => queryConceptVec[i] > 0).map((c) => c.label);
  const hasSemanticIntent = queryConceptVec.some((v) => v > 0);

  if (tokens.length === 0 && !hasSemanticIntent) {
    return {
      items: priceFiltered,
      totalMatches: priceFiltered.length,
      querySummary: priceFilterLabel ?? `Showing ${priceFiltered.length} matches`,
      priceFilterLabel,
      semanticTags,
    };
  }

  const scored: Array<{ item: ProductItem; score: number }> = [];

  for (const item of priceFiltered) {
    const info = productSearchText(item);

    // 1. Lexical + synonym + fuzzy token matching
    let lexicalAccum = 0;
    let exactTokenHits = 0;
    if (tokens.length > 0) {
      for (const tok of tokens) {
        const expanded = SYNONYM_MAP[tok] ? [tok, ...SYNONYM_MAP[tok]] : [tok];
        let bestTokScore = 0;

        for (const variant of expanded) {
          const isExactOrig = variant === tok;
          const mult = isExactOrig ? 1.0 : 0.78;
          if (info.titleLower.includes(variant)) {
            bestTokScore = Math.max(bestTokScore, 1.0 * mult);
          } else if (info.colorLower.includes(variant)) {
            bestTokScore = Math.max(bestTokScore, 0.92 * mult);
          } else if (info.fullLower.includes(variant)) {
            bestTokScore = Math.max(bestTokScore, 0.8 * mult);
          } else if (tok.length >= 4 && isExactOrig) {
            for (const w of info.words) {
              if (w.startsWith(tok.slice(0, 4))) {
                bestTokScore = Math.max(bestTokScore, 0.68);
                break;
              }
              const maxDist = tok.length >= 6 ? 2 : 1;
              if (editDistanceOneOrTwo(tok, w) <= maxDist) {
                bestTokScore = Math.max(bestTokScore, 0.62);
                break;
              }
            }
          }
        }

        if (bestTokScore > 0) exactTokenHits += 1;
        lexicalAccum += bestTokScore;
      }
    }

    const lexicalScore = tokens.length > 0 ? lexicalAccum / tokens.length : 0;

    // 2. Semantic cosine similarity across intent concepts
    let semanticScore = 0;
    if (hasSemanticIntent) {
      const prodVec = CONCEPTS.map((c) => c.productMatch(item, info.fullLower));
      semanticScore = cosineSimilarity(queryConceptVec, prodVec);
    }

    // 3. Hybrid weighted combination
    const combined =
      tokens.length > 0 && hasSemanticIntent
        ? 0.62 * lexicalScore + 0.38 * semanticScore
        : hasSemanticIntent
        ? semanticScore
        : lexicalScore;

    const minThreshold =
      tokens.length > 1 && !hasSemanticIntent ? 0.38 : hasSemanticIntent && tokens.length === 0 ? 0.32 : 0.28;

    // Bonus when all lexical tokens matched
    const coverageBoost =
      tokens.length > 0 && exactTokenHits === tokens.length ? 0.18 : 0;

    if (combined + coverageBoost >= minThreshold) {
      scored.push({ item, score: combined + coverageBoost });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.price - b.item.price);

  const items = scored.map((s) => s.item);
  const parts: string[] = [];
  if (semanticTags.length > 0) parts.push(`Intent: ${semanticTags.join(" + ")}`);
  if (priceFilterLabel) parts.push(priceFilterLabel);

  return {
    items,
    totalMatches: items.length,
    querySummary: parts.length > 0 ? parts.join(" • ") : `Hybrid match for "${trimmed}"`,
    priceFilterLabel,
    semanticTags,
  };
}
