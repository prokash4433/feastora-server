/**
 * Read-only diagnostic for STRIPE_SECRET_KEY — prints a masked report only.
 *
 * Answers two questions without ever printing the key:
 *   1. does the configured key authenticate at all (not revoked/typo'd)?
 *   2. can it create a Checkout Session (the exact call Pay Now makes)?
 *
 * Run:  npx tsx scripts/stripe-key-probe.ts
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readEnvFile(name: string): Record<string, string> {
  try {
    const raw = readFileSync(resolve(process.cwd(), name), "utf8");
    const out: Record<string, string> = {};
    for (const line of raw.split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i.exec(line);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
    return out;
  } catch {
    return {};
  }
}

const mask = (k: string): string =>
  k.length > 12 ? `${k.slice(0, 8)}…${k.slice(-4)} (len ${k.length})` : "(too short)";

async function stripeCall(
  key: string,
  path: string,
  body?: URLSearchParams,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(`https://api.stripe.com${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: body?.toString(),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}

async function main() {
  const serverEnv = readEnvFile(".env");
  const key = process.env.STRIPE_SECRET_KEY || serverEnv.STRIPE_SECRET_KEY || "";

  if (!key) {
    console.log("RESULT: no STRIPE_SECRET_KEY found in .env — payments answer 503 PAYMENTS_NOT_CONFIGURED.");
    return;
  }

  const kind = key.startsWith("rk_")
    ? "RESTRICTED (rk_) — cannot create Checkout Sessions unless granted checkout_session_write"
    : key.startsWith("sk_")
      ? "STANDARD (sk_) — correct type"
      : key.startsWith("pk_")
        ? "PUBLISHABLE (pk_) — wrong key type for the server"
        : "UNKNOWN prefix";
  console.log(`key: ${mask(key)}  →  ${kind}`);

  // 1) Authentication probe (read-only).
  const account = await stripeCall(key, "/v1/account");
  if (account.status === 200) {
    console.log(
      `auth:    OK — key is alive for account ${String(account.json.id)} ` +
        `(charges_enabled=${String(account.json.charges_enabled)})`,
    );
  } else if (account.status === 401) {
    console.log(`auth:    401 — key is revoked/malformed: ${JSON.stringify(account.json)}`);
  } else {
    console.log(`auth:    ${account.status} — ${JSON.stringify(account.json)}`);
  }

  // 2) The exact call Pay Now makes (test-mode, tiny amount, no real charge).
  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("payment_method_types[0]", "card");
  form.set("success_url", "https://example.com/ok");
  form.set("cancel_url", "https://example.com/cancel");
  form.set("line_items[0][quantity]", "1");
  form.set("line_items[0][price_data][currency]", "usd");
  form.set("line_items[0][price_data][unit_amount]", "500");
  form.set("line_items[0][price_data][product_data][name]", "Key probe");
  const checkout = await stripeCall(key, "/v1/checkout/sessions", form);
  if (checkout.status === 200) {
    console.log(`checkout: OK — session ${String(checkout.json.id)} created.`);
  } else {
    const err = checkout.json.error as Record<string, unknown> | undefined;
    console.log(`checkout: ${checkout.status} — ${err?.code ?? ""} ${err?.message ?? JSON.stringify(checkout.json)}`);
  }

  console.log(`\nwebhook secret set in .env: ${serverEnv.STRIPE_WEBHOOK_SECRET ? "yes" : "NO"}`);
}

await main();
