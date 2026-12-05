# Problem-First Launch Posts (`universal-ecommerce-schema-api`)

---

## 1. Dev.to Technical Engineering Article

**Title:** Parsing Product JSON-LD (`@graph`, `ProductGroup`, `UnitPriceSpecification`), OpenGraph & Microdata Across Any Store in 73 MB RAM (Zero Browsers)

**Tags:** `ecommerce`, `typescript`, `webdev`, `ai`

Most price-monitoring and e-commerce catalog pipelines either brittle-code CSS selectors for every single storefront or launch headless Playwright/Puppeteer containers that burn 400+ MB of RAM just to extract structured product data that is already sitting in `<script type="application/ld+json">`, OpenGraph meta tags, or Schema.org Microdata.

We built an open-source TypeScript + Cheerio Apify Actor ([GitHub](https://github.com/tikzyre8-cmyk/universal-ecommerce-schema-api) | [Apify Store](https://apify.com/deliberate_gratitude_shj/universal-ecommerce-schema-api)) that normalizes any public product page—across WooCommerce, BigCommerce, Shopify, Magento, and custom stores—into one uniform JSON schema inside a **128 MB RAM** container at **\$1.50 / 1,000 parsed products** (`$0.0015 / URL`, `$0` start fee).

### Real-World Schema Quirks We Solved in Pure TypeScript

Parsing real e-commerce stores quickly reveals why naive `JSON.parse(ldJson).offers.price` breaks across platforms:

1. **WooCommerce `@graph` + `UnitPriceSpecification` + HTML in Categories:**
   WooCommerce routinely nests `Product` inside `@graph`, links `brand` / `seller` via `@id` references, stores price inside `offers[0].priceSpecification[0].price` (`UnitPriceSpecification`) rather than `offers[0].price`, and embeds raw `<a href="...">` anchor tags inside `category`. Our normalizer builds a per-page `@id` lookup map, traverses `priceSpecification`, resolves `ImageObject`s, and strips HTML tags + entities cleanly.
2. **BigCommerce `ProductGroup` + `hasVariant`:**
   Stores running BigCommerce Stencil themes frequently wrap variants under `@type: "ProductGroup"` with `productGroupID` and `hasVariant[]` arrays of variant `Product`s + `AggregateOffer` ranges. Our extractor merges top-level `ProductGroup` fields with variant offers (`InStock` preferred, lowest price fallback) and variant SKUs/images.
3. **Shopify Multi-Script Blocks + `BreadcrumbList` Category Inference:**
   Many Shopify themes emit separate `BreadcrumbList`, `Product`, and `WebPage` JSON-LD blocks—with `Product.category` omitted. We reconstruct clean hierarchical categories (`Store > Tools > Toolkits`) from `BreadcrumbList` while stripping leading `"Home"` and trailing product-title items.
4. **Custom Store Numeric SKUs, Entity-Encoded Descriptions & Fallbacks:**
   Some stores emit numeric `sku: 4295` or HTML entities (`&#39;`, `&lsquo;`, `&rsquo;`) inside JSON-LD strings, or omit JSON-LD entirely in favor of OpenGraph (`product:price:amount`, `og:price:currency`) or Microdata (`[itemscope][itemtype*="schema.org/Product"]`). Our pipeline merges `json-ld` -> `opengraph` -> `meta` in deterministic priority and explicitly rejects non-product pages (`isProduct: false`) and 404s at **\$0.00 PPE charge**.
5. **Zero-Browser `sitemap.xml` Discovery:**
   Enable `discoverFromSitemap: true` on any store root (`robots.txt`, `/sitemap_products_1.xml`, `/product-sitemap.xml`, `/xmlsitemap.php`, `/sitemap.xml`) to auto-discover product URLs capped safely by `maxProducts` (default `25`).

### Verified Live Apify Cloud Benchmark (128 MB RAM)

Across 5 real public stores (`woocommerce.com/products/woocommerce-subscriptions/`, `mountaincrestgardens.com/gasteraloe-flow/`, `ifixit.com/products/pro-tech-toolkit`, `adafruit.com/product/4295`, and `prusa3d.com/product/original-prusa-mk4s-3d-printer-kit/`):
- **Extracted:** `5/5` normalized product records (`1` WooCommerce, `1` BigCommerce `ProductGroup`, `1` Shopify, `2` custom JSON-LD stores)
- **Peak Container RAM:** **`73.1 MB`** (`61.7 MB` average inside a `128 MB` container)
- **Total Run Duration:** `45.81s` (`39.51s` extraction including a 23.9s EU origin retry)
- **Compute Units:** `0.00159 CU` (`$0.000458` total platform cost)

### Use as a Hosted Streamable HTTP MCP Server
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

### Run via API / n8n (`n8n_workflow.json` included)
```bash
curl -X POST "https://api.apify.com/v2/acts/deliberate_gratitude_shj~universal-ecommerce-schema-api/run-sync-get-dataset-items?token=<YOUR_APIFY_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "urls": [
      "https://woocommerce.com/products/woocommerce-subscriptions/",
      "https://mountaincrestgardens.com/gasteraloe-flow/",
      "https://www.ifixit.com/products/pro-tech-toolkit"
    ],
    "maxProducts": 25
  }'
```

---

## 2. Reddit `r/n8n` / `r/ecommerce` Post

**Title:** Built a \$1.50/1k pure-HTTP Universal E-Commerce Product Schema API for n8n (parses JSON-LD, ProductGroup, OG & sitemaps in 73 MB RAM)

**Body:**
```markdown
If you're tracking competitor prices, stock availability, or catalog metadata across mixed platforms (WooCommerce, BigCommerce, Shopify, Magento, custom sites) in n8n, maintaining per-site CSS selectors or running Playwright browsers gets expensive fast.

I open-sourced a TypeScript + Cheerio Apify Actor ([GitHub](https://github.com/tikzyre8-cmyk/universal-ecommerce-schema-api) | [Apify Store](https://apify.com/deliberate_gratitude_shj/universal-ecommerce-schema-api)) that runs inside **128 MB RAM** (**73.1 MB peak** in live cloud tests):
- Accepts single `url`, batch `urls`, or optional `discoverFromSitemap: true` (`sitemap.xml`, `sitemap_products_1.xml`, `product-sitemap.xml`, `xmlsitemap.php`) capped at `maxProducts`
- Normalizes JSON-LD (`Product`, `ProductGroup`, `Offer`, `AggregateOffer`, `UnitPriceSpecification`, `AggregateRating`, `@graph`, `BreadcrumbList`), OpenGraph product tags, and Schema.org Microdata into one flat JSON schema (`name`, `brand`, `sku`, `gtin`, `mpn`, `price`, `currency`, `availability`, `condition`, `ratingValue`, `reviewCount`, `category`, `images`, `description`, `platformHint`, `extractionSource`)
- Charges `$0.0015` only for verified parsed products (`404`s and non-product pages return at `$0.00`)

Includes a ready-to-import `distribution/n8n_workflow.json`. Feedback welcome!
```

---

## 3. Reddit `r/mcp` / `r/LocalLLaMA` Post

**Title:** [Show r/mcp] Universal E-Commerce Schema MCP server in 73 MB RAM — normalizes JSON-LD, OpenGraph & Microdata from any store

**Body:**
```markdown
Published an open-source TypeScript MCP-ready Actor ([GitHub](https://github.com/tikzyre8-cmyk/universal-ecommerce-schema-api) | [Apify Store](https://apify.com/deliberate_gratitude_shj/universal-ecommerce-schema-api)) so Claude Desktop, Cursor, and Windsurf can pull clean, normalized product JSON (`price`, `currency`, `availability`, `sku`, `gtin`, `brand`, `ratingValue`, `reviewCount`, `category`, `images`, `platformHint`) from any store URL or sitemap without burning context tokens on raw HTML.

- **MCP Endpoint:** `https://mcp.apify.com/?actors=deliberate_gratitude_shj/universal-ecommerce-schema-api`
- **Live Cloud Benchmark (128 MB RAM):** `5/5` real stores (WooCommerce, BigCommerce `ProductGroup`, Shopify, Adafruit, Prusa) extracted cleanly at **73.1 MB** peak RAM (`0.00159` CU).
```
