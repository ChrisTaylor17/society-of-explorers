import {
  createSalonSeatCharge,
  salonSeatsFreeOnly,
  withStripeAccountLabel,
  type SalonSeatChargePayload,
} from '@/lib/payments/stripeAccount';
import { resolveStripeSecretKey } from '@/lib/payments/stripeMode';

export const runtime = 'nodejs';

const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Surrogate-Control': 'no-store',
};
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

type Env = Record<string, string | undefined>;

export type SalonSeatSession = { id: string; url: string | null };

function json(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: PRIVATE_HEADERS });
}

function isStripeCheckoutUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'checkout.stripe.com';
  } catch {
    return false;
  }
}

function hostnameOf(value: string): string | null {
  try {
    return new URL(value).hostname;
  } catch {
    return null;
  }
}

function checkoutBaseUrl(req: Request, env: Env): string | null {
  const configured = (env.NEXT_PUBLIC_SITE_URL || env.SITE_URL || '').replace(/\/$/, '');
  if (configured) return configured;
  const origin = hostnameOf(req.url);
  if (!origin) return null;
  return new URL(req.url).origin;
}

function localLiveBlocked(req: Request, key: string, baseUrl: string): boolean {
  if (!/^(sk|rk)_live_/.test(key)) return false;
  const requestHost = hostnameOf(req.url);
  const baseHost = hostnameOf(baseUrl);
  return (requestHost !== null && LOCAL_HOSTS.has(requestHost)) || (baseHost !== null && LOCAL_HOSTS.has(baseHost));
}

// The route's charge port. Production calls Stripe. Tests replace this function.
export const salonSeatCheckout = {
  async createCharge(req: Request, key: string, env: Env, payload: SalonSeatChargePayload): Promise<SalonSeatSession> {
    if (!payload.priceId) throw new Error('unconfigured');
    const baseUrl = checkoutBaseUrl(req, env);
    if (!baseUrl) throw new Error('unconfigured');
    if (localLiveBlocked(req, key, baseUrl)) {
      throw json({ error: 'Checkout is unavailable right now', code: 'checkout_failed' }, 403);
    }
    const { default: Stripe } = await import('stripe');
    const stripe = new Stripe(key, { apiVersion: '2026-03-25.dahlia', maxNetworkRetries: 1 });
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{ price: payload.priceId, quantity: 1 }],
      success_url: `${baseUrl}/salons?seat=reserved`,
      cancel_url: `${baseUrl}/salons`,
      metadata: withStripeAccountLabel({ type: 'salon_seat' }, env),
    });
    return { id: session.id, url: session.url };
  },
};

// Salon seat signup. The free-only flag is checked before any Stripe call.
// When it is unset or not exactly "true", a charge uses the configured price id
// unchanged. This route does not set a dollar amount.
export async function signupForSalonSeat(req: Request, env: Env = process.env) {
  const priceId = (env.STRIPE_PRICE_SALON_SEAT || '').trim();

  if (salonSeatsFreeOnly(env)) {
    const skipped = await createSalonSeatCharge(
      { currency: 'usd', ...(priceId ? { priceId } : {}) },
      async () => {
        throw new Error('salon seat charge skipped');
      },
      env,
    );
    if (skipped.charged) return json({ error: 'Checkout is unavailable right now', code: 'checkout_failed' }, 500);
    return json({ charged: false });
  }

  if (!priceId) {
    return json({ error: 'Paid checkout is not switched on for this site yet', code: 'checkout_unconfigured' }, 503);
  }

  const stripeKey = resolveStripeSecretKey(env);
  if (!stripeKey.ok) {
    return json({ error: 'Paid checkout is not switched on for this site yet', code: 'checkout_unconfigured' }, 503);
  }

  try {
    const result = await createSalonSeatCharge(
      { currency: 'usd', priceId },
      (payload) => salonSeatCheckout.createCharge(req, stripeKey.key, env, payload),
      env,
    );
    if (!result.charged) return json({ charged: false });
    if (!isStripeCheckoutUrl(result.charge.url)) {
      return json({ error: 'Checkout is unavailable right now', code: 'checkout_failed' }, 502);
    }
    return json({ charged: true, url: result.charge.url });
  } catch (error) {
    if (error instanceof Response) return error;
    return json({ error: 'Checkout is unavailable right now', code: 'checkout_failed' }, 502);
  }
}

export function POST(req: Request) {
  return signupForSalonSeat(req);
}
