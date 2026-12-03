// The salon seat route itself consults SALON_SEATS_FREE_ONLY before a charge.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { POST, signupForSalonSeat, salonSeatCheckout } from '../../app/api/salons/seat/route.ts';

const routeSource = readFileSync(new URL('../../app/api/salons/seat/route.ts', import.meta.url), 'utf8');

function request() {
  return new Request('https://preview.example.test/api/salons/seat', { method: 'POST' });
}

const baseEnv = {
  VERCEL_ENV: 'preview',
  STRIPE_TEST_SECRET_KEY: 'sk_test_FAKE',
  STRIPE_PRICE_SALON_SEAT: 'price_test_seat',
  NEXT_PUBLIC_SITE_URL: 'https://preview.example.test',
};

test('the salon seat route checks the free-only flag before creating a charge', async () => {
  assert.match(routeSource, /export function POST/);
  assert.match(routeSource, /signupForSalonSeat/);
  const signup = routeSource.slice(routeSource.indexOf('export async function signupForSalonSeat'));
  assert.match(signup, /salonSeatsFreeOnly/);
  assert.match(signup, /createSalonSeatCharge/);
  assert.ok(signup.indexOf('salonSeatsFreeOnly') < signup.indexOf('salonSeatCheckout.createCharge'));

  const original = salonSeatCheckout.createCharge;
  const calls: { priceId?: string; accountLabel: string }[] = [];
  salonSeatCheckout.createCharge = async (_req, _key, _env, payload) => {
    calls.push({ priceId: payload.priceId, accountLabel: payload.accountLabel });
    return { id: 'cs_test_seat', url: 'https://checkout.stripe.com/c/pay/cs_test_seat' };
  };

  const savedFlag = process.env.SALON_SEATS_FREE_ONLY;
  try {
    process.env.SALON_SEATS_FREE_ONLY = 'true';
    calls.length = 0;
    const viaPost = await POST(request());
    assert.equal(viaPost.status, 200);
    assert.deepEqual(await viaPost.json(), { charged: false });
    assert.equal(calls.length, 0);
    if (savedFlag === undefined) delete process.env.SALON_SEATS_FREE_ONLY;
    else process.env.SALON_SEATS_FREE_ONLY = savedFlag;

    calls.length = 0;
    const free = await signupForSalonSeat(request(), { ...baseEnv, SALON_SEATS_FREE_ONLY: 'true', STRIPE_ACCOUNT_LABEL: 'Example account label' });
    assert.equal(free.status, 200);
    assert.deepEqual(await free.json(), { charged: false });
    assert.equal(calls.length, 0);

    calls.length = 0;
    const off = await signupForSalonSeat(request(), { ...baseEnv, SALON_SEATS_FREE_ONLY: 'false' });
    assert.equal(off.status, 200);
    assert.deepEqual(await off.json(), { charged: true, url: 'https://checkout.stripe.com/c/pay/cs_test_seat' });
    assert.deepEqual(calls, [{ priceId: 'price_test_seat', accountLabel: '' }]);

    calls.length = 0;
    const unset = await signupForSalonSeat(request(), { ...baseEnv });
    assert.equal(unset.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].priceId, 'price_test_seat');

    calls.length = 0;
    const unconfigured = await signupForSalonSeat(request(), { VERCEL_ENV: 'preview' });
    assert.equal(unconfigured.status, 503);
    assert.equal((await unconfigured.json()).code, 'checkout_unconfigured');
    assert.equal(calls.length, 0);
  } finally {
    salonSeatCheckout.createCharge = original;
    if (savedFlag === undefined) delete process.env.SALON_SEATS_FREE_ONLY;
    else process.env.SALON_SEATS_FREE_ONLY = savedFlag;
  }
});
