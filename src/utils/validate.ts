import type { EcommerceSchemaInput, UrlEntry, ValidatedOptions } from '../core/types.js';

export class InputValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputValidationError';
  }
}

export const DEFAULT_SEED_URLS: readonly string[] = [
  'https://woocommerce.com/products/woocommerce-subscriptions/',
  'https://mountaincrestgardens.com/gasteraloe-flow/',
  'https://www.ifixit.com/products/pro-tech-toolkit',
  'https://www.adafruit.com/product/4295',
  'https://www.prusa3d.com/product/original-prusa-mk4s-3d-printer-kit/',
];

const BLOCKED_ASSET_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.bmp', '.avif',
  '.pdf', '.zip', '.tar', '.gz', '.bz2', '.rar', '.7z',
  '.mp3', '.mp4', '.wav', '.webm', '.mov', '.avi',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.css', '.js', '.mjs', '.map', '.wasm', '.exe', '.dmg', '.pkg',
]);

/**
 * Checks whether a hostname resolves to a private, loopback, or link-local address.
 */
export function isRestrictedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.startsWith('fe80:') ||
    host.startsWith('fc') ||
    host.startsWith('fd')
  ) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }

  return false;
}

/**
 * Normalizes a raw HTTP/HTTPS URL or domain string and strips any #fragment.
 */
export function normalizeTargetUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new InputValidationError('URL entry cannot be empty.');
  }

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new InputValidationError(
      `Invalid URL "${raw}": provide a valid HTTP/HTTPS URL such as "https://www.adafruit.com/product/4295".`,
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new InputValidationError(
      `Unsupported protocol "${parsed.protocol}" in "${raw}": only http:// and https:// URLs are supported.`,
    );
  }

  if (isRestrictedHost(parsed.hostname) || !parsed.hostname.includes('.')) {
    throw new InputValidationError(
      `Invalid or restricted host "${parsed.hostname}" in "${raw}": provide a public internet URL.`,
    );
  }

  parsed.hash = '';
  return parsed.toString();
}

export function isLikelyBinaryAssetUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const lastDot = pathname.lastIndexOf('.');
    if (lastDot === -1) return false;
    return BLOCKED_ASSET_EXTENSIONS.has(pathname.slice(lastDot));
  } catch {
    return false;
  }
}

function parseOptionalInt(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new InputValidationError(
      `Invalid "${field}": expected an integer between ${min} and ${max}. Received: ${JSON.stringify(value)}.`,
    );
  }
  return value;
}

function extractUrlString(entry: UrlEntry, idx: number, fieldName: string): string {
  if (typeof entry === 'string') return entry.trim();
  if (entry && typeof entry === 'object' && typeof entry.url === 'string') {
    return entry.url.trim();
  }
  throw new InputValidationError(
    `Invalid "${fieldName}[${idx}]": expected a URL string or {"url": "https://..."} object.`,
  );
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, idx) => item === b[idx]);
}

function compileProductUrlPattern(rawPattern: unknown): { regex: RegExp | null; raw: string | null } {
  if (rawPattern === undefined || rawPattern === null) {
    return { regex: null, raw: null };
  }
  if (typeof rawPattern !== 'string') {
    throw new InputValidationError('Invalid "productUrlPattern": expected a string pattern.');
  }
  const trimmed = rawPattern.trim();
  if (!trimmed) {
    return { regex: null, raw: null };
  }
  try {
    return { regex: new RegExp(trimmed, 'i'), raw: trimmed };
  } catch {
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return { regex: new RegExp(escaped, 'i'), raw: trimmed };
  }
}

/**
 * Validates and normalizes Actor input supporting single `url`, batch `urls`, or `startUrls`.
 */
export function validateInput(
  raw: EcommerceSchemaInput | null | undefined,
): ValidatedOptions {
  if (raw !== undefined && raw !== null && typeof raw !== 'object') {
    throw new InputValidationError(
      'Invalid input: expected a JSON object, e.g. {"urls": ["https://www.adafruit.com/product/4295"]}.',
    );
  }

  const input = raw ?? {};
  const discoverFromSitemap =
    input.discoverFromSitemap !== undefined
      ? Boolean(input.discoverFromSitemap)
      : input.mode === 'sitemap';

  const maxProducts = parseOptionalInt(input.maxProducts, 'maxProducts', 1, 5000) ?? 25;
  const { regex: productUrlPattern, raw: productUrlPatternRaw } = compileProductUrlPattern(
    input.productUrlPattern,
  );
  const includeImages = input.includeImages === undefined ? true : Boolean(input.includeImages);
  const includeDescription =
    input.includeDescription === undefined ? true : Boolean(input.includeDescription);
  const maxDescriptionChars =
    parseOptionalInt(input.maxDescriptionChars, 'maxDescriptionChars', 0, 50000) ?? 1200;
  const concurrency = parseOptionalInt(input.concurrency, 'concurrency', 1, 20) ?? 5;
  const timeoutMs = parseOptionalInt(input.timeoutMs, 'timeoutMs', 2000, 30000) ?? 12000;

  if (input.url !== undefined && typeof input.url !== 'string') {
    throw new InputValidationError('Invalid "url": expected a string URL.');
  }
  const singleUrl = typeof input.url === 'string' ? input.url.trim() : '';

  let explicitUrls: string[] = [];
  if (input.urls !== undefined) {
    if (!Array.isArray(input.urls)) {
      throw new InputValidationError('Invalid "urls": expected an array of URL strings.');
    }
    explicitUrls = input.urls
      .map((entry, idx) => extractUrlString(entry, idx, 'urls'))
      .filter(Boolean);
  }

  let explicitStartUrls: string[] = [];
  if (input.startUrls !== undefined) {
    if (!Array.isArray(input.startUrls)) {
      throw new InputValidationError('Invalid "startUrls": expected an array of URL strings.');
    }
    explicitStartUrls = input.startUrls
      .map((entry, idx) => extractUrlString(entry, idx, 'startUrls'))
      .filter(Boolean);
  }

  // If caller provided `url` or `startUrls` while Apify injected default `urls`, prioritize caller's target.
  const urlsAreSchemaDefaults = arraysEqual(explicitUrls, DEFAULT_SEED_URLS);
  const rawCandidates: string[] = [];

  if (singleUrl) {
    rawCandidates.push(singleUrl);
    if (!urlsAreSchemaDefaults) {
      rawCandidates.push(...explicitUrls);
    }
    rawCandidates.push(...explicitStartUrls);
  } else if (explicitStartUrls.length > 0 && (explicitUrls.length === 0 || urlsAreSchemaDefaults)) {
    rawCandidates.push(...explicitStartUrls);
  } else {
    rawCandidates.push(...explicitUrls);
  }

  const seedUrls: string[] = [];
  const seen = new Set<string>();
  for (const item of rawCandidates) {
    const normalized = normalizeTargetUrl(item);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      seedUrls.push(normalized);
    }
  }

  return {
    seedUrls,
    discoverFromSitemap,
    maxProducts,
    productUrlPattern,
    productUrlPatternRaw,
    includeImages,
    includeDescription,
    maxDescriptionChars,
    concurrency,
    timeoutMs,
  };
}
