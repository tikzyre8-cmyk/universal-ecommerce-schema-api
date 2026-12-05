import { Actor, log } from 'apify';
import { extractEcommerceSchemas } from './core/runner.js';
import type { EcommerceSchemaInput } from './core/types.js';
import { InputValidationError, validateInput } from './utils/validate.js';

const CHARGE_EVENT_NAME = 'product-parsed';
const CHARGE_BATCH_SIZE = 10;

await Actor.init();

try {
  const rawInput = await Actor.getInput<EcommerceSchemaInput>();

  let options;
  try {
    options = validateInput(rawInput);
  } catch (error) {
    const message = error instanceof InputValidationError ? error.message : String(error);
    await Actor.fail(message);
    process.exit(1);
  }

  if (options.seedUrls.length === 0) {
    log.warning(
      'No URLs were provided in "urls" or "url". Returning 0 results. Provide at least one HTTP/HTTPS product or store URL.',
    );
    await Actor.setValue('RUN_SUMMARY', {
      status: 'EMPTY_INPUT',
      urlsAttempted: 0,
      productsExtracted: 0,
      productsPushed: 0,
      finishedAt: new Date().toISOString(),
    });
    await Actor.exit();
  }

  log.info('Starting Universal E-Commerce Schema extraction', {
    seedUrlsCount: options.seedUrls.length,
    discoverFromSitemap: options.discoverFromSitemap,
    maxProducts: options.maxProducts,
    includeImages: options.includeImages,
    includeDescription: options.includeDescription,
    concurrency: options.concurrency,
    timeoutMs: options.timeoutMs,
  });

  const { records, summary } = await extractEcommerceSchemas(options);

  const okProducts = records.filter((r) => r.ok && r.isProduct);
  const failedOrNonProduct = records.filter((r) => !r.ok || !r.isProduct);

  const pricingInfo = Actor.getChargingManager().getPricingInfo();
  let chargedProductsCount = 0;
  let totalPushedCount = 0;
  let chargeLimitReached = false;

  // Charge PPE only for successfully parsed product records.
  for (let i = 0; i < okProducts.length; i += CHARGE_BATCH_SIZE) {
    const batch = okProducts.slice(i, i + CHARGE_BATCH_SIZE);
    const chargeResult = await Actor.pushData(batch, CHARGE_EVENT_NAME);

    if (pricingInfo.isPayPerEvent) {
      chargedProductsCount += chargeResult.chargedCount;
      totalPushedCount += chargeResult.chargedCount;
      if (chargeResult.eventChargeLimitReached) {
        chargeLimitReached = true;
        log.info(
          `User spending limit reached after pushing ${chargedProductsCount} parsed products. Stopping cleanly while preserving partial results.`,
        );
        break;
      }
    } else {
      chargedProductsCount += batch.length;
      totalPushedCount += batch.length;
    }
  }

  // Push 404 / unreachable / non-product diagnostic records at $0 charge unless user hit spending limit.
  if (!chargeLimitReached && failedOrNonProduct.length > 0) {
    for (let i = 0; i < failedOrNonProduct.length; i += CHARGE_BATCH_SIZE) {
      const batch = failedOrNonProduct.slice(i, i + CHARGE_BATCH_SIZE);
      await Actor.pushData(batch);
      totalPushedCount += batch.length;
    }
  }

  const runSummary = {
    status: chargeLimitReached ? 'CHARGE_LIMIT_REACHED' : 'SUCCEEDED',
    ...summary,
    productsCharged: chargedProductsCount,
    recordsPushed: totalPushedCount,
    finishedAt: new Date().toISOString(),
  };

  await Actor.setValue('RUN_SUMMARY', runSummary);
  log.info('Universal E-Commerce Schema extraction complete', {
    urlsAttempted: summary.urlsAttempted,
    productsExtracted: summary.productsExtracted,
    nonProductOrFailedCount: summary.nonProductOrFailedCount,
    productsCharged: chargedProductsCount,
    extractionSourcesBreakdown: summary.extractionSourcesBreakdown,
    platformsBreakdown: summary.platformsBreakdown,
    durationMs: summary.durationMs,
    rssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  log.error(`Unexpected Actor error: ${message}`);
  await Actor.fail(message);
}

await Actor.exit();
