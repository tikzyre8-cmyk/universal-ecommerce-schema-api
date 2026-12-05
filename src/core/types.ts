export type UrlEntry = string | { url?: string };

export type ExtractionSource = 'json-ld' | 'opengraph' | 'meta';

export type PlatformHint =
  | 'shopify'
  | 'woocommerce'
  | 'bigcommerce'
  | 'magento'
  | 'squarespace'
  | 'wix'
  | 'prestashop'
  | 'shopware'
  | 'salesforce-commerce'
  | 'ecwid'
  | 'webflow'
  | 'custom';

export interface EcommerceSchemaInput {
  url?: string;
  urls?: UrlEntry[];
  startUrls?: UrlEntry[];
  discoverFromSitemap?: boolean;
  mode?: 'urls_only' | 'sitemap';
  maxProducts?: number;
  productUrlPattern?: string;
  includeImages?: boolean;
  includeDescription?: boolean;
  maxDescriptionChars?: number;
  concurrency?: number;
  timeoutMs?: number;
}

export interface ValidatedOptions {
  seedUrls: string[];
  discoverFromSitemap: boolean;
  maxProducts: number;
  productUrlPattern: RegExp | null;
  productUrlPatternRaw: string | null;
  includeImages: boolean;
  includeDescription: boolean;
  maxDescriptionChars: number;
  concurrency: number;
  timeoutMs: number;
}

export interface RedirectHop {
  url: string;
  statusCode: number;
}

export interface HttpFetchTrace {
  ok: boolean;
  requestedUrl: string;
  finalUrl: string;
  statusCode: number | null;
  redirected: boolean;
  redirectHops: number;
  redirectChain: RedirectHop[];
  hasRedirectLoop: boolean;
  contentType: string | null;
  headers: Record<string, string>;
  bodyText: string;
  responseTimeMs: number;
  skippedReason: string | null;
  error: string | null;
}

export interface ExtractedProductData {
  canonicalUrl: string | null;
  platformHint: PlatformHint;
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
  extractionSource: ExtractionSource | null;
  isProduct: boolean;
}

export interface NormalizedProductRecord {
  url: string;
  canonicalUrl: string | null;
  platformHint: PlatformHint | null;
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
  extractionSource: ExtractionSource | null;
  finalUrl: string;
  ok: boolean;
  isProduct: boolean;
  statusCode: number | null;
  redirected: boolean;
  redirectHops: number;
  skippedReason: string | null;
  error: string | null;
  responseTimeMs: number;
  extractedAt: string;
}

export interface ExtractionRunSummary {
  discoverFromSitemap: boolean;
  seedUrlsCount: number;
  discoveredSitemapUrlsCount: number;
  urlsAttempted: number;
  productsExtracted: number;
  nonProductOrFailedCount: number;
  redirectedUrls: number;
  extractionSourcesBreakdown: Record<ExtractionSource, number>;
  platformsBreakdown: Record<string, number>;
  durationMs: number;
}
