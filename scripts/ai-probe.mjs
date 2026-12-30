/**
 * Probe which Gemini models this deployment's key can actually GENERATE
 * with (the models.list endpoint lists models the key may not call), and
 * whether JSON-mode structured output works. Never prints the key.
 */
import { readFileSync } from "node:fs";

const envText = readFileSync(new URL("../.env", import.meta.url), "utf8");
const apiKey = envText.match(/^GEMINI_API_KEY=(.+)$/m)?.[1]?.trim();
if (!apiKey || apiKey.includes("---")) {
  console.log("no usable GEMINI_API_KEY found");
  process.exit(0);
}

const candidates = [
  "gemini-flash-latest",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-2.5-flash-lite",
  "gemini-3.8-flash",
];

const body = JSON.stringify({
  contents: [{ role: "user", parts: [{ text: "Reply with the single word: pong" }] }],
  generationConfig: {
    maxOutputTokens: 50,
    responseMimeType: "application/json",
    responseSchema: {
      type: "OBJECT",
      properties: { reply: { type: "STRING" } },
      required: ["reply"],
    },
  },
});

for (const model of candidates) {
  try {
    const started = Date.now();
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
      console.log(
        `${model}: HTTP ${response.status} — ${String(payload.error?.message ?? "").slice(0, 120)}`,
      );
      continue;
    }
    const text = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    console.log(`${model}: OK in ${Date.now() - started}ms → ${text.slice(0, 80)}`);
  } catch (error) {
    console.log(`${model}: FAILED — ${error.message}`);
  }
}
