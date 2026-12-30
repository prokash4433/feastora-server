/**
 * Manual smoke test for POST /ai/chat — run against a local dev server:
 *   node scripts/ai-smoke.mjs [baseUrl]
 * Prints a compact summary per scenario (reply excerpt + package cards).
 */
const base = process.argv[2] ?? "http://localhost:5001/api/v1";

const scenarios = [
  {
    name: "1. greeting",
    body: { messages: [{ role: "user", content: "Hello! Who are you?" }] },
  },
  {
    name: "2. birthday 80 guests, 40k budget, food prefs",
    body: {
      messages: [
        {
          role: "user",
          content:
            "I am organizing a birthday party for 80 guests. My budget is 40,000 BDT. I prefer chicken, rice, dessert, and beverages.",
        },
      ],
    },
  },
  {
    name: "3. booking & payment FAQ",
    body: {
      messages: [{ role: "user", content: "How does booking and payment work on Feastora?" }],
    },
  },
  {
    name: "4. menu suggestion (traditional Bengali)",
    body: {
      messages: [{ role: "user", content: "Suggest a traditional Bengali menu for 60 guests" }],
    },
  },
  {
    name: "5. package details question",
    body: {
      messages: [
        { role: "user", content: "Show me wedding packages for 150 guests" },
        {
          role: "assistant",
          content: "Here are a couple of wedding options for 150 guests.",
        },
        { role: "user", content: "What is included in the first one and what is the minimum guest count?" },
      ],
    },
  },
  {
    name: "6. impossible budget",
    body: {
      messages: [
        { role: "user", content: "I need catering for 100 guests but my budget is only 5,000 BDT total" },
      ],
    },
  },
  {
    name: "7. unavailable package probing",
    body: {
      messages: [
        { role: "user", content: "Do you have the Wedding Sweet & Snack Counter available? I need 60 guests." },
      ],
    },
  },
];

for (const scenario of scenarios) {
  const started = Date.now();
  try {
    const response = await fetch(`${base}/ai/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(scenario.body),
    });
    const payload = await response.json();
    const ms = Date.now() - started;
    if (!payload.success) {
      console.log(`\n=== ${scenario.name} -> HTTP ${response.status} ${payload.error?.code}`);
      console.log(`    message: ${payload.message}`);
      continue;
    }
    const data = payload.data;
    console.log(`\n=== ${scenario.name} -> 200 in ${ms}ms`);
    console.log(`    reply: ${String(data.reply).slice(0, 400).replace(/\s+/g, " ")}`);
    console.log(
      `    requirements: ${JSON.stringify({
        eventType: data.requirements.eventType,
        guestCount: data.requirements.guestCount,
        budget: data.requirements.budget,
        prefs: data.requirements.foodPreferences,
      })}`,
    );
    console.log(`    packages (${data.packages.length}):`);
    for (const pkg of data.packages) {
      console.log(
        `      - ${pkg.name} [${pkg.category}] ৳${pkg.pricePerPerson}/pp min ${pkg.minGuestCount}` +
          ` | est ${pkg.estimatedTotal ?? "-"} withinBudget=${pkg.withinBudget}` +
          ` | menu ${pkg.menuItemCount} items: ${pkg.menuSummary.slice(0, 4).join(", ")}`,
      );
    }
    if (data.menuSuggestions?.length) {
      console.log(
        `    menuSuggestions: ${data.menuSuggestions
          .map((s) => `${s.itemName} (${s.packageName})`)
          .join("; ")}`,
      );
    }
  } catch (error) {
    console.log(`\n=== ${scenario.name} -> FAILED: ${error.message}`);
  }
}
