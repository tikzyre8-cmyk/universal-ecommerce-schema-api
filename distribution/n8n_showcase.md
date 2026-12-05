# n8n Showcase Post: Universal E-Commerce Product Schema & Price API at \$1.50/1k URLs

**Title:** Free n8n Template: Extract Clean Product JSON (Price, Availability, SKU, GTIN, Ratings) From Any Store in 128 MB RAM (Zero Playwright)

E-commerce price monitors and AI shopping workflows usually break in two ways: either you maintain fragile CSS selectors per store, or you boot headless Chromium browsers that burn gigabytes of RAM just to read `<script type="application/ld+json">` and OpenGraph tags.

I built an importable n8n template (`n8n_workflow.json`) powered by **[Universal E-Commerce Schema & Product API](https://apify.com/deliberate_gratitude_shj/universal-ecommerce-schema-api)** (Actor ID: `CxgeyQ1JilYZVqgtM`) in pure Node.js + Cheerio at **\$1.50 / 1,000 parsed products** (`$0.0015 / URL`, `$0` start fee):

1. Accepts individual product URLs, batch URL lists, or optional `discoverFromSitemap: true` (`sitemap.xml`, `sitemap_products_1.xml`, `product-sitemap.xml`, `xmlsitemap.php`) capped at `maxProducts` (default `25`).
2. Parses JSON-LD (`Product`, `ProductGroup`, `Offer`, `AggregateOffer`, `UnitPriceSpecification`, `AggregateRating`, `@graph` + `@id` references, `BreadcrumbList` categories), OpenGraph product tags (`product:price:amount`, `og:price:currency`, `og:title`, `og:image`), and Schema.org Microdata.
3. Normalizes WooCommerce, BigCommerce, Shopify, Magento, and custom stores into one flat product schema (`name`, `brand`, `sku`, `gtin`, `mpn`, `price`, `currency`, `availability`, `condition`, `ratingValue`, `reviewCount`, `category`, `images`, `description`, `platformHint`, `extractionSource`).
4. Splits results in n8n into:
   - **Parsed Product Branch:** Routes normalized product rows straight to Google Sheets, Airtable, Postgres/Supabase, or Slack price-drop alerts.
   - **404 / Non-Product Branch:** Logs non-product URLs or 404s cleanly at **$0.00** PPE charge.

### Setup (2 Minutes)
1. Import `n8n_workflow.json` into n8n.
2. Add an HTTP Query Auth credential (`token=<YOUR_APIFY_TOKEN>`) to **Extract Normalized Product Schema (Apify CxgeyQ1JilYZVqgtM)**.
3. Pass your target product URLs (or set `discoverFromSitemap: true` on a store root) and execute!
