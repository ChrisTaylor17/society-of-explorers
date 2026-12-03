// Salon seat signup: the free-only switch defaults off, and the Stripe
// account label is read from the environment. Amounts are passed through.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  createSalonSeatCharge,
  salonSeatsFreeOnly,
  stripeAccountLabel,
  withStripeAccountLabel,
} from '../../lib/payments/stripeAccount.ts';

const source = readFileSync(new URL('../../lib/payments/stripeAccount.ts', import.meta.url), 'utf8');

function chargeSpy() {
  const calls: { amountCents: number; currency: string; accountLabel: string }[] = [];
  const createCharge = async (payload: { amountCents: number; currency: string; accountLabel: string }) => {
    calls.push(payload);
    return { id: 'ch_test_fixture' };
  };
  return { calls, createCharge };
}

test('salon seat free-only flag defaults off and still creates a charge', async () => {
  assert.equal(salonSeatsFreeOnly({}), false);
  assert.equal(salonSeatsFreeOnly({ SALON_SEATS_FREE_ONLY: '' }), false);
  assert.equal(salonSeatsFreeOnly({ SALON_SEATS_FREE_ONLY: 'false' }), false);
  assert.equal(salonSeatsFreeOnly({ SALON_SEATS_FREE_ONLY: 'TRUE' }), false);
  assert.equal(salonSeatsFreeOnly({ SALON_SEATS_FREE_ONLY: '1' }), false);

  const { calls, createCharge } = chargeSpy();
  const result = await createSalonSeatCharge({ amountCents: 1234, currency: 'usd' }, createCharge, {});
  assert.equal(result.charged, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { amountCents: 1234, currency: 'usd', accountLabel: '' });
});

test('salon seat free-only flag on skips creating a charge', async () => {
  const { calls, createCharge } = chargeSpy();
  const result = await createSalonSeatCharge(
    { amountCents: 5678, currency: 'usd' },
    createCharge,
    { SALON_SEATS_FREE_ONLY: 'true', STRIPE_ACCOUNT_LABEL: 'Example account label' },
  );
  assert.equal(result.charged, false);
  if (result.charged) return;
  assert.equal(result.accountLabel, 'Example account label');
  assert.equal(calls.length, 0);
});

test('stripe account label is read from the environment', async () => {
  assert.equal(stripeAccountLabel({}), '');
  assert.equal(stripeAccountLabel({ STRIPE_ACCOUNT_LABEL: '   ' }), '');
  assert.equal(stripeAccountLabel({ STRIPE_ACCOUNT_LABEL: '  Example account label  ' }), 'Example account label');

  const { calls, createCharge } = chargeSpy();
  const result = await createSalonSeatCharge(
    { amountCents: 4321, currency: 'usd' },
    createCharge,
    { STRIPE_ACCOUNT_LABEL: 'Example account label' },
  );
  assert.equal(result.charged, true);
  assert.equal(result.accountLabel, 'Example account label');
  assert.equal(calls[0].accountLabel, 'Example account label');
  assert.equal(calls[0].amountCents, 4321);
  assert.doesNotMatch(source, /acct_/);
  assert.doesNotMatch(source, /sk_(live|test)_/);

  const metadata = { type: 'membership', amount_cents: '1111' };
  assert.equal(withStripeAccountLabel(metadata, {}), metadata);
  assert.deepEqual(withStripeAccountLabel(metadata, { STRIPE_ACCOUNT_LABEL: 'Example account label' }), {
    type: 'membership',
    amount_cents: '1111',
    account_label: 'Example account label',
  });
});
