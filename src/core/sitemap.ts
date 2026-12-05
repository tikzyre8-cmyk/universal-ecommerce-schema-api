import { fetchAuxiliaryText } from '../utils/http.js';
import { isLikelyBinaryAssetUrl, isRestrictedHost } from '../utils/validate.js';

export interface ParsedSitemap {
  isIndex: boolean;
  urls: string[];
  childSitemaps: string[];
}

const NON_PRODUCT_PATH_HINTS = [
  '/cart',
  '/checkout',
  '/account',
  '/login',
  '/register',
  '/wp-content/',
  '/wp-admin/',
  '/wp-json/',
  '/tag/',
  '/author/',
];

const LIKELY_PRODUCT_PATH_HINTS = [
  '/product/',
  '/products/',
  '/p/',
  '/dp/',
  '/item/',
  '/items/',
  '/shop/',
  '/store/',
];

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

/**
 * Extracts Sitemap: URLs from a site's robots.txt.
 */
export function parseRobotsSitemaps(rawText: string): string[] {
  const sitemaps: string[] = [];
  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.split('#')[0]?.trim() ?? '';
    if (!line) continue;
    const match = /^sitemap\s*:\s*(.+)$/i.exec(line);
    if (match?.[1]) {
      const candidate = match[1].trim();
      if (/^https?:\/\//i.test(candidate) && !sitemaps.includes(candidate)) {
        sitemaps.push(candidate);
      }
    }
  }
  return sitemaps;
}

/**
 * Parses a <urlset> or <sitemapindex> XML payload into normalized URLs and child sitemaps.
 */
export function parseSitemapXml(xml: string, baseUrl?: string): ParsedSitemap {
  const isIndex = /<sitemapindex[\s>]/i.test(xml);
  const urls: string[] = [];
  const childSitemaps: string[] = [];

  if (isIndex) {
    const blockRegex = /<sitemap\b[^>]*>([\s\S]*?)<\/sitemap>/gi;
    let blockMatch: RegExpExecArray | null;
    while ((blockMatch = blockRegex.exec(xml)) !== null) {
      const locMatch = /<loc\b[^>]*>([\s\S]*?)<\/loc>/i.exec(blockMatch[1]);
      if (locMatch?.[1]) {
        const resolved = resolveCandidateUrl(decodeXmlEntities(locMatch[1]), baseUrl);
        if (resolved && !childSitemaps.includes(resolved)) {
          childSitemaps.push(resolved);
        }
      }
    }
    return { isIndex: true, urls, childSitemaps };
  }

  const urlBlockRegex = /<url\b[^>]*>([\s\S]*?)<\/url>/gi;
  let urlMatch: RegExpExecArray | null;
  while ((urlMatch = urlBlockRegex.exec(xml)) !== null) {
    const locMatch = /<loc\b[^>]*>([\s\S]*?)<\/loc>/i.exec(urlMatch[1]);
    if (locMatch?.[1]) {
      const resolved = resolveCandidateUrl(decodeXmlEntities(locMatch[1]), baseUrl);
      if (resolved && !urls.includes(resolved)) {
        urls.push(resolved);
      }
    }
  }

  if (urls.length === 0) {
    const bareLocRegex = /<loc\b[^>]*>([\s\S]*?)<\/loc>/gi;
    let locMatch: RegExpExecArray | null;
    while ((locMatch = bareLocRegex.exec(xml)) !== null) {
      const resolved = resolveCandidateUrl(decodeXmlEntities(locMatch[1]), baseUrl);
      if (resolved && !urls.includes(resolved)) {
        urls.push(resolved);
      }
    }
  }

  return { isIndex: false, urls, childSitemaps };
}

function resolveCandidateUrl(raw: string, baseUrl?: string): string | null {
  try {
    const parsed = baseUrl ? new URL(raw, baseUrl) : new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (isRestrictedHost(parsed.hostname)) return null;
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return null;
  }
}

function scoreChildSitemap(sitemapUrl: string): number {
  const lower = sitemapUrl.toLowerCase();
  if (lower.includes('product')) return 0;
  if (lower.includes('catalog') || lower.includes('item') || lower.includes('shop')) return 1;
  if (lower.includes('blog') || lower.includes('post') || lower.includes('page') || lower.includes('news')) return 3;
  return 2;
}

function isExcludedSitemapCandidate(url: string): boolean {
  if (isLikelyBinaryAssetUrl(url)) return true;
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.toLowerCase();
    if (pathname === '/' || pathname === '') return true;
    return NON_PRODUCT_PATH_HINTS.some((hint) => pathname.includes(hint));
  } catch {
    return true;
  }
}

function looksLikeProductUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return LIKELY_PRODUCT_PATH_HINTS.some((hint) => pathname.includes(hint));
  } catch {
    return false;
  }
}

/**
 * Discovers product candidate URLs from a store domain, sitemap.xml, or xmlsitemap.php.
 */
export async function discoverSitemapProductUrls(
  seedUrl: string,
  options: {
    limit: number;
    productUrlPattern: RegExp | null;
    timeoutMs: number;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const parsedSeed = new URL(seedUrl);
  const origin = parsedSeed.origin;
  const lowerSeed = seedUrl.toLowerCase();
  const isExplicitSitemap =
    lowerSeed.endsWith('.xml') ||
    lowerSeed.includes('xmlsitemap.php') ||
    lowerSeed.includes('sitemap');

  const candidateSitemaps: string[] = [];
  if (isExplicitSitemap) {
    candidateSitemaps.push(seedUrl);
  } else {
    const robotsRes = await fetchAuxiliaryText(
      `${origin}/robots.txt`,
      { timeoutMs: Math.min(options.timeoutMs, 6000), maxBytes: 128_000 },
      fetchImpl,
    );
    if (robotsRes && !robotsRes.contentType.includes('text/html')) {
      for (const sm of parseRobotsSitemaps(robotsRes.text)) {
        if (!candidateSitemaps.includes(sm)) candidateSitemaps.push(sm);
      }
    }

    const commonEcomSitemaps = [
      `${origin}/sitemap_products_1.xml`,
      `${origin}/product-sitemap.xml`,
      `${origin}/wp-sitemap-posts-product-1.xml`,
      `${origin}/xmlsitemap.php`,
      `${origin}/sitemap.xml`,
      `${origin}/sitemap_index.xml`,
    ];
    for (const sm of commonEcomSitemaps) {
      if (!candidateSitemaps.includes(sm)) candidateSitemaps.push(sm);
    }
  }

  const collected: string[] = [];
  const seenUrls = new Set<string>();
  const visitedSitemaps = new Set<string>();
  const queue = [...candidateSitemaps];

  // Prioritize product-named sitemaps first.
  queue.sort((a, b) => scoreChildSitemap(a) - scoreChildSitemap(b));

  const maxSitemapsToRead = 8;
  const targetBuffer = Math.max(options.limit * 2, options.limit + 10);

  while (queue.length > 0 && visitedSitemaps.size < maxSitemapsToRead && collected.length < targetBuffer) {
    const sitemapUrl = queue.shift()!;
    if (visitedSitemaps.has(sitemapUrl)) continue;
    visitedSitemaps.add(sitemapUrl);

    const res = await fetchAuxiliaryText(
      sitemapUrl,
      { timeoutMs: Math.min(options.timeoutMs, 10000) },
      fetchImpl,
    );
    if (!res || !res.text.trim()) continue;
    if (res.contentType.includes('text/html') && !res.text.includes('<urlset') && !res.text.includes('<sitemapindex')) {
      continue;
    }

    const parsed = parseSitemapXml(res.text, res.finalUrl);
    if (parsed.isIndex && parsed.childSitemaps.length > 0) {
      const sortedChildren = [...parsed.childSitemaps].sort(
        (a, b) => scoreChildSitemap(a) - scoreChildSitemap(b),
      );
      for (const child of sortedChildren.slice(0, 6)) {
        if (!visitedSitemaps.has(child) && !queue.includes(child)) {
          queue.unshift(child);
        }
      }
      // Re-sort queue so product child sitemaps stay ahead of generic fallbacks.
      queue.sort((a, b) => scoreChildSitemap(a) - scoreChildSitemap(b));
      continue;
    }

    const isDedicatedProductSitemap = scoreChildSitemap(sitemapUrl) <= 1;
    const prioritized: string[] = [];
    const fallback: string[] = [];

    for (const candidate of parsed.urls) {
      if (seenUrls.has(candidate)) continue;
      if (isExcludedSitemapCandidate(candidate)) continue;
      if (options.productUrlPattern && !options.productUrlPattern.test(candidate)) continue;
      seenUrls.add(candidate);

      if (isDedicatedProductSitemap || looksLikeProductUrl(candidate)) {
        prioritized.push(candidate);
      } else {
        fallback.push(candidate);
      }
    }

    for (const url of [...prioritized, ...fallback]) {
      collected.push(url);
      if (collected.length >= targetBuffer) break;
    }

    // If this explicit/priority sitemap already yielded product URLs up to limit, stop probing fallback sitemaps.
    if (collected.length >= options.limit && isDedicatedProductSitemap) {
      break;
    }
  }

  return collected.slice(0, options.limit);
}
