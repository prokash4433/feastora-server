/** List the Gemini models this deployment's key may call (never prints the key). */
import { readFileSync } from "node:fs";

const envText = readFileSync(new URL("../.env", import.meta.url), "utf8");
const apiKey = envText.match(/^GEMINI_API_KEY=(.+)$/m)?.[1]?.trim();
if (!apiKey || apiKey.includes("---")) {
  console.log("no usable GEMINI_API_KEY found");
  process.exit(0);
}

const response = await fetch(
  "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200",
  { headers: { "x-goog-api-key": apiKey } },
);
const payload = await response.json();
if (!response.ok) {
  console.log("list failed:", response.status, JSON.stringify(payload).slice(0, 300));
  process.exit(0);
}
const names = (payload.models ?? [])
  .map((model) => model.name?.replace(/^models\//, ""))
  .filter((name) => name && /flash|pro/i.test(name) && !/image|audio|tts|transcribe|live/i.test(name));
console.log("usable text models:");
console.log(names.join("\n"));
