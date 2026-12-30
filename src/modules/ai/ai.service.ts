/**
 * CaterPro Assistant orchestration (FR-090–FR-093).
 *
 * One request → one pipeline:
 *
 *   messages ──▶ extractRequirements()          (deterministic, pure)
 *            ──▶ findBookablePackages()         (live MongoDB grounding)
 *            ──▶ buildSystemInstruction()       (behaviour + platform FAQ + FACTS)
 *            ──▶ Gemini structured output       (server-side only, key never exposed)
 *            ──▶ modelReplySchema               (shape validation)
 *            ──▶ buildRecommendations()         (ids re-read & re-priced from MongoDB)
 *            ──▶ ChatResult                     (verified cards + menu suggestions)
 *
 * The model is consulted for LANGUAGE only. Every number, name, availability
 * flag and menu item the customer ends up seeing is re-derived from MongoDB
 * after the call, so a hallucinated id or price cannot survive (FR-092).
 */
import type { Content } from "@google/genai";
import { AppError } from "../../utils/app-error.js";
import { logger } from "../../utils/logger.js";
import {
  findBookablePackageById,
  findBookablePackages,
  findCategorySummaries,
  type CategorySummary,
  type GroundingPackage,
} from "./ai.repository.js";
import {
  MAX_MESSAGE_LENGTH,
  modelReplySchema,
  type ChatRequest,
} from "./ai.validation.js";
import {
  generateStructuredReply,
  generateTextReply,
  isGeminiConfigured,
  type GeminiChatInput,
} from "./gemini.service.js";
import { ASSISTANT_BEHAVIOUR, PLATFORM_KNOWLEDGE } from "./platform-knowledge.js";
import {
  buildRecommendations,
  evaluateGroundingPackage,
  validateMenuSuggestions,
  type MenuSuggestion,
  type PackageRecommendation,
} from "./recommendation.service.js";
import {
  extractRequirements,
  maxAffordablePricePerPerson,
  sanitizeText,
  type CustomerRequirements,
} from "./requirements.js";

/** What `POST /ai/chat` returns — every field is server-verified. */
export interface ChatResult {
  reply: string;
  requirements: CustomerRequirements;
  packages: PackageRecommendation[];
  menuSuggestions: MenuSuggestion[];
}

/** History window forwarded to Gemini — enough context, bounded cost. */
const MAX_HISTORY_MESSAGES = 16;
const MAX_HISTORY_CHARS = 24_000;
/** Candidate packages pulled from MongoDB per request. */
const CANDIDATE_LIMIT = 12;

/**
 * Ask the assistant a question.
 *
 * Throws `AppError` with an `AI_*` code when the assistant cannot answer
 * (not configured, provider down, timeout, empty response) — rendered by the
 * global error handler and mapped to a friendly message in the client.
 */
export async function chat(request: ChatRequest): Promise<ChatResult> {
  if (!isGeminiConfigured()) {
    throw new AppError(
      503,
      "The assistant is not configured on this server yet (GEMINI_API_KEY is missing).",
      "AI_NOT_CONFIGURED",
    );
  }

  // 1. What does the customer actually need? (pure, deterministic)
  const requirements = extractRequirements(request.messages);

  // 2. Which REAL packages could fit? (live MongoDB, bookable scope only)
  const keywords = [...requirements.foodPreferences, ...requirements.dietaryRestrictions];
  const [candidates, categories] = await Promise.all([
    findBookablePackages({
      categorySlugs: requirements.preferredCategories,
      maxPricePerPerson: maxAffordablePricePerPerson(
        requirements.budget,
        requirements.guestCount,
      ),
      keywords,
      limit: CANDIDATE_LIMIT,
    }),
    findCategorySummaries(),
  ]);

  // The package the customer is looking at, if they opened the assistant
  // from a package page. Same bookable scope — a stale link stays stale.
  const viewedPackageId = request.context?.packageId;
  let viewedPackage: GroundingPackage | null = null;
  if (viewedPackageId) {
    viewedPackage = await findBookablePackageById(viewedPackageId);
    if (viewedPackage && !candidates.some((entry) => entry.id === viewedPackage?.id)) {
      candidates.unshift(viewedPackage);
    }
  }

  // 3. Ground the model: behaviour rules + real platform FAQ + live FACTS.
  const lastMessage = request.messages[request.messages.length - 1];
  const userText = sanitizeText(lastMessage?.content ?? "", MAX_MESSAGE_LENGTH);
  const geminiInput: GeminiChatInput = {
    systemInstruction: buildSystemInstruction(
      requirements,
      candidates,
      categories,
      viewedPackage,
    ),
    history: buildHistory(request.messages),
    userText,
  };

  // 4. Ask Gemini (structured output → graceful plain-text fallback).
  const structured = await generateStructuredReply(geminiInput);

  let reply = "";
  let recommendedPackageIds: string[] = [];
  let rawSuggestions: { itemName: string; packageId: string }[] = [];

  if (structured.json !== null) {
    const parsed = modelReplySchema.safeParse(structured.json);
    if (parsed.success && parsed.data.reply) {
      reply = parsed.data.reply;
      recommendedPackageIds = parsed.data.recommendedPackageIds;
      rawSuggestions = parsed.data.menuSuggestions;
    } else {
      logger.warn(
        "[ai] Gemini structured output failed schema validation — falling back.",
      );
    }
  }

  if (!reply) {
    // Plain-text retry: the customer still gets a real answer; package cards
    // then come from the deterministic fallback inside buildRecommendations.
    const plain = await generateTextReply(geminiInput);
    reply = salvageReply(plain.text);
    if (!reply) {
      throw new AppError(
        502,
        "The assistant returned an empty response. Please try again.",
        "AI_EMPTY_RESPONSE",
      );
    }
  }

  // 5. Re-verify EVERYTHING the model referenced against MongoDB.
  const packages = await buildRecommendations(
    recommendedPackageIds,
    candidates,
    requirements,
    hasShoppingIntent(requirements, userText),
  );
  const menuSuggestions = validateMenuSuggestions(
    rawSuggestions,
    candidates,
    requirements,
  );

  return { reply, requirements, packages, menuSuggestions };
}

/**
 * Should the deterministic card fallback be allowed when the model
 * suggested no packages? True as soon as the customer stated a requirement
 * (guests, budget, event, preferences) or used selection vocabulary — a
 * greeting or a "how do I pay?" question gets a text answer with no
 * carousel, while "show me options" still guarantees real cards.
 */
function hasShoppingIntent(
  requirements: CustomerRequirements,
  latestMessage: string,
): boolean {
  if (
    requirements.guestCount !== undefined ||
    requirements.budget !== undefined ||
    requirements.eventType !== undefined ||
    requirements.foodPreferences.length > 0 ||
    requirements.dietaryRestrictions.length > 0 ||
    requirements.preferredCategories.length > 0
  ) {
    return true;
  }
  return /\b(packages?|menus?|dishes|recommend|suggest(?:ion)?s?|options?|prices?|pricing|quotes?)\b/i.test(
    latestMessage,
  );
}

/**
 * Pull a usable answer out of a plain-text fallback response: prefer the
 * `reply` field when the model emitted JSON anyway, otherwise use the text.
 */
function salvageReply(text: string): string {
  const cleaned = text.trim();
  if (!cleaned) return "";
  try {
    const parsed = modelReplySchema.safeParse(JSON.parse(cleaned));
    if (parsed.success && parsed.data.reply) return parsed.data.reply;
  } catch {
    // Not JSON — plain prose, which is what we want.
  }
  // A raw JSON document shown to a customer is worse than no answer.
  if (cleaned.startsWith("{") || cleaned.startsWith("[")) return "";
  return sanitizeText(cleaned, MAX_MESSAGE_LENGTH);
}

/**
 * Prior turns as Gemini `Content`. The LAST message is excluded (it is sent
 * separately as `userText`), the window is capped by count AND by characters
 * so a long-lived tab can never inflate the prompt without bound.
 */
function buildHistory(messages: readonly { role: string; content: string }[]): Content[] {
  const prior = messages.slice(0, -1).slice(-MAX_HISTORY_MESSAGES);

  const contents: Content[] = [];
  let chars = 0;
  for (let index = prior.length - 1; index >= 0; index -= 1) {
    const message = prior[index];
    if (!message) continue;
    const text = sanitizeText(message.content, MAX_MESSAGE_LENGTH);
    if (!text) continue;
    chars += text.length;
    if (chars > MAX_HISTORY_CHARS) break;
    contents.unshift({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text }],
    });
  }
  return contents;
}

/** Serialise one candidate package for the prompt (token-bounded fields). */
function packageFact(
  pkg: GroundingPackage,
  requirements: CustomerRequirements,
  viewedPackageId?: string,
): string {
  const evaluation = evaluateGroundingPackage(pkg, requirements);
  return JSON.stringify({
    id: pkg.id,
    name: pkg.name,
    description: pkg.description.slice(0, 220),
    category: pkg.category.name,
    pricePerPerson: pkg.pricePerPerson,
    currency: pkg.currency,
    minGuestCount: pkg.minGuestCount,
    servingStyle: pkg.servingStyle ?? null,
    additionalInfo: pkg.additionalInfo?.slice(0, 200) ?? null,
    // Server-computed verdicts — the model must repeat, not recompute them.
    eligible: evaluation.eligible,
    withinBudget: evaluation.withinBudget,
    estimatedTotal: evaluation.estimatedTotal,
    budgetDifference: evaluation.budgetDifference,
    whyNot: evaluation.reasons,
    ...(viewedPackageId === pkg.id ? { viewedNow: true } : {}),
    menu: pkg.menuItems.map((item) => ({ name: item.name, course: item.course })),
  });
}

function categoryLines(categories: readonly CategorySummary[]): string {
  if (categories.length === 0) return "(no categories available)";
  return categories
    .map((entry) => `${entry.name} [${entry.slug}] — ${entry.packageCount} bookable`)
    .join("; ");
}

/**
 * System instruction: behaviour rules + verified platform workflow + the
 * live FACTS block. Assembled per request; the FACTS part is the only
 * MongoDB data that reaches Gemini, and it is bounded on purpose.
 */
function buildSystemInstruction(
  requirements: CustomerRequirements,
  candidates: readonly GroundingPackage[],
  categories: readonly CategorySummary[],
  viewedPackage: GroundingPackage | null,
): string {
  const requirementSummary = JSON.stringify({
    eventType: requirements.eventType ?? null,
    guestCount: requirements.guestCount ?? null,
    budgetTotalBdt: requirements.budget ?? null,
    maxAffordablePricePerPerson:
      maxAffordablePricePerPerson(requirements.budget, requirements.guestCount) ?? null,
    foodPreferences: requirements.foodPreferences,
    dietaryRestrictions: requirements.dietaryRestrictions,
    preferredCategories: requirements.preferredCategories,
    additionalRequirements: requirements.additionalRequirements,
  });

  const catalogue =
    candidates.length > 0
      ? candidates
          .map((pkg) => packageFact(pkg, requirements, viewedPackage?.id))
          .join(",\n")
      : "[]";

  const guidance =
    candidates.length === 0
      ? `NO bookable package currently matches the customer's requirements.
Set recommendedPackageIds to [] and menuSuggestions to []. Explain honestly that
no matching package is available right now, then suggest ONE relaxed requirement
(e.g. adjust guest count, budget or category) — do not invent alternatives.`
      : `The "id" values above are the ONLY ids you may return in recommendedPackageIds
(max 6, most relevant first). The "menu" entries are the ONLY items you may return
in menuSuggestions. Never mention a package or dish that is not listed here.

Recommend only packages with "eligible": true. When "eligible" is false you MAY
still mention the package as an honest alternative, but your reply must state the
real reason from "whyNot" (minimum guest count / over budget by ৳X / unavailable)
and never present it as bookable.

When a budget and a guest count are known, quote the server-computed
"estimatedTotal" and "budgetDifference" instead of doing your own arithmetic.`;

  return [
    ASSISTANT_BEHAVIOUR,
    PLATFORM_KNOWLEDGE,
    "## FACTS — live data from the Feastora database (source of truth)",
    `### Customer requirements extracted from this conversation\n${requirementSummary}`,
    `### Catering categories (live)\n${categoryLines(categories)}`,
    `### Bookable packages right now (${candidates.length} found)\n${catalogue}`,
    guidance,
    viewedPackage
      ? `### Package the customer is viewing\nThe customer currently has package "${viewedPackage.name}" (id ${viewedPackage.id}) open. Prefer answering questions about this package with its real data.`
      : "",
    "</FACTS end>",
  ]
    .filter(Boolean)
    .join("\n\n");
}
