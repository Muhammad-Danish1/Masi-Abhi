import type { Hono } from 'hono';
import { notFound, unauthorized } from '../http/errors';
import type { AppEnv } from '../http/types';
import { handlePaymentCallback } from '../modules/money/payments.service';
import { handlePayoutCallback } from '../modules/money/payouts.service';

/** Providers we accept callbacks from; one adapter each once vendors are chosen. */
const PAYMENT_PROVIDERS = new Set(['jazzcash', 'easypaisa', 'card', 'fake']);
const PAYOUT_PROVIDERS = new Set(['jazzcash', 'easypaisa', 'bank', 'fake']);

/**
 * Third-party callbacks. Each verifies the provider's signature, then acts
 * idempotently on the provider reference; unknown references are
 * acknowledged (the provider must not retry forever) and logged.
 */
export function registerWebhookRoutes(app: Hono<AppEnv>): void {
  app.post('/webhooks/payments/:provider', async (c) => {
    const { ctx } = c.var;
    if (!PAYMENT_PROVIDERS.has(c.req.param('provider'))) throw notFound('provider');
    const callback = ctx.providers.payments.parseCallback(c.req.header(), await c.req.text());
    if (!callback) throw unauthorized('Invalid signature', 'webhook.invalid_signature');
    const { known } = await handlePaymentCallback(ctx, callback.providerRef);
    if (!known) ctx.logger.warn('webhook.payment_unknown', { providerRef: callback.providerRef });
    return c.json({ received: true });
  });

  app.post('/webhooks/payouts/:provider', async (c) => {
    const { ctx } = c.var;
    if (!PAYOUT_PROVIDERS.has(c.req.param('provider'))) throw notFound('provider');
    const callback = ctx.providers.payouts.parseCallback(c.req.header(), await c.req.text());
    if (!callback) throw unauthorized('Invalid signature', 'webhook.invalid_signature');
    const { known } = await handlePayoutCallback(ctx, callback);
    if (!known) ctx.logger.warn('webhook.payout_unknown', { providerRef: callback.providerRef });
    return c.json({ received: true });
  });
}
