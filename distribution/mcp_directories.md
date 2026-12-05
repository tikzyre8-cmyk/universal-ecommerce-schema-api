# MCP & Developer Directory Submission Kit (`universal-ecommerce-schema-api`)

- **Actor Name:** Universal E-Commerce Schema & Product API (JSON-LD, OG & MCP)
- **Actor ID:** `CxgeyQ1JilYZVqgtM`
- **Live Apify Store URL:** https://apify.com/deliberate_gratitude_shj/universal-ecommerce-schema-api
- **GitHub Repository:** https://github.com/tikzyre8-cmyk/universal-ecommerce-schema-api
- **MCP Endpoint:** `https://mcp.apify.com/?actors=deliberate_gratitude_shj/universal-ecommerce-schema-api`

---

## 1. Glama.ai Submission (`https://glama.ai/mcp/connectors`)
- **Server Name:** `apify-universal-ecommerce-schema-api`
- **Category:** `E-Commerce / Data Extraction / AI Agents`
- **Short Description:**
  Zero-browser Universal E-Commerce Product Schema MCP server in 128 MB RAM. Parses JSON-LD (Product, ProductGroup, Offer), OpenGraph, Microdata & sitemaps.
- **Tags:** `mcp`, `apify`, `ecommerce`, `json-ld`, `schema-org`, `price-tracker`, `woocommerce`, `shopify`, `n8n`, `ai-agents`
- **Connection Config (Remote Streamable HTTP via Apify MCP):**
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

---

## 2. ToolSDK / MCP Registry Entry (`toolsdk-ai/toolsdk-mcp-registry`)
- **Slug:** `apify-universal-ecommerce-schema-api`
- **Repository URL:** `https://github.com/tikzyre8-cmyk/universal-ecommerce-schema-api`
- **Summary:**
  Zero-browser Node.js/TypeScript MCP Actor (73.1 MB peak RAM in 128 MB container) that turns any public e-commerce product URL, batch list, or store sitemap.xml into one clean normalized JSON schema (`name`, `brand`, `sku`, `gtin`, `mpn`, `price`, `currency`, `availability`, `condition`, `ratingValue`, `reviewCount`, `category`, `images`, `description`, `platformHint`, `extractionSource`). Parses JSON-LD (`Product`, `ProductGroup`, `Offer`, `AggregateOffer`, `UnitPriceSpecification`, `AggregateRating`, `@graph`), OpenGraph product tags, and Schema.org Microdata.

---

## 3. Awesome-MCP GitHub PR Entry (for `TensorBlock/awesome-mcp-servers`, `Sagargupta16/awesome-mcp-servers`)
```markdown
- [Universal E-Commerce Schema & Product API](https://apify.com/deliberate_gratitude_shj/universal-ecommerce-schema-api) - Zero-browser Node.js/TypeScript Actor & hosted MCP server normalizing JSON-LD (`Product`, `ProductGroup`, `Offer`, `@graph`), OpenGraph, Microdata, and store sitemaps across WooCommerce, BigCommerce, Shopify, and custom stores in 128 MB RAM (`73.1 MB` peak).
```
