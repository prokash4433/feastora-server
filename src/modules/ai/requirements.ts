/**
 * Deterministic customer-requirement extraction for the CaterPro Assistant
 * (FR-091). Pure functions over the conversation transcript — no MongoDB,
 * no Gemini, no I/O — so the logic is unit-testable and, more importantly,
 * so the packages shown to Gemini are selected by real numbers (guest count,
 * budget, category) instead of by what the model *thinks* it read.
 *
 * Everything extracted here is a RETRIEVAL HINT, never a displayed fact:
 * prices, availability and menu data always come straight from MongoDB.
 *
 * Scalars (event type, guest count, budget) are re-read from the whole
 * conversation each turn and the latest mention wins, which is what lets a
 * customer correct themselves mid-chat ("actually 120 guests"). Arrays are
 * unioned across turns so preferences accumulate gradually (FR-091).
 */

/** A single chat turn as sent by the client. */
export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** Structured customer requirements accumulated from the conversation. */
export interface CustomerRequirements {
  /** Canonical event label, e.g. `Birthday`. */
  eventType?: string;
  /** Estimated guest count. */
  guestCount?: number;
  /** TOTAL budget in BDT (not per person). */
  budget?: number;
  /** Food preferences, canonical lower-case labels (`chicken`, `desserts`). */
  foodPreferences: string[];
  /** Dietary restrictions (`vegetarian`, `halal`, `no spicy`, …). */
  dietaryRestrictions: string[];
  /** Catering category slugs the customer asked for (`wedding`, …). */
  preferredCategories: string[];
  /** Free-form extra requirements captured from the customer's own words. */
  additionalRequirements: string[];
}

export function emptyRequirements(): CustomerRequirements {
  return {
    foodPreferences: [],
    dietaryRestrictions: [],
    preferredCategories: [],
    additionalRequirements: [],
  };
}

/** Bangla digits → ASCII so `৮০ জন` parses like `80 guests`. */
const BANGLA_DIGIT_MAP: Record<string, string> = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

function normalizeDigits(text: string): string {
  return text.replace(/[০১২৩৪৫৬৭৮৯]/g, (digit) => BANGLA_DIGIT_MAP[digit] ?? digit);
}

/** Strip control characters and cap length before any parsing/prompting. */
export function sanitizeText(text: string, maxLength = 4_000): string {
  return (
    text
      // eslint-disable-next-line no-control-regex -- stripping control chars is the point
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maxLength)
  );
}

/** `1,40,000` / `40000` / `50k` / `1.5 lakh` → integer. */
function parseMoney(raw: string, suffix: string | undefined): number | null {
  const cleaned = raw.replace(/,/g, "");
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  const unit = (suffix ?? "").toLowerCase();
  if (unit === "k" || unit === "thousand") return Math.round(value * 1_000);
  if (unit === "lakh" || unit === "lac") return Math.round(value * 100_000);
  if (unit === "cr" || unit === "crore") return Math.round(value * 10_000_000);
  return Math.round(value);
}

const NUM = "([0-9][0-9,]*(?:\\.[0-9]+)?)";
const SUFFIX = "(k|K|thousand|lakh|lac|cr|crore)?";

/**
 * Budget detection, two passes:
 *
 *  1. Money-word anchored (`৳50,000`, `40,000 BDT`, `25000 taka`) — the
 *     currency cue makes the number unambiguous.
 *  2. `budget`-anchored: take the first plausible amount (≥ ৳1,000) in the
 *     120 characters following the word "budget". Scanning past smaller
 *     numbers is what makes "budget for 80 guests is 40,000" resolve to the
 *     money, not to the headcount.
 *
 * The ৳1,000 floor filters mis-parses (a guest count, a date, a phone
 * number); the ceiling keeps absurd values out of the prompt.
 */
const BUDGET_MONEY_PATTERNS: RegExp[] = [
  new RegExp(`(?:৳|\\bBDT\\b|\\btaka\\b|\\btk\\.?)\\s*${NUM}\\s*${SUFFIX}`, "i"),
  new RegExp(`${NUM}\\s*${SUFFIX}\\s*(?:৳|\\bBDT\\b|\\btaka\\b|\\btk\\.?\\b)`, "i"),
];

const BUDGET_SCAN = new RegExp(`${NUM}\\s*${SUFFIX}`, "g");
const BUDGET_FLOOR = 1_000;
const BUDGET_CEILING = 1_000_000_000;

/** Guest-count detection — always tied to a headcount noun (English or Bangla). */
const GUEST_PATTERNS: RegExp[] = [
  new RegExp(
    `${NUM}\\s*(?:\\+\\s*)?(?:(?:guests?|pax|people|persons?|attendees?|ppl)\\b|জন(?:ের)?)`,
    "i",
  ),
  new RegExp(
    `\\b(?:about|around|approx(?:imately)?|nearly|for|only|with|of)\\s+${NUM}\\s+(?:guests?|people|persons?|attendees?|জন(?:ের)?)`,
    "i",
  ),
  new RegExp(`guest\\s*(?:count|number|s)?\\s*[:\\-=]?\\s*${NUM}`, "i"),
];

/** Event-type keyword table: customer words → canonical label + category slug. */
const EVENT_TYPES: Array<{ label: string; slug?: string; patterns: RegExp }> = [
  {
    label: "Birthday",
    slug: "birthday",
    patterns: /birth\s?day|cake smash|1st birthday/i,
  },
  {
    label: "Wedding",
    slug: "wedding",
    patterns: /wedding|bride|groom|reception|nikah|biye|shadi|shaadi|baraat/i,
  },
  {
    label: "Corporate",
    slug: "corporate",
    patterns: /corporate|office|conference|seminar|company|training|boardroom|agm/i,
  },
  {
    label: "Engagement",
    slug: "engagement",
    patterns: /engagement|holud|haldi|holud night|sangeet|ring ceremony|gaye holud/i,
  },
  {
    label: "Festive",
    slug: "festive",
    patterns: /\beid\b|iftar|pitha|festive|puja|durga|religious|iftar party/i,
  },
  {
    label: "Outdoor Party",
    slug: "outdoor-party",
    patterns: /picnic|barbeque|barbecue|\bbbq\b|rooftop|garden party|outdoor|pool party/i,
  },
  {
    label: "Cultural Event",
    slug: "cultural-event",
    patterns: /pahela baishakh|baisakh|cultural|heritage|literary|community event/i,
  },
  { label: "Anniversary", patterns: /anniversary|wedding anniversary/i },
  { label: "Baby Shower", patterns: /baby shower|naming ceremony|aqiqah/i },
  { label: "Graduation", patterns: /graduation|convocation/i },
];

/**
 * Food preference vocabulary → canonical label. Used both to echo the
 * customer's needs back and as MongoDB keyword hints for retrieval.
 */
const FOOD_PREFERENCES: Array<{ label: string; patterns: RegExp }> = [
  { label: "chicken", patterns: /chicken|roast\b|kabab|kebab/i },
  { label: "beef", patterns: /\bbeef\b|gosh|gosht/i },
  { label: "mutton", patterns: /mutton|lamb|khasi/i },
  { label: "fish", patterns: /\bfish\b|ilish|ruhi|chingri|prawn|shrimp|seafood/i },
  { label: "rice", patterns: /\brice\b|bhat\b/i },
  { label: "biryani & kacchi", patterns: /biryani|biriyani|kacchi|kachchi/i },
  { label: "polao", patterns: /polao|pulao|pilaf/i },
  {
    label: "traditional Bengali",
    patterns:
      /traditional bengali|bengali menu|bangladeshi|bhuna|rezala|khichuri|payesh|firni|pitha/i,
  },
  { label: "barbecue & grill", patterns: /barbeque|barbecue|\bbbq\b|grill|smoker/i },
  {
    label: "desserts",
    patterns: /dessert|sweet[s]?\b|mithai|cake|brownie|pastry|ice cream|jilapi|kheer/i,
  },
  {
    label: "beverages",
    patterns: /beverage|drink[s]?\b|juice|smoothie|mocktail|coffee|tea\b|lassi|sharbat/i,
  },
  {
    label: "snacks & starters",
    patterns: /snack|starter|appetizer|finger food|canape|samosa|nimki|piaju/i,
  },
  { label: "noodles & pasta", patterns: /noodle|pasta|chow mein|spaghetti/i },
  { label: "pizza & fast food", patterns: /pizza|burger|fries|fast food|hot dog/i },
  { label: "salad & soup", patterns: /salad|soup/i },
  { label: "Mughlai", patterns: /mughlai|moglai/i },
  { label: "Chinese", patterns: /chinese|schezwan/i },
  { label: "Indian", patterns: /\bindian\b|tandoori|north indian/i },
  { label: "continental", patterns: /continental|western food/i },
  {
    label: "live food stations",
    patterns: /live station|live counter|live food|food stall/i,
  },
];

const DIETARY_RESTRICTIONS: Array<{ label: string; patterns: RegExp }> = [
  { label: "vegetarian", patterns: /vegetarian|\bveggie\b|\bveg\b(?!etable)/i },
  { label: "vegan", patterns: /vegan/i },
  { label: "halal", patterns: /\bhalal\b/i },
  {
    label: "no spicy",
    patterns: /no spicy|no spice|not spicy|mild spice|less spicy|low spice/i,
  },
  { label: "gluten-free", patterns: /gluten[\s-]?free|no gluten/i },
  { label: "nut-free", patterns: /nut[\s-]?allergy|no nut|nut[\s-]?free/i },
  { label: "dairy-free", patterns: /dairy[\s-]?free|no dairy|lactose/i },
  { label: "egg-free", patterns: /egg[\s-]?free|no egg/i },
  { label: "no pork", patterns: /no pork|pork[\s-]?free/i },
  { label: "low sugar", patterns: /diabet|low[\s-]?sugar|sugar[\s-]?free|no sugar/i },
];

/** Extra-requirement cue words — captures the customer's own phrasing. */
const REQUIREMENT_CUE =
  /\b(?:need|require|must have|have to|want|include|provide|arrange|separate|extra|special|also|no alcohol|without alcohol|late night|early morning|vegetarian option)\b/i;

function findFirst(patterns: RegExp[], text: string): RegExpMatchArray | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match;
  }
  return null;
}

function parseGuestCount(text: string): number | undefined {
  const match = findFirst(GUEST_PATTERNS, text);
  if (!match?.[1]) return undefined;
  const value = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(value) || value <= 0 || value > 100_000) return undefined;
  return Math.round(value);
}

function parseBudget(text: string): number | undefined {
  // Pass 1 — the currency symbol/code makes the amount unambiguous.
  for (const pattern of BUDGET_MONEY_PATTERNS) {
    const match = text.match(pattern);
    if (!match?.[1]) continue;
    const value = parseMoney(match[1], match[2]);
    if (value !== null && value >= BUDGET_FLOOR && value <= BUDGET_CEILING) return value;
  }

  // Pass 2 — "budget …": first plausible amount after the keyword.
  const anchor = text.search(/budget/i);
  if (anchor === -1) return undefined;
  const scan = text.slice(anchor, anchor + 120);
  for (const match of scan.matchAll(BUDGET_SCAN)) {
    if (match[1] === undefined) continue;
    const value = parseMoney(match[1], match[2]);
    if (value !== null && value >= BUDGET_FLOOR && value <= BUDGET_CEILING) return value;
  }
  return undefined;
}

/** Split into sentence-ish chunks for the free-form requirement capture. */
function sentences(text: string): string[] {
  return text
    .split(/[.!?;\n]+/)
    .map((part) => sanitizeText(part, 240))
    .filter((part) => part.length >= 8);
}

function pushUnique(target: string[], value: string): void {
  const exists = target.some((entry) => entry.toLowerCase() === value.toLowerCase());
  if (!exists) target.push(value);
}

/**
 * Read every customer turn of the conversation and produce the current
 * requirement set. Later mentions of a scalar win; preferences accumulate.
 */
export function extractRequirements(messages: readonly ChatTurn[]): CustomerRequirements {
  const requirements = emptyRequirements();

  for (const message of messages) {
    if (message.role !== "user") continue;
    const text = sanitizeText(normalizeDigits(message.content));
    if (!text) continue;

    // --- Scalars: latest mention wins -------------------------------------
    const eventType = EVENT_TYPES.find((entry) => entry.patterns.test(text));
    if (eventType) requirements.eventType = eventType.label;
    if (eventType?.slug) pushUnique(requirements.preferredCategories, eventType.slug);

    const guestCount = parseGuestCount(text);
    if (guestCount !== undefined) requirements.guestCount = guestCount;

    const budget = parseBudget(text);
    if (budget !== undefined) requirements.budget = budget;

    // --- Accumulated preferences ------------------------------------------
    for (const entry of FOOD_PREFERENCES) {
      if (entry.patterns.test(text))
        pushUnique(requirements.foodPreferences, entry.label);
    }
    for (const entry of DIETARY_RESTRICTIONS) {
      if (entry.patterns.test(text))
        pushUnique(requirements.dietaryRestrictions, entry.label);
    }

    // --- Free-form extras --------------------------------------------------
    if (REQUIREMENT_CUE.test(text)) {
      for (const sentence of sentences(text)) {
        if (REQUIREMENT_CUE.test(sentence)) {
          pushUnique(requirements.additionalRequirements, sentence);
        }
      }
    }
  }

  // Keep the prompt (and the API echo) bounded regardless of chat length.
  requirements.foodPreferences = requirements.foodPreferences.slice(0, 12);
  requirements.dietaryRestrictions = requirements.dietaryRestrictions.slice(0, 8);
  requirements.preferredCategories = requirements.preferredCategories.slice(0, 6);
  requirements.additionalRequirements = requirements.additionalRequirements.slice(0, 5);

  return requirements;
}

/**
 * Highest per-person price the customer's budget allows, or `undefined`
 * when either half of the equation is unknown. Derived ONLY from the two
 * numbers the customer said out loud — it never touches a package price.
 */
export function maxAffordablePricePerPerson(
  budget: number | undefined,
  guestCount: number | undefined,
): number | undefined {
  if (budget === undefined || guestCount === undefined || guestCount <= 0)
    return undefined;
  return Math.floor(budget / guestCount);
}
