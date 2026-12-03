// Stripe account label and the salon-seat free-only switch.
// Both come from the environment. Neither is turned on by this module.
// A missing label stays blank. The free-only switch is off unless it is exactly "true".

type Env = Record<string, string | undefined>;

export const STRIPE_ACCOUNT_LABEL_ENV = 'STRIPE_ACCOUNT_LABEL';
export const SALON_SEATS_FREE_ONLY_ENV = 'SALON_SEATS_FREE_ONLY';

export type SalonSeatChargeRequest = {
  amountCents?: number;
  currency: string;
  priceId?: string;
};

export type SalonSeatChargePayload = SalonSeatChargeRequest & {
  accountLabel: string;
};

const MAX_ACCOUNT_LABEL = 200;

export function stripeAccountLabel(env: Env = process.env): string {
  return (env[STRIPE_ACCOUNT_LABEL_ENV] ?? '').trim().slice(0, MAX_ACCOUNT_LABEL);
}

// Returns the same metadata when no label is set, so an unset variable does not
// change a checkout session. A set label is added as a string field only.
export function withStripeAccountLabel(
  metadata: Record<string, string>,
  env: Env = process.env,
): Record<string, string> {
  const accountLabel = stripeAccountLabel(env);
  if (!accountLabel) return metadata;
  return { ...metadata, account_label: accountLabel };
}

// Exact "true" only, same rule as the other off-by-default switches in this app.
export function salonSeatsFreeOnly(env: Env = process.env): boolean {
  return env[SALON_SEATS_FREE_ONLY_ENV] === 'true';
}

// Salon seat signup calls this instead of Stripe. When the switch is on, the
// charge function is not called. When it is off, the amount and currency are
// passed through unchanged and the account label is whatever the environment set.
export async function createSalonSeatCharge<T>(
  request: SalonSeatChargeRequest,
  createCharge: (payload: SalonSeatChargePayload) => Promise<T>,
  env: Env = process.env,
): Promise<
  | { charged: false; accountLabel: string }
  | { charged: true; accountLabel: string; charge: T }
> {
  const accountLabel = stripeAccountLabel(env);
  if (salonSeatsFreeOnly(env)) {
    return { charged: false, accountLabel };
  }
  const charge = await createCharge({
    currency: request.currency,
    ...(request.amountCents !== undefined ? { amountCents: request.amountCents } : {}),
    ...(request.priceId ? { priceId: request.priceId } : {}),
    accountLabel,
  });
  return { charged: true, accountLabel, charge };
}
