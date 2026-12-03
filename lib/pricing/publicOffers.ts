// Public prices on www.societyofexplorers.com.
// This is the only place these three amounts live. Checkout still charges
// through the existing Stripe price ids. Do not add another amount for the
// same product, and do not turn the first-seats rule into a free-only switch.

export const PUBLIC_OFFERS = {
  salonSeat: {
    id: 'plato-salon-seat',
    name: 'Plato salon seat',
    amountUsd: 20,
    amountCents: 2000,
    currency: 'usd',
    billing: 'once',
    firstSeatsFree: 10,
    promoCode: 'FIRSTTABLE',
  },
  founding: {
    id: 'founding',
    name: 'Founding membership',
    amountUsd: 29,
    amountCents: 2900,
    currency: 'usd',
    billing: 'month',
    seatCount: 50,
    includesPublicSalons: true,
  },
  patron: {
    id: 'patron',
    name: 'Patron',
    amountUsd: 99,
    amountCents: 9900,
    currency: 'usd',
    billing: 'month',
    seatCount: 12,
    includesPrivateMonthlySalon: true,
  },
} as const;

export function salonSeatLine(): string {
  const seat = PUBLIC_OFFERS.salonSeat;
  return `A seat is $${seat.amountUsd}. The first ${seat.firstSeatsFree} seats are free with code ${seat.promoCode}.`;
}

export function publicPriceSummary(): string {
  const { founding, patron } = PUBLIC_OFFERS;
  return `${salonSeatLine()} Founding membership is $${founding.amountUsd} a month, ${founding.seatCount} seats, and includes the public salons. Patron is $${patron.amountUsd} a month, ${patron.seatCount} seats, with a private monthly salon.`;
}
