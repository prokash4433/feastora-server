import { AppError } from "../utils/app-error.js";

/**
 * Payment provider configuration — **Stripe** (decision `OPEN-01`, see
 * feastora-docs/technical-decisions.md).
 *
 * Everything in this file is pure and side-effect free so it can be unit
 * tested without Stripe or MongoDB:
 *
 *   PAYMENT_PROVIDER            "stripe"
 *   normalizeCurrency(raw)      "bdt" → "BDT" (throws on garbage)
 *   toMinorUnits(currency, n)   2500.5 → 250050   (integer minor units)
 *   fromMinorUnits(currency, n) 250050 → 2500.5
 *   assertChargeable(currency, amountMinor)
 *
 * Amounts are always computed on the server from MongoDB values and passed
 * to Stripe as **integer minor units** — floating-point majors are never
 * sent to the API and never accepted from a client (FR-086).
 */
export const PAYMENT_PROVIDER = "stripe";

export type PaymentProvider = typeof PAYMENT_PROVIDER;

/**
 * Booking states in which the invoice may be paid.
 *
 * Payment unlocks the moment the catering manager **accepts** the booking
 * (`Confirmed`) and stays open through the event workflow until the booking
 * is settled. `Pending` (not yet accepted) and `Rejected`/`Cancelled` are
 * deliberately absent — nothing can be charged for them.
 *
 * This is the single source of truth: the checkout gate, the payment-state
 * endpoint and the manager/admin "awaiting payment" views all derive from it.
 */
export const PAYABLE_BOOKING_STATUSES = [
  "Confirmed",
  "Preparation",
  "In Progress",
  "Completed",
] as const;

/** True when a booking in this state may enter Stripe Checkout. */
export function isPayableBookingStatus(status: unknown): boolean {
  return (PAYABLE_BOOKING_STATUSES as readonly unknown[]).includes(status);
}

/** Currencies Stripe accepts for one-time Checkout payments (ISO-4217). */
const SUPPORTED_CURRENCIES = new Set([
  "AED",
  "AFN",
  "ALL",
  "AMD",
  "ANG",
  "AOA",
  "ARS",
  "AUD",
  "AWG",
  "AZN",
  "BAM",
  "BBD",
  "BDT",
  "BGN",
  "BHD",
  "BIF",
  "BMD",
  "BND",
  "BOB",
  "BRL",
  "BSD",
  "BWP",
  "BYN",
  "BZD",
  "CAD",
  "CDF",
  "CHF",
  "CLP",
  "CNY",
  "COP",
  "CRC",
  "CVE",
  "CZK",
  "DJF",
  "DKK",
  "DOP",
  "DZD",
  "EGP",
  "ERN",
  "ETB",
  "EUR",
  "FJD",
  "FKP",
  "GBP",
  "GEL",
  "GHS",
  "GIP",
  "GMD",
  "GNF",
  "GTQ",
  "GYD",
  "HKD",
  "HNL",
  "HTG",
  "HUF",
  "IDR",
  "ILS",
  "INR",
  "IQD",
  "IRR",
  "ISK",
  "JMD",
  "JOD",
  "JPY",
  "KES",
  "KGS",
  "KHR",
  "KMF",
  "KRW",
  "KWD",
  "KYD",
  "KZT",
  "LAK",
  "LBP",
  "LKR",
  "LRD",
  "LSL",
  "MAD",
  "MDL",
  "MGA",
  "MKD",
  "MMK",
  "MNT",
  "MOP",
  "MRU",
  "MUR",
  "MVR",
  "MWK",
  "MXN",
  "MYR",
  "MZN",
  "NAD",
  "NGN",
  "NIO",
  "NOK",
  "NPR",
  "NZD",
  "OMR",
  "PAB",
  "PEN",
  "PGK",
  "PHP",
  "PKR",
  "PLN",
  "PYG",
  "QAR",
  "RON",
  "RSD",
  "RUB",
  "RWF",
  "SAR",
  "SBD",
  "SCR",
  "SDG",
  "SEK",
  "SGD",
  "SHP",
  "SLE",
  "SOS",
  "SRD",
  "SSP",
  "STN",
  "SYP",
  "SZL",
  "THB",
  "TJS",
  "TMT",
  "TND",
  "TOP",
  "TRY",
  "TTD",
  "TWD",
  "TZS",
  "UAH",
  "UGX",
  "USD",
  "UYU",
  "UZS",
  "VND",
  "VUV",
  "WST",
  "XAF",
  "XCD",
  "XOF",
  "XPF",
  "YER",
  "ZAR",
  "ZMW",
  "ZWL",
]);

/**
 * Zero-decimal currencies: Stripe takes the whole amount as minor units
 * (JPY 5000 = `unit_amount: 5000`, not 500000). Getting this wrong charges
 * 100× too much, so the list is explicit rather than inferred.
 */
const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "JPY",
  "KMF",
  "KRW",
  "MGA",
  "PYG",
  "RWF",
  "UGX",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
]);

/** Three-letter ISO-4217 code, upper-cased. */
export function normalizeCurrency(raw: string | null | undefined): string {
  const code = (raw ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) {
    throw AppError.badRequest(
      `Invalid payment currency "${String(raw)}".`,
      "INVALID_CURRENCY",
    );
  }
  if (!SUPPORTED_CURRENCIES.has(code)) {
    throw AppError.badRequest(
      `Currency "${code}" is not supported for online payment.`,
      "UNSUPPORTED_CURRENCY",
    );
  }
  return code;
}

/** Major units → integer minor units (what Stripe's `unit_amount` expects). */
export function toMinorUnits(currency: string, amount: number): number {
  if (!Number.isFinite(amount)) {
    throw AppError.badRequest("Invalid payment amount.", "INVALID_AMOUNT");
  }
  const factor = ZERO_DECIMAL_CURRENCIES.has(currency) ? 1 : 100;
  return Math.round(amount * factor);
}

/** Integer minor units → major units (for display and API responses). */
export function fromMinorUnits(currency: string, amountMinor: number): number {
  const factor = ZERO_DECIMAL_CURRENCIES.has(currency) ? 1 : 100;
  return amountMinor / factor;
}

/**
 * Final gate before a charge is created: a positive integer amount in a
 * supported currency. Amounts always originate from MongoDB (booking ×
 * package price), never from a request body.
 */
export function assertChargeable(currency: string, amountMinor: number): void {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw AppError.badRequest("This booking has no payable amount.", "INVALID_AMOUNT");
  }
  normalizeCurrency(currency);
}
