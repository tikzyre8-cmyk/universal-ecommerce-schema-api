import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type {
  ExtractedProductData,
  ExtractionSource,
  PlatformHint,
} from './types.js';

type JsonObject = Record<string, unknown>;

interface PartialProductFields {
  canonicalUrl: string | null;
  name: string | null;
  brand: string | null;
  sku: string | null;
  gtin: string | null;
  mpn: string | null;
  price: number | null;
  currency: string | null;
  availability: string | null;
  condition: string | null;
  ratingValue: number | null;
  reviewCount: number | null;
  category: string | null;
  images: string[];
  description: string | null;
}

function emptyPartial(): PartialProductFields {
  return {
    canonicalUrl: null,
    name: null,
    brand: null,
    sku: null,
    gtin: null,
    mpn: null,
    price: null,
    currency: null,
    availability: null,
    condition: null,
    ratingValue: null,
    reviewCount: null,
    category: null,
    images: [],
    description: null,
  };
}

/**
 * Decodes common named and numeric HTML entities.
 */
export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&hellip;/gi, '...')
    .replace(/&reg;/gi, '®')
    .replace(/&trade;/gi, '™')
    .replace(/&copy;/gi, '©')
    .replace(/&#(\d+);/g, (_, num: string) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _;
    });
}

/**
 * Strips HTML tags, decodes entities, and normalizes whitespace.
 */
export function cleanText(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' || typeof raw === 'boolean') {
    const str = String(raw).trim();
    return str || null;
  }
  if (typeof raw !== 'string') return null;

  let text = raw
    .replace(/<\s*br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|tr|td|th|h[1-6]|blockquote|section|article)>/gi, ' ')
    .replace(/<[^>]+>/g, '');

  text = decodeHtmlEntities(text);
  // Handle occasional double-encoded entities (e.g. &amp;#39;)
  if (/&(?:#\d+|#x[0-9a-f]+|amp|quot|apos|lt|gt);/i.test(text)) {
    text = decodeHtmlEntities(text);
  }

  const normalized = text.replace(/\s+/g, ' ').trim();
  return normalized || null;
}

export function truncateCleanly(text: string | null, maxChars: number): string | null {
  if (!text) return null;
  if (maxChars <= 0 || text.length <= maxChars) return text;
  const slice = text.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > maxChars * 0.6 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}...`;
}

export function parsePrice(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw * 100) / 100 : null;
  }
  if (typeof raw !== 'string') return null;

  const cleaned = decodeHtmlEntities(raw).replace(/[^\d.,-]/g, '').trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    // Whichever separator appears last is the decimal separator.
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    // e.g. "29,99" vs "1,299"
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1] && parts[1].length <= 2) {
      normalized = `${parts[0]}.${parts[1]}`;
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  }

  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

export function normalizeCurrency(raw: unknown): string | null {
  const str = cleanText(raw);
  if (!str) return null;
  const upper = str.toUpperCase();
  if (/^[A-Z]{3}$/.test(upper)) return upper;
  if (upper.includes('EUR') || str.includes('€')) return 'EUR';
  if (upper.includes('GBP') || str.includes('£')) return 'GBP';
  if (upper.includes('JPY') || str.includes('¥')) return 'JPY';
  if (upper.includes('USD')) return 'USD';
  if (upper.includes('CAD')) return 'CAD';
  if (upper.includes('AUD')) return 'AUD';
  return null;
}

export function normalizeAvailability(raw: unknown): string | null {
  const text = cleanText(raw);
  if (!text) return null;
  const stripped = text.replace(/^https?:\/\/schema\.org\//i, '').trim();
  const compact = stripped.toLowerCase().replace(/[^a-z]/g, '');

  if (compact === 'instock' || compact === 'available' || compact === 'availableinstore') {
    return 'InStock';
  }
  if (compact === 'outofstock' || compact === 'unavailable') {
    return 'OutOfStock';
  }
  if (compact === 'preorder' || compact === 'presale') {
    return 'PreOrder';
  }
  if (compact === 'backorder') {
    return 'BackOrder';
  }
  if (compact === 'limitedavailability') {
    return 'LimitedAvailability';
  }
  if (compact === 'discontinued') {
    return 'Discontinued';
  }
  if (compact === 'onlineonly') {
    return 'OnlineOnly';
  }
  if (compact === 'instoreonly') {
    return 'InStoreOnly';
  }
  if (compact === 'soldout') {
    return 'SoldOut';
  }
  return stripped;
}

export function normalizeCondition(raw: unknown): string | null {
  const text = cleanText(raw);
  if (!text) return null;
  const stripped = text.replace(/^https?:\/\/schema\.org\//i, '').trim();
  const compact = stripped.toLowerCase().replace(/[^a-z]/g, '');

  if (compact === 'new' || compact === 'newcondition') return 'NewCondition';
  if (compact === 'used' || compact === 'usedcondition') return 'UsedCondition';
  if (compact === 'refurbished' || compact === 'refurbishedcondition') return 'RefurbishedCondition';
  if (compact === 'damaged' || compact === 'damagedcondition') return 'DamagedCondition';
  return stripped;
}

function parseFiniteFloat(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string') return null;
  const num = Number.parseFloat(raw.replace(/,/g, '').trim());
  return Number.isFinite(num) ? num : null;
}

function parsePositiveInt(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : null;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[^\d]/g, '');
  if (!cleaned) return null;
  const num = Number.parseInt(cleaned, 10);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function resolveHttpUrl(raw: unknown, baseUrl: string): string | null {
  const text = cleanText(raw);
  if (!text || text.startsWith('data:')) return null;
  try {
    const u = new URL(text, baseUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.hash = '';
    return u.toString();
  } catch {
    return null;
  }
}

function addUniqueImage(images: string[], candidate: string | null): void {
  if (!candidate) return;
  if (!images.includes(candidate)) {
    images.push(candidate);
  }
}

/**
 * Detects the underlying e-commerce platform from HTTP headers and HTML signatures.
 */
export function detectPlatformHint(
  html: string,
  headers: Record<string, string>,
): PlatformHint {
  const headerKeys = Object.keys(headers);
  if (
    headerKeys.some((k) => k.startsWith('x-shopify')) ||
    /cdn\.shopify\.com|Shopify\.shop|shopify-section/i.test(html)
  ) {
    return 'shopify';
  }
  if (
    headerKeys.some((k) => k.startsWith('x-wc-')) ||
    /wp-content\/plugins\/woocommerce|\bwoocommerce\b|wc-block-/i.test(html)
  ) {
    return 'woocommerce';
  }
  if (
    /cdn\d*\.bigcommerce\.com|window\.BCData|data-stencil-config|bigcommerce/i.test(html)
  ) {
    return 'bigcommerce';
  }
  if (
    headerKeys.some((k) => k.startsWith('x-magento')) ||
    /Mage\.Cookies|text\/x-magento-init|mage\/cookies/i.test(html)
  ) {
    return 'magento';
  }
  if (/Static\.SQUARESPACE_CONTEXT|squarespace\.com/i.test(html)) {
    return 'squarespace';
  }
  if (
    headerKeys.some((k) => k.startsWith('x-wix-')) ||
    /wixstatic\.com|wix-ecommerce/i.test(html)
  ) {
    return 'wix';
  }
  if (/\bprestashop\b|prestashop\.com/i.test(html)) {
    return 'prestashop';
  }
  if (/\bshopware\b/i.test(html)) {
    return 'shopware';
  }
  if (/demandware\.static|dw\.ac|salesforce commerce/i.test(html)) {
    return 'salesforce-commerce';
  }
  if (/app\.ecwid\.com|ecwid/i.test(html)) {
    return 'ecwid';
  }
  if (/data-wf-commerce|w-commerce/i.test(html)) {
    return 'webflow';
  }
  return 'custom';
}

function isPlainObject(val: unknown): val is JsonObject {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function getNormalizedTypes(node: JsonObject): string[] {
  const rawType = node['@type'];
  const list = Array.isArray(rawType) ? rawType : rawType ? [rawType] : [];
  return list
    .filter((t): t is string => typeof t === 'string')
    .map((t) =>
      t
        .replace(/^https?:\/\/schema\.org\//i, '')
        .replace(/^schema:/i, '')
        .trim()
        .toLowerCase(),
    );
}

function isProductType(node: JsonObject): boolean {
  const types = getNormalizedTypes(node);
  return types.some(
    (t) =>
      t === 'product' ||
      t === 'productgroup' ||
      t === 'individualproduct' ||
      t === 'someproducts',
  );
}

function collectJsonLdNodes(
  value: unknown,
  allNodes: JsonObject[],
  idMap: Map<string, JsonObject>,
): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectJsonLdNodes(item, allNodes, idMap);
    }
    return;
  }

  if (!isPlainObject(value)) return;
  allNodes.push(value);

  if (typeof value['@id'] === 'string' && value['@id'].trim()) {
    const existing = idMap.get(value['@id'].trim());
    // Prefer richer node if duplicate @id exists.
    if (!existing || Object.keys(value).length > Object.keys(existing).length) {
      idMap.set(value['@id'].trim(), value);
    }
  }

  for (const [key, propVal] of Object.entries(value)) {
    if (key === '@context') continue;
    if (Array.isArray(propVal) || isPlainObject(propVal)) {
      collectJsonLdNodes(propVal, allNodes, idMap);
    }
  }
}

function resolveRef(
  value: unknown,
  idMap: Map<string, JsonObject>,
  seenIds = new Set<string>(),
): unknown {
  if (!isPlainObject(value)) return value;
  const refId = typeof value['@id'] === 'string' ? value['@id'].trim() : '';
  if (refId && Object.keys(value).length <= 2 && !seenIds.has(refId)) {
    const target = idMap.get(refId);
    if (target) {
      seenIds.add(refId);
      return target;
    }
  }
  return value;
}

function extractImagesFromJsonLdValue(
  value: unknown,
  baseUrl: string,
  idMap: Map<string, JsonObject>,
  out: string[],
): void {
  if (!value) return;
  if (Array.isArray(value)) {
    for (const item of value) {
      extractImagesFromJsonLdValue(item, baseUrl, idMap, out);
    }
    return;
  }
  if (typeof value === 'string') {
    addUniqueImage(out, resolveHttpUrl(value, baseUrl));
    return;
  }
  if (isPlainObject(value)) {
    const resolved = resolveRef(value, idMap);
    if (isPlainObject(resolved)) {
      addUniqueImage(
        out,
        resolveHttpUrl(resolved.url ?? resolved.contentUrl ?? resolved['@id'], baseUrl),
      );
    }
  }
}

function extractBrandFromJsonLd(
  rawBrand: unknown,
  idMap: Map<string, JsonObject>,
): string | null {
  if (!rawBrand) return null;
  if (typeof rawBrand === 'string') return cleanText(rawBrand);
  if (Array.isArray(rawBrand)) {
    for (const item of rawBrand) {
      const b = extractBrandFromJsonLd(item, idMap);
      if (b) return b;
    }
    return null;
  }
  if (isPlainObject(rawBrand)) {
    const resolved = resolveRef(rawBrand, idMap);
    if (isPlainObject(resolved)) {
      return cleanText(resolved.name ?? resolved.legalName ?? resolved.alternateName);
    }
  }
  return null;
}

interface OfferSummary {
  price: number | null;
  currency: string | null;
  availability: string | null;
  condition: string | null;
  url: string | null;
}

function parseOfferObject(
  rawOffer: unknown,
  idMap: Map<string, JsonObject>,
  baseUrl: string,
): OfferSummary[] {
  if (!rawOffer) return [];
  if (Array.isArray(rawOffer)) {
    const out: OfferSummary[] = [];
    for (const entry of rawOffer) {
      out.push(...parseOfferObject(entry, idMap, baseUrl));
    }
    return out;
  }

  const resolved = resolveRef(rawOffer, idMap);
  if (!isPlainObject(resolved)) return [];

  const types = getNormalizedTypes(resolved);
  const results: OfferSummary[] = [];

  // Handle AggregateOffer wrapping inner offers or lowPrice/highPrice
  if (types.includes('aggregateoffer')) {
    const aggCurrency = normalizeCurrency(resolved.priceCurrency);
    const aggAvailability = normalizeAvailability(resolved.availability);
    const aggCondition = normalizeCondition(resolved.itemCondition);
    const aggUrl = resolveHttpUrl(resolved.url, baseUrl);
    const aggPrice = parsePrice(resolved.lowPrice ?? resolved.price ?? resolved.highPrice);

    const nested = resolved.offers ? parseOfferObject(resolved.offers, idMap, baseUrl) : [];
    if (nested.length > 0) {
      for (const item of nested) {
        results.push({
          price: item.price ?? aggPrice,
          currency: item.currency ?? aggCurrency,
          availability: item.availability ?? aggAvailability,
          condition: item.condition ?? aggCondition,
          url: item.url ?? aggUrl,
        });
      }
      return results;
    }

    if (aggPrice !== null || aggCurrency !== null || aggAvailability !== null) {
      results.push({
        price: aggPrice,
        currency: aggCurrency,
        availability: aggAvailability,
        condition: aggCondition,
        url: aggUrl,
      });
    }
    return results;
  }

  let price = parsePrice(resolved.price ?? resolved.lowPrice ?? resolved.highPrice);
  let currency = normalizeCurrency(resolved.priceCurrency);

  // WooCommerce / Schema.org UnitPriceSpecification inside priceSpecification
  if (resolved.priceSpecification) {
    const specs = Array.isArray(resolved.priceSpecification)
      ? resolved.priceSpecification
      : [resolved.priceSpecification];
    for (const rawSpec of specs) {
      const spec = resolveRef(rawSpec, idMap);
      if (!isPlainObject(spec)) continue;
      if (price === null) {
        price = parsePrice(spec.price ?? spec.minPrice ?? spec.maxPrice);
      }
      if (!currency) {
        currency = normalizeCurrency(spec.priceCurrency);
      }
    }
  }

  const availability = normalizeAvailability(resolved.availability);
  const condition = normalizeCondition(resolved.itemCondition);
  const url = resolveHttpUrl(resolved.url, baseUrl);

  if (price !== null || currency !== null || availability !== null || condition !== null) {
    results.push({ price, currency, availability, condition, url });
  }

  return results;
}

function pickBestOffer(offers: OfferSummary[]): OfferSummary | null {
  if (offers.length === 0) return null;
  const inStockWithPrice = offers.filter(
    (o) => o.price !== null && o.availability === 'InStock',
  );
  if (inStockWithPrice.length > 0) {
    return [...inStockWithPrice].sort((a, b) => (a.price ?? 0) - (b.price ?? 0))[0]!;
  }
  const withPrice = offers.filter((o) => o.price !== null);
  if (withPrice.length > 0) {
    return [...withPrice].sort((a, b) => (a.price ?? 0) - (b.price ?? 0))[0]!;
  }
  return offers[0]!;
}

function extractCategoryFromBreadcrumbs(
  allNodes: JsonObject[],
  idMap: Map<string, JsonObject>,
  productName: string | null,
): string | null {
  for (const node of allNodes) {
    const types = getNormalizedTypes(node);
    if (!types.includes('breadcrumblist')) continue;
    const elements = Array.isArray(node.itemListElement) ? node.itemListElement : [];
    const items = elements
      .map((rawEl) => resolveRef(rawEl, idMap))
      .filter((el): el is JsonObject => isPlainObject(el))
      .sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0));

    const entries: Array<{ label: string; hasItem: boolean }> = [];
    for (const el of items) {
      const itemObj = isPlainObject(el.item) ? resolveRef(el.item, idMap) : el.item;
      const label = cleanText(
        (isPlainObject(itemObj) ? itemObj.name : undefined) ?? el.name,
      );
      if (label) {
        entries.push({ label, hasItem: Boolean(el.item) });
      }
    }

    if (entries.length === 0) continue;
    if (entries[0]?.label.toLowerCase() === 'home' && entries.length > 1) {
      entries.shift();
    }
    const lastEntry = entries[entries.length - 1];
    if (
      entries.length > 1 &&
      lastEntry &&
      (!lastEntry.hasItem ||
        (productName &&
          (lastEntry.label.toLowerCase() === productName.toLowerCase() ||
            productName.toLowerCase().includes(lastEntry.label.toLowerCase()))))
    ) {
      entries.pop();
    }
    if (entries.length > 0) {
      return entries.map((e) => e.label).join(' > ');
    }
  }
  return null;
}

function parseRawJsonSafe(rawText: string): unknown {
  const cleaned = rawText
    .trim()
    .replace(/^<!--/, '')
    .replace(/-->$/, '')
    .trim();
  if (!cleaned) return null;

  try {
    return JSON.parse(cleaned);
  } catch {
    // Retry once after stripping trailing commas before } or ]
    try {
      const noTrailingCommas = cleaned.replace(/,\s*([}\]])/g, '$1');
      return JSON.parse(noTrailingCommas);
    } catch {
      return null;
    }
  }
}

function extractJsonLdProduct(
  $: cheerio.CheerioAPI,
  baseUrl: string,
): { found: boolean; fields: PartialProductFields } {
  const allNodes: JsonObject[] = [];
  const idMap = new Map<string, JsonObject>();

  $('script[type]').each((_, el) => {
    const typeAttr = ($(el).attr('type') ?? '').toLowerCase();
    if (!typeAttr.includes('ld+json')) return;
    const raw = $(el).html() ?? $(el).text();
    const parsed = parseRawJsonSafe(raw);
    if (parsed) {
      collectJsonLdNodes(parsed, allNodes, idMap);
    }
  });

  if (allNodes.length === 0) {
    return { found: false, fields: emptyPartial() };
  }

  // Track nested variant / related nodes so top-level Product/ProductGroup wins scoring.
  const nestedVariantOrRelated = new Set<JsonObject>();
  const mainEntityNodes = new Set<JsonObject>();

  for (const node of allNodes) {
    if (node.mainEntity) {
      const me = resolveRef(node.mainEntity, idMap);
      if (isPlainObject(me)) mainEntityNodes.add(me);
    }
    for (const relKey of ['hasVariant', 'isRelatedTo', 'isSimilarTo']) {
      const rel = node[relKey];
      const list = Array.isArray(rel) ? rel : rel ? [rel] : [];
      for (const item of list) {
        const resolved = resolveRef(item, idMap);
        if (isPlainObject(resolved)) nestedVariantOrRelated.add(resolved);
      }
    }
  }

  const productCandidates = allNodes.filter((n) => isProductType(n));
  if (productCandidates.length === 0) {
    return { found: false, fields: emptyPartial() };
  }

  productCandidates.sort((a, b) => {
    const score = (n: JsonObject): number => {
      let s = 0;
      if (mainEntityNodes.has(n)) s += 5;
      if (getNormalizedTypes(n).includes('productgroup')) s += 3;
      if (n.offers || n.hasVariant) s += 4;
      if (cleanText(n.name)) s += 3;
      if (n.aggregateRating) s += 2;
      if (n.sku || n.gtin || n.gtin13 || n.gtin12 || n.mpn) s += 2;
      if (n.brand || n.description || n.image) s += 1;
      if (nestedVariantOrRelated.has(n)) s -= 4;
      return s;
    };
    return score(b) - score(a);
  });

  const primary = productCandidates[0]!;
  const variants: JsonObject[] = [];
  if (primary.hasVariant) {
    const rawVariants = Array.isArray(primary.hasVariant)
      ? primary.hasVariant
      : [primary.hasVariant];
    for (const rv of rawVariants) {
      const resolved = resolveRef(rv, idMap);
      if (isPlainObject(resolved)) variants.push(resolved);
    }
  }

  const fields = emptyPartial();
  fields.name = cleanText(primary.name);
  fields.canonicalUrl = resolveHttpUrl(primary.url ?? primary['@id'], baseUrl);
  fields.brand =
    extractBrandFromJsonLd(primary.brand ?? primary.manufacturer, idMap) ??
    variants.map((v) => extractBrandFromJsonLd(v.brand ?? v.manufacturer, idMap)).find(Boolean) ??
    null;

  fields.sku =
    cleanText(primary.sku) ??
    variants.map((v) => cleanText(v.sku)).find(Boolean) ??
    cleanText(primary.productGroupID) ??
    null;

  const pickGtin = (n: JsonObject): string | null =>
    cleanText(n.gtin ?? n.gtin13 ?? n.gtin14 ?? n.gtin12 ?? n.gtin8 ?? n.isbn);

  fields.gtin = pickGtin(primary) ?? variants.map(pickGtin).find(Boolean) ?? null;
  fields.mpn =
    cleanText(primary.mpn) ?? variants.map((v) => cleanText(v.mpn)).find(Boolean) ?? null;

  const offers: OfferSummary[] = [
    ...parseOfferObject(primary.offers ?? primary.offer, idMap, baseUrl),
    ...variants.flatMap((v) => parseOfferObject(v.offers ?? v.offer, idMap, baseUrl)),
  ];
  const bestOffer = pickBestOffer(offers);
  if (bestOffer) {
    fields.price = bestOffer.price;
    fields.currency = bestOffer.currency;
    fields.availability = bestOffer.availability;
    fields.condition = bestOffer.condition;
    if (!fields.canonicalUrl && bestOffer.url) {
      fields.canonicalUrl = bestOffer.url;
    }
  }
  if (!fields.condition) {
    fields.condition = normalizeCondition(primary.itemCondition);
  }

  const ratingRaw = resolveRef(primary.aggregateRating, idMap);
  if (isPlainObject(ratingRaw)) {
    fields.ratingValue = parseFiniteFloat(ratingRaw.ratingValue);
    fields.reviewCount = parsePositiveInt(ratingRaw.reviewCount ?? ratingRaw.ratingCount);
  }

  const rawCategory = Array.isArray(primary.category)
    ? primary.category.map((c) => cleanText(c)).filter(Boolean).join(' > ')
    : cleanText(primary.category);
  fields.category =
    rawCategory || extractCategoryFromBreadcrumbs(allNodes, idMap, fields.name);

  extractImagesFromJsonLdValue(primary.image, baseUrl, idMap, fields.images);
  for (const variant of variants.slice(0, 6)) {
    extractImagesFromJsonLdValue(variant.image, baseUrl, idMap, fields.images);
  }

  fields.description = cleanText(primary.description);

  return { found: true, fields };
}

function collectMetaMap($: cheerio.CheerioAPI): Map<string, string[]> {
  const map = new Map<string, string[]>();
  $('meta').each((_, el) => {
    const key = ($(el).attr('property') ?? $(el).attr('name') ?? '').trim().toLowerCase();
    const content = $(el).attr('content');
    if (!key || content === undefined) return;
    const list = map.get(key) ?? [];
    list.push(content);
    map.set(key, list);
  });
  return map;
}

function firstMeta(metaMap: Map<string, string[]>, ...keys: string[]): string | null {
  for (const key of keys) {
    const vals = metaMap.get(key);
    if (!vals) continue;
    for (const v of vals) {
      const cleaned = cleanText(v);
      if (cleaned) return cleaned;
    }
  }
  return null;
}

function extractOpenGraphProduct(
  metaMap: Map<string, string[]>,
  baseUrl: string,
): { found: boolean; fields: PartialProductFields } {
  const ogType = (firstMeta(metaMap, 'og:type') ?? '').toLowerCase();
  const ogPriceRaw = firstMeta(
    metaMap,
    'product:price:amount',
    'og:price:amount',
    'product:sale_price:amount',
  );
  const ogCurrencyRaw = firstMeta(
    metaMap,
    'product:price:currency',
    'og:price:currency',
    'product:sale_price:currency',
  );
  const ogAvailability = firstMeta(
    metaMap,
    'product:availability',
    'og:availability',
  );
  const ogRetailerSku = firstMeta(
    metaMap,
    'product:retailer_item_id',
    'product:sku',
  );

  const hasSignal =
    /\bproduct\b/i.test(ogType) ||
    ogPriceRaw !== null ||
    ogAvailability !== null ||
    ogRetailerSku !== null;

  const fields = emptyPartial();
  fields.canonicalUrl = resolveHttpUrl(firstMeta(metaMap, 'og:url'), baseUrl);
  fields.name = firstMeta(metaMap, 'og:title');
  fields.brand = firstMeta(metaMap, 'product:brand', 'og:brand', 'product:retailer');
  fields.sku = ogRetailerSku;
  fields.gtin = firstMeta(
    metaMap,
    'product:gtin',
    'product:ean',
    'product:upc',
    'product:isbn',
  );
  fields.mpn = firstMeta(metaMap, 'product:mpn');
  fields.price = parsePrice(ogPriceRaw);
  fields.currency = normalizeCurrency(ogCurrencyRaw);
  fields.availability = normalizeAvailability(ogAvailability);
  fields.condition = normalizeCondition(firstMeta(metaMap, 'product:condition'));
  fields.category = firstMeta(metaMap, 'product:category');
  fields.description = firstMeta(metaMap, 'og:description');

  for (const imgKey of ['og:image:secure_url', 'og:image:url', 'og:image']) {
    for (const rawImg of metaMap.get(imgKey) ?? []) {
      addUniqueImage(fields.images, resolveHttpUrl(rawImg, baseUrl));
    }
  }

  return { found: hasSignal, fields };
}

function readItempropValue($el: cheerio.Cheerio<AnyNode>): string | null {
  const raw =
    $el.attr('content') ??
    $el.attr('value') ??
    $el.attr('href') ??
    $el.attr('src') ??
    $el.text();
  return cleanText(raw);
}

function extractMicrodataAndMeta(
  $: cheerio.CheerioAPI,
  metaMap: Map<string, string[]>,
  baseUrl: string,
): { found: boolean; fields: PartialProductFields } {
  const fields = emptyPartial();

  const productScope = $('[itemscope][itemtype]')
    .filter((_, el) => {
      const itemtype = ($(el).attr('itemtype') ?? '').toLowerCase();
      return (
        itemtype.includes('schema.org/product') ||
        itemtype.includes('schema.org/productgroup')
      );
    })
    .first();

  let hasMicrodataSignal = false;

  if (productScope.length > 0) {
    const readProp = (propName: string, allowNestedScope = false): string | null => {
      const matches = productScope.find(`[itemprop="${propName}"]`);
      for (let i = 0; i < matches.length; i++) {
        const node = matches.eq(i);
        if (!allowNestedScope) {
          const nearestScope = node.closest('[itemscope]');
          if (nearestScope.length > 0 && nearestScope.get(0) !== productScope.get(0)) {
            const nestedType = (nearestScope.attr('itemtype') ?? '').toLowerCase();
            if (nestedType.includes('review') || nestedType.includes('person')) {
              continue;
            }
          }
        }
        const val = readItempropValue(node);
        if (val) return val;
      }
      return null;
    };

    fields.name = readProp('name');
    const brandNode = productScope.find('[itemprop="brand"]').first();
    if (brandNode.length > 0) {
      const nestedBrandName = brandNode.find('[itemprop="name"]').first();
      fields.brand =
        (nestedBrandName.length > 0 ? readItempropValue(nestedBrandName) : null) ??
        readItempropValue(brandNode);
    }
    fields.sku = readProp('sku', true);
    fields.gtin =
      readProp('gtin', true) ??
      readProp('gtin13', true) ??
      readProp('gtin14', true) ??
      readProp('gtin12', true) ??
      readProp('gtin8', true) ??
      readProp('isbn', true);
    fields.mpn = readProp('mpn', true);
    fields.price = parsePrice(readProp('price', true) ?? readProp('lowPrice', true));
    fields.currency = normalizeCurrency(readProp('priceCurrency', true));
    fields.availability = normalizeAvailability(readProp('availability', true));
    fields.condition = normalizeCondition(readProp('itemCondition', true));
    fields.ratingValue = parseFiniteFloat(readProp('ratingValue', true));
    fields.reviewCount = parsePositiveInt(
      readProp('reviewCount', true) ?? readProp('ratingCount', true),
    );
    fields.category = readProp('category');
    fields.description = readProp('description');

    productScope.find('[itemprop="image"]').each((_, imgEl) => {
      const rawImg =
        $(imgEl).attr('src') ??
        $(imgEl).attr('content') ??
        $(imgEl).attr('href');
      addUniqueImage(fields.images, resolveHttpUrl(rawImg, baseUrl));
    });

    hasMicrodataSignal = Boolean(
      fields.name || fields.price !== null || fields.sku || fields.gtin || fields.mpn,
    );
  }

  // Twitter product card label/data pairs (e.g. twitter:label1="Price", twitter:data1="$49.00")
  let hasTwitterProductPrice = false;
  for (const idx of ['1', '2']) {
    const label = (firstMeta(metaMap, `twitter:label${idx}`) ?? '').toLowerCase();
    const data = firstMeta(metaMap, `twitter:data${idx}`);
    if (!label || !data) continue;
    if (label.includes('price') && fields.price === null) {
      const parsedPrice = parsePrice(data);
      if (parsedPrice !== null) {
        fields.price = parsedPrice;
        hasTwitterProductPrice = true;
        if (!fields.currency) {
          fields.currency = normalizeCurrency(data);
        }
      }
    } else if (label.includes('availability') && !fields.availability) {
      fields.availability = normalizeAvailability(data);
    }
  }

  if (!fields.name) {
    fields.name = firstMeta(metaMap, 'twitter:title');
  }
  if (!fields.description) {
    fields.description = firstMeta(metaMap, 'description', 'twitter:description');
  }
  if (fields.images.length === 0) {
    addUniqueImage(fields.images, resolveHttpUrl(firstMeta(metaMap, 'twitter:image'), baseUrl));
  }

  return {
    found: hasMicrodataSignal || hasTwitterProductPrice,
    fields,
  };
}

/**
 * Extracts and normalizes e-commerce product schema from HTML using JSON-LD, OpenGraph, and Microdata/Meta.
 */
export function extractEcommerceProductFromHtml(
  html: string,
  finalUrl: string,
  headers: Record<string, string>,
  options: {
    includeImages: boolean;
    includeDescription: boolean;
    maxDescriptionChars: number;
  },
): ExtractedProductData {
  const $ = cheerio.load(html);
  const metaMap = collectMetaMap($);
  const platformHint = detectPlatformHint(html, headers);

  const canonicalHref = $('link[rel="canonical"]').first().attr('href');
  const pageCanonical = resolveHttpUrl(canonicalHref, finalUrl);

  const jsonLd = extractJsonLdProduct($, finalUrl);
  const og = extractOpenGraphProduct(metaMap, finalUrl);
  const micro = extractMicrodataAndMeta($, metaMap, finalUrl);

  let extractionSource: ExtractionSource | null = null;
  if (jsonLd.found) {
    extractionSource = 'json-ld';
  } else if (og.found) {
    extractionSource = 'opengraph';
  } else if (micro.found) {
    extractionSource = 'meta';
  }

  const pickStr = (
    a: string | null,
    b: string | null,
    c: string | null,
  ): string | null => a ?? b ?? c ?? null;

  const pickNum = (
    a: number | null,
    b: number | null,
    c: number | null,
  ): number | null => (a !== null ? a : b !== null ? b : c !== null ? c : null);

  let name = pickStr(jsonLd.fields.name, og.fields.name, micro.fields.name);
  if (!name && extractionSource !== null) {
    name = cleanText($('h1').first().text()) ?? cleanText($('title').first().text());
  }

  const isProduct = extractionSource !== null && Boolean(name);

  if (!isProduct) {
    return {
      canonicalUrl: pageCanonical ?? og.fields.canonicalUrl ?? finalUrl,
      platformHint,
      name: null,
      brand: null,
      sku: null,
      gtin: null,
      mpn: null,
      price: null,
      currency: null,
      availability: null,
      condition: null,
      ratingValue: null,
      reviewCount: null,
      category: null,
      images: [],
      description: null,
      extractionSource: null,
      isProduct: false,
    };
  }

  const mergedImages: string[] = [];
  if (options.includeImages) {
    for (const img of [...jsonLd.fields.images, ...og.fields.images, ...micro.fields.images]) {
      addUniqueImage(mergedImages, img);
    }
  }

  const rawDescription = pickStr(
    jsonLd.fields.description,
    og.fields.description,
    micro.fields.description,
  );
  const description = options.includeDescription
    ? truncateCleanly(rawDescription, options.maxDescriptionChars)
    : null;

  return {
    canonicalUrl:
      pageCanonical ??
      jsonLd.fields.canonicalUrl ??
      og.fields.canonicalUrl ??
      finalUrl,
    platformHint,
    name,
    brand: pickStr(jsonLd.fields.brand, og.fields.brand, micro.fields.brand),
    sku: pickStr(jsonLd.fields.sku, og.fields.sku, micro.fields.sku),
    gtin: pickStr(jsonLd.fields.gtin, og.fields.gtin, micro.fields.gtin),
    mpn: pickStr(jsonLd.fields.mpn, og.fields.mpn, micro.fields.mpn),
    price: pickNum(jsonLd.fields.price, og.fields.price, micro.fields.price),
    currency: pickStr(jsonLd.fields.currency, og.fields.currency, micro.fields.currency),
    availability: pickStr(
      jsonLd.fields.availability,
      og.fields.availability,
      micro.fields.availability,
    ),
    condition: pickStr(jsonLd.fields.condition, og.fields.condition, micro.fields.condition),
    ratingValue: pickNum(
      jsonLd.fields.ratingValue,
      og.fields.ratingValue,
      micro.fields.ratingValue,
    ),
    reviewCount: pickNum(
      jsonLd.fields.reviewCount,
      og.fields.reviewCount,
      micro.fields.reviewCount,
    ),
    category: pickStr(jsonLd.fields.category, og.fields.category, micro.fields.category),
    images: mergedImages,
    description,
    extractionSource,
    isProduct: true,
  };
}
