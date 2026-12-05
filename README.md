# Universal E-Commerce Schema & Product API (JSON-LD, OG & MCP)

Extract **clean, normalized product JSON** (`name`, `brand`, `sku`, `gtin`, `mpn`, `price`, `currency`, `availability`, `condition`, `ratingValue`, `reviewCount`, `category`, `images`, `description`, `platformHint`, `extractionSource`) from **any e-commerce store** in **128 MB RAM** using **pure Node.js / TypeScript (`fetch` + `cheerio`)**—with **zero Playwright, zero Puppeteer, and zero headless browsers**.

Priced at **\$1.50 per 1,000 parsed products** (`$0.0015 / product` with **\$0 start fee**), built for **price intelligence**, **catalog normalization**, **n8n / Make.com automations**, and **AI Agents via Apify MCP**.

---

## Why Use This Actor Instead of Browser Scrapers?

- **Universal Schema Normalization (JSON-LD + OpenGraph + Microdata):**
  - Parses `<script type="application/ld+json">` including `@graph` arrays, `Product`, `ProductGroup` (`hasVariant`), `Offer`, `AggregateOffer`, `UnitPriceSpecification`, `AggregateRating`, `Brand` (`@id` reference resolution), and `BreadcrumbList` categories.
  - Automatically falls back to OpenGraph product meta tags (`product:price:amount`, `og:price:currency`, `og:title`, `og:image`, `product:availability`, `product:brand`) and Schema.org Microdata (`[itemscope][itemtype*="schema.org/Product"]`).
- **Automatic Platform Hint Detection:** Identifies `shopify`, `woocommerce`, `bigcommerce`, `magento`, `squarespace`, `wix`, `prestashop`, `shopware`, `salesforce-commerce`, `ecwid`, `webflow`, or `custom` storefronts.
- **Optional `sitemap.xml` Product Discovery:** Enable `discoverFromSitemap: true` on any store root or sitemap URL (`sitemap.xml`, `sitemap_products_1.xml`, `product-sitemap.xml`, `xmlsitemap.php`) to discover and parse products up to `maxProducts` (default `25`).
- **99%+ Net Compute Margin in 128 MB RAM:** Bounded streaming reads, strict `AbortController` timeouts, manual redirect tracing (`301`/`302`/`307`/`308`), and HTML tag/entity cleanup (`cleanText`) without Chromium overhead.
- **Fair Pay-Per-Event Billing:** Charged **`$0.0015` only for verified parsed products (`ok: true`, `isProduct: true`)**—404s, unreachable URLs, and non-product pages (articles/homepages) are returned in the dataset at **\$0.00 charge**.

---

## Quick Start Input

Click **Start** immediately with the pre-configured defaults, or customize:

```json
{
  "urls": [
    "https://woocommerce.com/products/woocommerce-subscriptions/",
    "https://mountaincrestgardens.com/gasteraloe-flow/",
    "https://www.ifixit.com/products/pro-tech-toolkit",
    "https://www.adafruit.com/product/4295",
    "https://www.prusa3d.com/product/original-prusa-mk4s-3d-printer-kit/"
  ],
  "discoverFromSitemap": false,
  "maxProducts": 25,
  "includeImages": true,
  "includeDescription": true,
  "maxDescriptionChars": 1200,
  "concurrency": 5,
  "timeoutMs": 12000
}
```

### Key Input Parameters

- **`urls` / `url`**: Pass a batch list of product URLs (`urls`) or a single `url` shorthand for MCP tool calls.
- **`discoverFromSitemap`** *(default `false`)*: Probes `robots.txt` and common e-commerce sitemaps (`sitemap_products_1.xml`, `product-sitemap.xml`, `xmlsitemap.php`, `sitemap.xml`) to discover product URLs automatically.
- **`maxProducts`** *(default `25`, max `5000`)*: Strict Pay-Per-Event spending cap across the entire run.
- **`productUrlPattern`** *(optional)*: Regex or substring filter (e.g. `/products/`) for discovered sitemap URLs.
- **`includeImages` & `includeDescription` & `maxDescriptionChars`**: Control payload compactness for AI agents and MCP context windows.

---

## Normalized Output Schema (Verified Live Cloud Run)

In a verified live Apify Cloud benchmark at **128 MB RAM** (`Ota4q2m8SYxmCdSwv`) across 5 diverse real e-commerce stores (`woocommerce.com`, `mountaincrestgardens.com`, `ifixit.com`, `adafruit.com`, `prusa3d.com`), the Actor extracted **5/5 products** (`1` WooCommerce, `1` BigCommerce `ProductGroup`, `1` Shopify, `2` custom JSON-LD stores) using **`73.1 MB` peak container RAM** (`61.7 MB` average), **`0.00159` Compute Units**, and **`$0.000458` total platform cost** in `45.81s` (`39.51s` extraction across global origins including a 23.9s EU retry).

Every dataset item outputs one uniform schema regardless of platform (`WooCommerce`, `BigCommerce`, `Shopify`, `Magento`, or custom stores):

```json
{
  "url": "https://www.ifixit.com/products/pro-tech-toolkit",
  "canonicalUrl": "https://www.ifixit.com/products/pro-tech-toolkit",
  "platformHint": "shopify",
  "name": "iFixit Pro Tech® Toolkit: Computer, Phone, Electronics Repair Kit",
  "brand": "iFixit",
  "sku": "IF145-307-4",
  "gtin": "856235006429",
  "mpn": null,
  "price": 74.99,
  "currency": "USD",
  "availability": "InStock",
  "condition": null,
  "ratingValue": 4.9,
  "reviewCount": 3287,
  "category": "Store > Tools > Toolkits",
  "images": [
    "https://cdn.shopify.com/s/files/1/0045/4092/4007/files/ckpuwVFwUFVCivaY_886e6aeb-2f68-4886-8dd3-fc2c3c838c50.jpg?v=1788368294"
  ],
  "description": "The original electronics toolkit: Designed for computer, smartphone, tablet, and gaming repair, backed by thousands of free instructions.",
  "extractionSource": "json-ld",
  "finalUrl": "https://www.ifixit.com/products/pro-tech-toolkit",
  "ok": true,
  "isProduct": true,
  "statusCode": 200,
  "redirected": false,
  "redirectHops": 0,
  "skippedReason": null,
  "error": null,
  "responseTimeMs": 410,
  "extractedAt": "2026-12-05T17:00:00.000Z"
}
```

---

## Native MCP Integration Guide (`mcp.apify.com`)

Connect this Actor directly to **Claude Desktop**, **Cursor**, or **Windsurf** via Apify's official Streamable HTTP MCP server. Replace `<YOUR_APIFY_TOKEN>` with your Apify API token.

### Claude Desktop (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "universal-ecommerce-schema": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://mcp.apify.com/?actors=deliberate_gratitude_shj/universal-ecommerce-schema-api",
        "--header",
        "Authorization: Bearer <YOUR_APIFY_TOKEN>"
      ]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "universal-ecommerce-schema": {
      "url": "https://mcp.apify.com/?actors=deliberate_gratitude_shj/universal-ecommerce-schema-api",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_TOKEN>"
      }
    }
  }
}
```

### Windsurf (`~/.codeium/windsurf/mcp_config.json`)
```json
{
  "mcpServers": {
    "universal-ecommerce-schema": {
      "serverUrl": "https://mcp.apify.com/?actors=deliberate_gratitude_shj/universal-ecommerce-schema-api",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_TOKEN>"
      }
    }
  }
}
```

---

## n8n & Make.com Quick Guide

- **Method:** `POST`
- **URL:** `https://api.apify.com/v2/acts/deliberate_gratitude_shj~universal-ecommerce-schema-api/run-sync-get-dataset-items?token=<YOUR_APIFY_TOKEN>`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "urls": [
    "https://woocommerce.com/products/woocommerce-subscriptions/",
    "https://mountaincrestgardens.com/gasteraloe-flow/",
    "https://www.ifixit.com/products/pro-tech-toolkit"
  ],
  "maxProducts": 25
}
```

---

## Transparent Pay-Per-Event Pricing

Simple, predictable **Pay-Per-Event (PPE)** billing — **\$0.00 actor start fee** and **\$0.0015 per parsed product** (`$1.50` per `1,000` URLs). Test free inside Apify's monthly \$5 developer credit (3,300+ product URLs/month free).

| Parsed Products | Event Rate (`product-parsed`) | Estimated Total Cost |
|---:|---:|---:|
| **25 products** (Default Cap) | \$0.0015 / URL | **\$0.0375** |
| **100 products** | \$0.0015 / URL | **\$0.15** |
| **1,000 products** | \$0.0015 / URL | **\$1.50** |
| **5,000 products** | \$0.0015 / URL | **\$7.50** |

*404 responses, unreachable domains, and non-product pages are returned cleanly at **\$0.00 charge**.*
