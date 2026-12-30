/**
 * Reusable Google Gemini client for the CaterPro Assistant (FR-092).
 *
 * Custody rules (security-plan.md §S5):
 *  - The key is read once from server env (`GEMINI_API_KEY`) through
 *    `config/env.ts` and NEVER leaves this process: no `NEXT_PUBLIC_` prefix,
 *    no response ever echoes it, no Gemini call is made from the browser.
 *  - Every provider failure is translated into a friendly `AppError` with a
 *    stable `AI_*` code; the raw provider message (which may contain request
 *    details) is logged server-side only, never returned to a client.
 *
 * Behaviour:
 *  - Hard per-request timeout (abort signal + HTTP timeout) so a hung Gemini
 *    call can never leave the chatbot stuck in a loading state.
 *  - Structured (JSON) output by default so the service layer can validate
 *    which packages the model actually referenced; a plain-text fallback is
 *    available when the model returns something unparseable.
 *  - The model id comes from `GEMINI_AI_MODEL` with a supported default
 *    (`gemini-3.5-flash-lite`), so the endpoint keeps working if the env
 *    value is a placeholder.
 */
import { GoogleGenAI, Type, type Content, type Schema } from "@google/genai";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/app-error.js";
import { logger } from "../../utils/logger.js";

/**
 * Default model when `GEMINI_AI_MODEL` is unset or left as the `.env`
 * placeholder.
 *
 * `gemini-3.5-flash-lite` was selected by probing this deployment's key
 * directly: older stable ids (`gemini-2.5-flash`) now return 404 for newer
 * keys, and `gemini-3.5-flash` was ~40s per call here (its hidden thinking
 * also ate the token budget) with no better structured output for this
 * task. Lite answered the real assistant prompt in ~1s, honoured
 * `responseSchema` exactly and is the model Google's own error message
 * recommends. Override via `GEMINI_AI_MODEL` to change it.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

/** Hard ceiling for one Gemini round-trip. */
export const GEMINI_TIMEOUT_MS = 20_000;

/**
 * Keeps replies short enough for a chat bubble. Left generous because some
 * models spend part of the budget on hidden reasoning before the visible
 * answer — an exhausted budget truncates the JSON mid-string.
 */
const MAX_OUTPUT_TOKENS = 2_048;

/**
 * Strict output contract: a conversational reply plus the catalogue ids the
 * reply is about. IDs are untrusted input — `recommendation.service.ts`
 * re-validates every one of them against MongoDB before anything is shown.
 */
const REPLY_SCHEMA: Schema = {
  type: Type.OBJECT,
  description:
    "CaterPro Assistant response. Only reference package ids that appear in the FACTS block.",
  properties: {
    reply: {
      type: Type.STRING,
      description:
        "Conversational answer for the customer, plain text, usually under 150 words.",
    },
    recommendedPackageIds: {
      type: Type.ARRAY,
      description:
        "Ids of the packages from FACTS to display as recommendation cards (0 to 6). Empty when nothing fits.",
      items: { type: Type.STRING },
    },
    menuSuggestions: {
      type: Type.ARRAY,
      description:
        "Optional menu suggestions. Only items that exist verbatim in the FACTS menu catalog.",
      items: {
        type: Type.OBJECT,
        properties: {
          itemName: {
            type: Type.STRING,
            description: "Exact item name copied from the FACTS menu catalog.",
          },
          packageId: {
            type: Type.STRING,
            description: "Id of the package the item belongs to.",
          },
        },
        required: ["itemName", "packageId"],
      },
    },
  },
  required: ["reply", "recommendedPackageIds", "menuSuggestions"],
};

let client: GoogleGenAI | null = null;

/** `false` while `GEMINI_API_KEY` is missing — the endpoint answers 503. */
export function isGeminiConfigured(): boolean {
  return Boolean(env.geminiApiKey);
}

/** Model actually used for this deployment (env override → stable default). */
export function geminiModel(): string {
  return env.geminiModel ?? DEFAULT_GEMINI_MODEL;
}

/**
 * Lazily built singleton — the module stays importable (and testable) when
 * the key is absent, and the client is created at most once per process.
 */
function getClient(): GoogleGenAI {
  if (!env.geminiApiKey) {
    throw new AppError(
      503,
      "The assistant is not configured yet — GEMINI_API_KEY is missing on the server.",
      "AI_NOT_CONFIGURED",
    );
  }
  if (!client) {
    client = new GoogleGenAI({
      apiKey: env.geminiApiKey,
      httpOptions: {
        timeout: GEMINI_TIMEOUT_MS,
        // Google occasionally answers 503 "high demand" on a healthy model.
        // Two quick retries (≈0.5s then ≈1s) absorb those spikes while the
        // abort signal below still bounds the WHOLE call at 20s, so a chat
        // user never waits longer than the documented timeout. Auth/model
        // errors (401/404) are not retryable and fail immediately.
        retryOptions: {
          attempts: 3,
          initialDelay: 0.5,
          maxDelay: 2,
          expBase: 2,
          jitter: 0.5,
        },
      },
    });
  }
  return client;
}

/** Reset hook for unit tests (never used in production paths). */
export function resetGeminiClient(): void {
  client = null;
}

export interface GeminiChatInput {
  /** Role + hard rules + platform knowledge + live MongoDB FACTS. */
  systemInstruction: string;
  /** Prior turns already shaped as Gemini `Content` (user/model roles). */
  history: Content[];
  /** The customer's latest message. */
  userText: string;
}

export interface GeminiChatResult {
  /** Raw model output (a JSON document in structured mode). */
  text: string;
  /** Parsed JSON when valid, otherwise `null` (caller decides the fallback). */
  json: unknown | null;
}

/**
 * Translate any provider/network failure into a friendly `AppError`.
 * Raw provider detail is logged, never returned (FR-092 / security-plan §S5).
 */
function toAppError(error: unknown, phase: string): AppError {
  const raw = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : "";
  const status =
    typeof (error as { status?: unknown })?.status === "number"
      ? (error as { status: number }).status
      : typeof (error as { statusCode?: unknown })?.statusCode === "number"
        ? (error as { statusCode: number }).statusCode
        : undefined;

  logger.error(`[ai] Gemini ${phase} failed (status=${status ?? "?"}): ${raw}`);

  const looksLikeTimeout =
    name === "TimeoutError" ||
    name === "AbortError" ||
    /\b(timeout|timed out|aborted|abort)\b/i.test(raw);
  if (looksLikeTimeout) {
    return new AppError(
      504,
      "The assistant took too long to answer. Please try again.",
      "AI_TIMEOUT",
    );
  }

  if (status === 429 || /\b(429|rate limit|quota|resource exhausted)\b/i.test(raw)) {
    return new AppError(
      429,
      "The assistant is handling a lot of questions right now. Please try again in a moment.",
      "AI_PROVIDER_BUSY",
    );
  }

  // Google's transient "model is experiencing high demand" answer — the
  // retries above usually absorb it; when they do not, tell the customer
  // it is busy (retryable) rather than broken.
  if (status === 503 && /\b(high demand|overloaded|try again later|unavailable)\b/i.test(raw)) {
    return new AppError(
      429,
      "The assistant is handling a lot of questions right now. Please try again in a moment.",
      "AI_PROVIDER_BUSY",
    );
  }

  if (
    status === 400 ||
    status === 401 ||
    status === 403 ||
    /\b(api[_\s-]?key|permission|invalid key|unauthenticated|unauthorized)\b/i.test(raw)
  ) {
    return new AppError(
      503,
      "The assistant is temporarily unavailable. Please try again later.",
      "AI_NOT_CONFIGURED",
    );
  }

  return new AppError(
    502,
    "The assistant could not reach its AI service. Please try again.",
    "AI_UNAVAILABLE",
  );
}

/** Strip a stray markdown fence before JSON parsing. */
function stripFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return (fenced?.[1] ?? trimmed).trim();
}

async function generate(
  input: GeminiChatInput,
  structured: boolean,
): Promise<GeminiChatResult> {
  const ai = getClient();
  const contents: Content[] = [
    ...input.history,
    { role: "user", parts: [{ text: input.userText }] },
  ];

  let text: string;
  try {
    const response = await ai.models.generateContent({
      model: geminiModel(),
      contents,
      config: {
        systemInstruction: input.systemInstruction,
        temperature: 0.5,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        // Belt and braces: the abort signal bounds the whole call even when
        // the HTTP timeout would otherwise restart per attempt.
        abortSignal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
        ...(structured
          ? { responseMimeType: "application/json", responseSchema: REPLY_SCHEMA }
          : {}),
      },
    });

    text = response.text ?? "";
  } catch (error) {
    throw toAppError(error, structured ? "structured" : "text");
  }

  if (!text.trim()) {
    throw new AppError(
      502,
      "The assistant returned an empty response. Please try again.",
      "AI_EMPTY_RESPONSE",
    );
  }

  if (!structured) return { text, json: null };

  try {
    return { text, json: JSON.parse(stripFences(text)) };
  } catch {
    // Truncated/partial JSON: the caller falls back to a plain-text call.
    logger.warn("[ai] Gemini returned unparseable structured output — falling back.");
    return { text, json: null };
  }
}

/** JSON-mode call: reply + machine-readable package/menu references. */
export function generateStructuredReply(
  input: GeminiChatInput,
): Promise<GeminiChatResult> {
  return generate(input, true);
}

/** Plain-text call used when the structured payload could not be parsed. */
export function generateTextReply(input: GeminiChatInput): Promise<GeminiChatResult> {
  return generate(input, false);
}
