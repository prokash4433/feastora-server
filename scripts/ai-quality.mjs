/**
 * Quality/latency probe: run a miniature version of the assistant's real
 * prompt (rules + FACTS + JSON contract) against the candidate models.
 * Never prints the key.
 */
import { readFileSync } from "node:fs";

const envText = readFileSync(new URL("../.env", import.meta.url), "utf8");
const apiKey = envText.match(/^GEMINI_API_KEY=(.+)$/m)?.[1]?.trim();

const systemInstruction = `You are "CaterPro Assistant", the AI catering concierge of Feastora.
Rules: answer ONLY from FACTS; never invent packages or prices; recommend only eligible packages; estimated totals come from FACTS; plain text under 150 words.
Return JSON: { "reply": string, "recommendedPackageIds": string[], "menuSuggestions": [{ "itemName": string, "packageId": string }] }

## FACTS
Customer requirements: {"eventType":"Birthday","guestCount":80,"budgetTotalBdt":40000,"maxAffordablePricePerPerson":500,"foodPreferences":["chicken","rice","desserts","beverages"]}
Bookable packages (2 found):
[
 {"id":"p-teen","name":"Teen Party Pizza & Fries Box","category":"Birthday","pricePerPerson":500,"minGuestCount":15,"eligible":true,"withinBudget":true,"estimatedTotal":40000,"budgetDifference":0,"menu":[{"name":"Loaded Fries","course":"Starters"},{"name":"Chocolate Shake","course":"Beverages"}]},
 {"id":"p-kids","name":"Kids Chocolate Fun Package","category":"Birthday","pricePerPerson":550,"minGuestCount":20,"eligible":true,"withinBudget":false,"estimatedTotal":44000,"budgetDifference":4000,"whyNot":["estimated total exceeds the budget by ৳4,000"],"menu":[{"name":"Chocolate Fountain","course":"Desserts"}]}
]`;

const userText =
  "I am organizing a birthday party for 80 guests. My budget is 40,000 BDT. I prefer chicken, rice, dessert, and beverages.";

const body = JSON.stringify({
  systemInstruction: { parts: [{ text: systemInstruction }] },
  contents: [{ role: "user", parts: [{ text: userText }] }],
  generationConfig: {
    maxOutputTokens: 700,
    temperature: 0.5,
    responseMimeType: "application/json",
    responseSchema: {
      type: "OBJECT",
      properties: {
        reply: { type: "STRING" },
        recommendedPackageIds: { type: "ARRAY", items: { type: "STRING" } },
        menuSuggestions: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: { itemName: { type: "STRING" }, packageId: { type: "STRING" } },
            required: ["itemName", "packageId"],
          },
        },
      },
      required: ["reply", "recommendedPackageIds", "menuSuggestions"],
    },
  },
});

for (const model of ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"]) {
  const started = Date.now();
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body,
      },
    );
    const payload = await response.json();
    if (!response.ok) {
      console.log(`${model}: HTTP ${response.status} ${String(payload.error?.message).slice(0, 100)}`);
      continue;
    }
    const text = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    console.log(`\n=== ${model} (${Date.now() - started}ms) finish=${payload.candidates?.[0]?.finishReason}`);
    try {
      const parsed = JSON.parse(text);
      console.log(`reply: ${parsed.reply}`);
      console.log(`ids: ${JSON.stringify(parsed.recommendedPackageIds)}`);
      console.log(`menu: ${JSON.stringify(parsed.menuSuggestions)}`);
      console.log(`usage: ${JSON.stringify(payload.usageMetadata)}`);
    } catch {
      console.log(`unparseable (${text.length} chars): ${JSON.stringify(text).slice(0, 500)}`);
    }
  } catch (error) {
    console.log(`${model}: FAILED ${error.message}`);
  }
}
