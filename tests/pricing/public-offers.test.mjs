import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '../..');
const retiredPrice = /\$19\b|\$49\b|\$499\b/;
const retiredCents = /\b(1900|4900|49900)\b/;

function filesUnder(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next') continue;
      out.push(...filesUnder(full));
    } else if (/\.(ts|tsx|mjs|js|md|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('config exports 20, 29, and 99 plus the seat and FIRSTTABLE rules', async () => {
  const offers = await import(pathToFileURL(path.join(root, 'lib/pricing/publicOffers.ts')).href);
  assert.equal(offers.PUBLIC_OFFERS.salonSeat.amountUsd, 20);
  assert.equal(offers.PUBLIC_OFFERS.founding.amountUsd, 29);
  assert.equal(offers.PUBLIC_OFFERS.patron.amountUsd, 99);
  assert.equal(offers.PUBLIC_OFFERS.salonSeat.amountCents, 2000);
  assert.equal(offers.PUBLIC_OFFERS.founding.amountCents, 2900);
  assert.equal(offers.PUBLIC_OFFERS.patron.amountCents, 9900);
  assert.equal(offers.PUBLIC_OFFERS.salonSeat.firstSeatsFree, 10);
  assert.equal(offers.PUBLIC_OFFERS.salonSeat.promoCode, 'FIRSTTABLE');
  assert.equal(offers.PUBLIC_OFFERS.founding.seatCount, 50);
  assert.equal(offers.PUBLIC_OFFERS.founding.includesPublicSalons, true);
  assert.equal(offers.PUBLIC_OFFERS.patron.seatCount, 12);
  assert.equal(offers.PUBLIC_OFFERS.patron.includesPrivateMonthlySalon, true);
  const summary = offers.publicPriceSummary();
  assert.match(summary, /\$20\b/);
  assert.match(summary, /\$29\b/);
  assert.match(summary, /\$99\b/);
  assert.match(summary, /FIRSTTABLE/);
  assert.match(summary, /50 seats/);
  assert.match(summary, /12 seats/);
  assert.equal(offers.salonSeatLine(), 'A seat is $20. The first 10 seats are free with code FIRSTTABLE.');
});

test('call sites read the public price module', () => {
  for (const relative of [
    'app/salons/page.tsx',
    'app/HomePageClient.tsx',
    'app/try/page.tsx',
    'app/salons/republic-book-1/page.tsx',
    'lib/library/sessions.ts',
    'lib/claude/thinkers.ts',
  ]) {
    const source = readFileSync(path.join(root, relative), 'utf8');
    assert.match(source, /@\/lib\/pricing\/publicOffers/, relative);
  }
});

test('no 19, 49, or 499 product tier remains in app copy or config', () => {
  const hits = [];
  for (const folder of ['app', 'lib']) {
    for (const file of filesUnder(path.join(root, folder))) {
      const text = readFileSync(file, 'utf8');
      if (retiredPrice.test(text)) hits.push(path.relative(root, file));
    }
  }
  for (const relative of ['lib/payments/membershipTier.ts', 'lib/pricing/publicOffers.ts']) {
    if (retiredCents.test(readFileSync(path.join(root, relative), 'utf8'))) hits.push(`${relative} cents`);
  }
  assert.deepEqual(hits, []);
});
