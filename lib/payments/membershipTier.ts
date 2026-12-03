// Decide which membership tier a Stripe price id grants.
//
// Rules:
//   1. A price id configured in STRIPE_PRICE_<TIER> or STRIPE_TEST_PRICE_<TIER> wins.
//   2. A dollar amount never grants a tier. Public prices live only in
//      lib/pricing/publicOffers.ts. They are not a second name for these tier ids.
//   3. Anything else (missing, $0, unknown price) grants nothing; the caller logs it and skips.
import { LIVE_PRICE_ENV, MEMBERSHIP_TIER_IDS, TEST_PRICE_ENV, type MembershipTierId } from '@/lib/payments/stripeMode';

type Env = Record<string, string | undefined>;

export const PAID_TIERS: readonly MembershipTierId[] = MEMBERSHIP_TIER_IDS;
export const LIFETIME_TIER: MembershipTierId = 'oracle';

export interface PriceFacts {
  priceId?: string | null;
  amountCents?: number | null;
  interval?: string | null;
}

export type TierResolution =
  | { ok: true; tier: MembershipTierId; via: 'price_id' | 'exact_amount' }
  | { ok: false; reason: 'missing_price' | 'zero_amount' | 'unknown_price' };

export function tierForPriceId(priceId: string | null | undefined, env: Env = process.env): MembershipTierId | null {
  const id = priceId?.trim();
  if (!id) return null;
  for (const tier of MEMBERSHIP_TIER_IDS) {
    const live = env[LIVE_PRICE_ENV[tier]]?.trim();
    const test = env[TEST_PRICE_ENV[tier]]?.trim();
    if ((live && live === id) || (test && test === id)) return tier;
  }
  return null;
}

export function tierForExactAmount(amountCents: number | null | undefined, interval: string | null | undefined): MembershipTierId | null {
  void interval;
  if (typeof amountCents !== 'number' || !Number.isFinite(amountCents) || amountCents <= 0) return null;
  return null;
}

export function resolveMembershipTier(facts: PriceFacts, env: Env = process.env): TierResolution {
  const byPrice = tierForPriceId(facts.priceId, env);
  if (byPrice) return { ok: true, tier: byPrice, via: 'price_id' };
  const byAmount = tierForExactAmount(facts.amountCents, facts.interval);
  if (byAmount) return { ok: true, tier: byAmount, via: 'exact_amount' };
  if (facts.priceId || (typeof facts.amountCents === 'number' && facts.amountCents > 0)) return { ok: false, reason: 'unknown_price' };
  if (facts.amountCents === 0) return { ok: false, reason: 'zero_amount' };
  return { ok: false, reason: 'missing_price' };
}

// A lifetime (one-time) membership is never replaced by a subscription tier or
// removed by a subscription cancellation.
export function shouldPreserveExistingTier(currentTier: string | null | undefined, nextTier: string): boolean {
  return currentTier === LIFETIME_TIER && nextTier !== LIFETIME_TIER;
}
