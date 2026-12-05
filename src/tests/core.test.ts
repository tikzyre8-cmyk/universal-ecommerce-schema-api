import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cleanText,
  extractEcommerceProductFromHtml,
  normalizeAvailability,
  normalizeCondition,
  parsePrice,
} from '../core/extractor.js';
import { extractEcommerceSchemas } from '../core/runner.js';
import { parseRobotsSitemaps, parseSitemapXml } from '../core/sitemap.js';
import { InputValidationError, normalizeTargetUrl, validateInput } from '../utils/validate.js';

test('validateInput & normalizeTargetUrl handle defaults, single url override, and invalid inputs', () => {
  assert.equal(normalizeTargetUrl('adafruit.com/product/4295#specs'), 'https://adafruit.com/product/4295');

  const defaults = validateInput({});
  assert.equal(defaults.seedUrls.length, 3);
  assert.equal(defaults.maxProducts, 25);
  assert.equal(defaults.concurrency, 3);
  assert.equal(defaults.discoverFromSitemap, false);

  const explicitEmpty = validateInput({ urls: [] });
  assert.equal(explicitEmpty.seedUrls.length, 0);

  const singleOverride = validateInput({
    url: 'https://www.adafruit.com/product/4295',
    urls: [
      'https://woocommerce.com/products/woocommerce-subscriptions/',
      'https://www.ifixit.com/products/pro-tech-toolkit',
      'https://www.adafruit.com/product/4295',
    ],
  });
  assert.deepEqual(singleOverride.seedUrls, ['https://www.adafruit.com/product/4295']);

  assert.throws(() => validateInput({ url: 'http://127.0.0.1/admin' }), InputValidationError);
  assert.throws(() => validateInput({ url: 'ftp://shop.example.com/a' }), InputValidationError);
});

test('parsePrice, cleanText, normalizeAvailability, and normalizeCondition normalize edge cases', () => {
  assert.equal(parsePrice('$1,299.99'), 1299.99);
  assert.equal(parsePrice('29,95 €'), 29.95);
  assert.equal(parsePrice(49.5), 49.5);
  assert.equal(cleanText('<p>Good guess &amp; that&#39;s <b>fast</b>! &lsquo;Flow&rsquo; &mdash; Pro&trade;</p>'), "Good guess & that's fast! 'Flow' — Pro™");
  assert.equal(normalizeAvailability('https://schema.org/InStock'), 'InStock');
  assert.equal(normalizeAvailability('out of stock'), 'OutOfStock');
  assert.equal(normalizeCondition('https://schema.org/NewCondition'), 'NewCondition');
});

test('extractEcommerceProductFromHtml parses JSON-LD @graph, UnitPriceSpecification, BreadcrumbList, and ProductGroup', () => {
  const wooHtml = `
    <!doctype html>
    <html>
      <head>
        <link rel="canonical" href="https://shop.example/products/pro-plugin" />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Organization",
                "@id": "https://shop.example/#org",
                "name": "WooLabs"
              },
              {
                "@type": "BreadcrumbList",
                "itemListElement": [
                  { "@type": "ListItem", "position": 1, "name": "Home" },
                  { "@type": "ListItem", "position": 2, "name": "Extensions" },
                  { "@type": "ListItem", "position": 3, "name": "Subscriptions" },
                  { "@type": "ListItem", "position": 4, "name": "Pro Subscriptions Plugin" }
                ]
              },
              {
                "@type": "Product",
                "name": "Pro Subscriptions Plugin",
                "brand": { "@id": "https://shop.example/#org" },
                "sku": 508,
                "gtin13": "0123456789012",
                "mpn": "MPN-508",
                "description": "<p>Automate recurring billing &amp; save time&#39;s worth.</p>",
                "image": { "@type": "ImageObject", "url": "/images/sub.png" },
                "aggregateRating": { "@type": "AggregateRating", "ratingValue": "4.8", "reviewCount": "142" },
                "offers": [
                  {
                    "@type": "Offer",
                    "priceSpecification": [
                      { "@type": "UnitPriceSpecification", "price": "279.00", "priceCurrency": "USD" }
                    ],
                    "availability": "https://schema.org/InStock",
                    "itemCondition": "https://schema.org/NewCondition"
                  }
                ]
              }
            ]
          }
        </script>
      </head>
      <body><div class="woocommerce"></div></body>
    </html>
  `;

  const woo = extractEcommerceProductFromHtml(
    wooHtml,
    'https://shop.example/products/pro-plugin',
    {},
    { includeImages: true, includeDescription: true, maxDescriptionChars: 1200 },
  );

  assert.equal(woo.isProduct, true);
  assert.equal(woo.extractionSource, 'json-ld');
  assert.equal(woo.platformHint, 'woocommerce');
  assert.equal(woo.name, 'Pro Subscriptions Plugin');
  assert.equal(woo.brand, 'WooLabs');
  assert.equal(woo.sku, '508');
  assert.equal(woo.gtin, '0123456789012');
  assert.equal(woo.mpn, 'MPN-508');
  assert.equal(woo.price, 279);
  assert.equal(woo.currency, 'USD');
  assert.equal(woo.availability, 'InStock');
  assert.equal(woo.condition, 'NewCondition');
  assert.equal(woo.ratingValue, 4.8);
  assert.equal(woo.reviewCount, 142);
  assert.equal(woo.category, 'Extensions > Subscriptions');
  assert.deepEqual(woo.images, ['https://shop.example/images/sub.png']);
  assert.equal(woo.description, "Automate recurring billing & save time's worth.");

  const productGroupHtml = `
    <!doctype html>
    <html>
      <head>
        <meta property="product:price:amount" content="19.99" />
        <meta property="product:price:currency" content="USD" />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org/",
            "@type": "ProductGroup",
            "name": "Desert Succulent",
            "productGroupID": "GRP-99",
            "brand": { "@type": "Brand", "name": "Mountain Crest" },
            "hasVariant": [
              {
                "@type": "Product",
                "sku": "SUCC-2IN",
                "image": "https://cdn11.bigcommerce.com/img1.jpg",
                "offers": {
                  "@type": "AggregateOffer",
                  "lowPrice": "6.99",
                  "highPrice": "12.99",
                  "priceCurrency": "USD",
                  "availability": "https://schema.org/InStock"
                }
              }
            ]
          }
        </script>
      </head>
      <body><script>window.BCData = {};</script></body>
    </html>
  `;

  const bigc = extractEcommerceProductFromHtml(
    productGroupHtml,
    'https://bigc.example/desert-succulent/',
    {},
    { includeImages: true, includeDescription: true, maxDescriptionChars: 1200 },
  );
  assert.equal(bigc.isProduct, true);
  assert.equal(bigc.platformHint, 'bigcommerce');
  assert.equal(bigc.sku, 'SUCC-2IN');
  assert.equal(bigc.price, 6.99);
  assert.equal(bigc.currency, 'USD');
  assert.equal(bigc.availability, 'InStock');
  assert.deepEqual(bigc.images, ['https://cdn11.bigcommerce.com/img1.jpg']);
});

test('extractEcommerceProductFromHtml falls back to OpenGraph and Microdata and rejects non-product pages', () => {
  const ogOnlyHtml = `
    <!doctype html>
    <html>
      <head>
        <meta property="og:type" content="product" />
        <meta property="og:title" content="Apex Mechanical Keyboard" />
        <meta property="product:price:amount" content="149.00" />
        <meta property="product:price:currency" content="EUR" />
        <meta property="product:availability" content="in stock" />
        <meta property="product:brand" content="ApexGear" />
        <meta property="og:image" content="https://cdn.shopify.com/kb.jpg" />
        <meta property="og:description" content="Hot-swappable 75% keyboard." />
      </head>
      <body></body>
    </html>
  `;
  const ogRes = extractEcommerceProductFromHtml(
    ogOnlyHtml,
    'https://store.example/products/kb',
    {},
    { includeImages: true, includeDescription: true, maxDescriptionChars: 1200 },
  );
  assert.equal(ogRes.isProduct, true);
  assert.equal(ogRes.extractionSource, 'opengraph');
  assert.equal(ogRes.platformHint, 'shopify');
  assert.equal(ogRes.price, 149);
  assert.equal(ogRes.currency, 'EUR');
  assert.equal(ogRes.availability, 'InStock');
  assert.equal(ogRes.brand, 'ApexGear');

  const microdataHtml = `
    <!doctype html>
    <html>
      <body>
        <div itemscope itemtype="https://schema.org/Product">
          <h1 itemprop="name">Brass Desk Lamp</h1>
          <span itemprop="brand">Lumens</span>
          <span itemprop="sku">LAMP-01</span>
          <div itemprop="offers" itemscope itemtype="https://schema.org/Offer">
            <meta itemprop="priceCurrency" content="GBP" />
            <span itemprop="price" content="85.50">£85.50</span>
            <link itemprop="availability" href="https://schema.org/PreOrder" />
          </div>
        </div>
      </body>
    </html>
  `;
  const microRes = extractEcommerceProductFromHtml(
    microdataHtml,
    'https://lamps.example/brass-desk-lamp',
    {},
    { includeImages: true, includeDescription: true, maxDescriptionChars: 1200 },
  );
  assert.equal(microRes.isProduct, true);
  assert.equal(microRes.extractionSource, 'meta');
  assert.equal(microRes.name, 'Brass Desk Lamp');
  assert.equal(microRes.brand, 'Lumens');
  assert.equal(microRes.sku, 'LAMP-01');
  assert.equal(microRes.price, 85.5);
  assert.equal(microRes.currency, 'GBP');
  assert.equal(microRes.availability, 'PreOrder');

  const articleHtml = `
    <!doctype html>
    <html>
      <head>
        <title>How HTTP Works</title>
        <meta property="og:type" content="article" />
        <meta property="og:title" content="How HTTP Works" />
      </head>
      <body><article><h1>How HTTP Works</h1><p>Just a blog post.</p></article></body>
    </html>
  `;
  const articleRes = extractEcommerceProductFromHtml(
    articleHtml,
    'https://blog.example/http',
    {},
    { includeImages: true, includeDescription: true, maxDescriptionChars: 1200 },
  );
  assert.equal(articleRes.isProduct, false);
  assert.equal(articleRes.extractionSource, null);
});

test('extractEcommerceSchemas handles sitemap discovery, redirects, non-products, and 404s', async () => {
  const mockFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (url === 'https://shop.test/robots.txt') {
      return new Response('Sitemap: https://shop.test/sitemap_index.xml\n', {
        status: 200,
        headers: { 'content-type': 'text/plain' },
      });
    }
    if (url === 'https://shop.test/sitemap_index.xml') {
      return new Response(
        `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
          <sitemap><loc>https://shop.test/blog-sitemap.xml</loc></sitemap>
          <sitemap><loc>https://shop.test/product-sitemap.xml</loc></sitemap>
        </sitemapindex>`,
        { status: 200, headers: { 'content-type': 'application/xml' } },
      );
    }
    if (url === 'https://shop.test/product-sitemap.xml') {
      return new Response(
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
          <url><loc>https://shop.test/product/widget-a</loc></url>
          <url><loc>https://shop.test/product/missing-404</loc></url>
          <url><loc>https://shop.test/about-us</loc></url>
        </urlset>`,
        { status: 200, headers: { 'content-type': 'application/xml' } },
      );
    }
    if (url === 'https://shop.test/product/widget-a') {
      return new Response(null, {
        status: 301,
        headers: { location: 'https://shop.test/products/widget-a' },
      });
    }
    if (url === 'https://shop.test/products/widget-a') {
      return new Response(
        `<!doctype html><html><head><script type="application/ld+json">
          {"@type":"Product","name":"Widget A","sku":"W-A","offers":{"@type":"Offer","price":"12.50","priceCurrency":"USD","availability":"https://schema.org/InStock"}}
        </script></head><body></body></html>`,
        { status: 200, headers: { 'content-type': 'text/html' } },
      );
    }
    if (url === 'https://shop.test/about-us') {
      return new Response(
        '<!doctype html><html><head><title>About Us</title></head><body><p>Company info</p></body></html>',
        { status: 200, headers: { 'content-type': 'text/html' } },
      );
    }
    return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/html' } });
  };

  const options = validateInput({
    url: 'https://shop.test',
    discoverFromSitemap: true,
    maxProducts: 10,
  });

  const { records, summary } = await extractEcommerceSchemas(options, mockFetch);
  assert.equal(summary.discoveredSitemapUrlsCount, 3);
  assert.equal(summary.productsExtracted, 1);
  assert.equal(summary.nonProductOrFailedCount, 2);

  const okRec = records.find((r) => r.ok);
  assert.equal(okRec?.name, 'Widget A');
  assert.equal(okRec?.price, 12.5);
  assert.equal(okRec?.redirected, true);

  const missingRec = records.find((r) => r.url.endsWith('missing-404'));
  assert.equal(missingRec?.ok, false);
  assert.equal(missingRec?.statusCode, 404);

  const aboutRec = records.find((r) => r.url.endsWith('about-us'));
  assert.equal(aboutRec?.ok, false);
  assert.equal(aboutRec?.isProduct, false);
  assert.equal(aboutRec?.statusCode, 200);
});

test('parseRobotsSitemaps & parseSitemapXml parse CDATA and entities', () => {
  assert.deepEqual(
    parseRobotsSitemaps('User-agent: *\nSitemap: https://a.com/sitemap.xml\n'),
    ['https://a.com/sitemap.xml'],
  );
  const parsed = parseSitemapXml(
    '<urlset><url><loc><![CDATA[https://a.com/p?x=1&amp;y=2]]></loc></url></urlset>',
  );
  assert.deepEqual(parsed.urls, ['https://a.com/p?x=1&y=2']);
});
