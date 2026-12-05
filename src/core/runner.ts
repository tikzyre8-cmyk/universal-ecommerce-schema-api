import { extractEcommerceProductFromHtml } from './extractor.js';
import { discoverSitemapProductUrls } from './sitemap.js';
import type {
  ExtractionRunSummary,
  ExtractionSource,
  NormalizedProductRecord,
  ValidatedOptions,
} from './types.js';
import { fetchPageWithTrace } from '../utils/http.js';

async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const workerCount = Math.min(concurrency, items.length);
  const runners = Array.from({ length: workerCount }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      await worker(items[idx]!, idx);
    }
  });
  await Promise.all(runners);
}

function buildFailedRecord(
  requestedUrl: string,
  finalUrl: string,
  statusCode: number | null,
  redirected: boolean,
  redirectHops: number,
  skippedReason: string | null,
  error: string | null,
  responseTimeMs: number,
  extractedAt: string,
  canonicalUrl: string | null = null,
  platformHint: NormalizedProductRecord['platformHint'] = null,
): NormalizedProductRecord {
  return {
    url: requestedUrl,
    canonicalUrl,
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
    finalUrl,
    ok: false,
    isProduct: false,
    statusCode,
    redirected,
    redirectHops,
    skippedReason,
    error,
    responseTimeMs,
    extractedAt,
  };
}

/**
 * Discovers optional sitemap URLs, fetches product pages concurrently, and normalizes schemas.
 */
export async function extractEcommerceSchemas(
  options: ValidatedOptions,
  fetchImpl: typeof fetch = fetch,
): Promise<{ records: NormalizedProductRecord[]; summary: ExtractionRunSummary }> {
  const startedAt = Date.now();
  const targetUrls: string[] = [];
  const seenTargets = new Set<string>();
  let discoveredSitemapUrlsCount = 0;

  if (options.discoverFromSitemap) {
    for (const seed of options.seedUrls) {
      if (targetUrls.length >= options.maxProducts) break;
      const remaining = options.maxProducts - targetUrls.length;
      const discovered = await discoverSitemapProductUrls(
        seed,
        {
          limit: remaining,
          productUrlPattern: options.productUrlPattern,
          timeoutMs: options.timeoutMs,
        },
        fetchImpl,
      );

      for (const candidate of discovered) {
        if (targetUrls.length >= options.maxProducts) break;
        if (!seenTargets.has(candidate)) {
          seenTargets.add(candidate);
          targetUrls.push(candidate);
          discoveredSitemapUrlsCount++;
        }
      }

      // If no sitemap yielded URLs and seed itself is not an XML sitemap URL, probe the seed directly.
      const lowerSeed = seed.toLowerCase();
      if (
        discovered.length === 0 &&
        !lowerSeed.endsWith('.xml') &&
        !lowerSeed.includes('xmlsitemap.php') &&
        targetUrls.length < options.maxProducts &&
        !seenTargets.has(seed)
      ) {
        seenTargets.add(seed);
        targetUrls.push(seed);
      }
    }
  } else {
    for (const seed of options.seedUrls) {
      if (targetUrls.length >= options.maxProducts) break;
      if (!seenTargets.has(seed)) {
        seenTargets.add(seed);
        targetUrls.push(seed);
      }
    }
  }

  const records = new Array<NormalizedProductRecord>(targetUrls.length);

  await runPool(targetUrls, options.concurrency, async (targetUrl, idx) => {
    const trace = await fetchPageWithTrace(
      targetUrl,
      { timeoutMs: options.timeoutMs, maxRetries: 1 },
      fetchImpl,
    );
    const extractedAt = new Date().toISOString();

    if (!trace.ok || !trace.bodyText) {
      records[idx] = buildFailedRecord(
        trace.requestedUrl,
        trace.finalUrl,
        trace.statusCode,
        trace.redirected,
        trace.redirectHops,
        trace.skippedReason,
        trace.error,
        trace.responseTimeMs,
        extractedAt,
      );
      return;
    }

    const extracted = extractEcommerceProductFromHtml(
      trace.bodyText,
      trace.finalUrl,
      trace.headers,
      {
        includeImages: options.includeImages,
        includeDescription: options.includeDescription,
        maxDescriptionChars: options.maxDescriptionChars,
      },
    );

    // Discard large HTML body right after DOM parse to keep container RSS minimal.
    trace.bodyText = '';

    if (!extracted.isProduct) {
      records[idx] = buildFailedRecord(
        trace.requestedUrl,
        trace.finalUrl,
        trace.statusCode,
        trace.redirected,
        trace.redirectHops,
        'No product schema found (no JSON-LD Product/ProductGroup, OpenGraph product tags, or Product microdata)',
        null,
        trace.responseTimeMs,
        extractedAt,
        extracted.canonicalUrl,
        extracted.platformHint,
      );
      return;
    }

    records[idx] = {
      url: trace.requestedUrl,
      canonicalUrl: extracted.canonicalUrl,
      platformHint: extracted.platformHint,
      name: extracted.name,
      brand: extracted.brand,
      sku: extracted.sku,
      gtin: extracted.gtin,
      mpn: extracted.mpn,
      price: extracted.price,
      currency: extracted.currency,
      availability: extracted.availability,
      condition: extracted.condition,
      ratingValue: extracted.ratingValue,
      reviewCount: extracted.reviewCount,
      category: extracted.category,
      images: extracted.images,
      description: extracted.description,
      extractionSource: extracted.extractionSource,
      finalUrl: trace.finalUrl,
      ok: true,
      isProduct: true,
      statusCode: trace.statusCode,
      redirected: trace.redirected,
      redirectHops: trace.redirectHops,
      skippedReason: null,
      error: null,
      responseTimeMs: trace.responseTimeMs,
      extractedAt,
    };
  });

  const extractionSourcesBreakdown: Record<ExtractionSource, number> = {
    'json-ld': 0,
    opengraph: 0,
    meta: 0,
  };
  const platformsBreakdown: Record<string, number> = {};

  let productsExtracted = 0;
  for (const rec of records) {
    if (rec.ok && rec.isProduct) {
      productsExtracted++;
      if (rec.extractionSource) {
        extractionSourcesBreakdown[rec.extractionSource]++;
      }
      if (rec.platformHint) {
        platformsBreakdown[rec.platformHint] = (platformsBreakdown[rec.platformHint] ?? 0) + 1;
      }
    }
  }

  const summary: ExtractionRunSummary = {
    discoverFromSitemap: options.discoverFromSitemap,
    seedUrlsCount: options.seedUrls.length,
    discoveredSitemapUrlsCount,
    urlsAttempted: records.length,
    productsExtracted,
    nonProductOrFailedCount: records.length - productsExtracted,
    redirectedUrls: records.filter((r) => r.redirected).length,
    extractionSourcesBreakdown,
    platformsBreakdown,
    durationMs: Date.now() - startedAt,
  };

  return { records, summary };
}
