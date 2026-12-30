import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * Unit tests for the CaterPro Assistant's pure logic — no Gemini, no
 * MongoDB, no network (coding-conventions: unit tests never hit external
 * services). Run with: `npm test`
 *
 * Covered here:
 *  - customer requirement extraction (guest count, budget, event, preferences)
 *  - budget → per-person ceiling maths
 *  - package eligibility + estimated-total maths (price × guests, never altered)
 *  - menu-suggestion validation against the packages the model was given
 *  - request validation (`POST /ai/chat` body) and the model output schema
 *
 * The Gemini proxy itself and live package grounding are covered by the
 * integration checklist in tests/README.md.
 */
import {
  extractRequirements,
  maxAffordablePricePerPerson,
  sanitizeText,
  type ChatTurn,
  type CustomerRequirements,
} from "../../src/modules/ai/requirements.js";
import {
  estimateTotal,
  evaluateGroundingPackage,
  validateMenuSuggestions,
} from "../../src/modules/ai/recommendation.service.js";
import {
  chatRequestSchema,
  modelReplySchema,
} from "../../src/modules/ai/ai.validation.js";

function user(content: string): ChatTurn {
  return { role: "user", content };
}

/** Partial requirements with the always-present arrays filled in. */
function req(partial: Partial<CustomerRequirements>): CustomerRequirements {
  return {
    foodPreferences: [],
    dietaryRestrictions: [],
    preferredCategories: [],
    additionalRequirements: [],
    ...partial,
  };
}

describe("requirement extraction", () => {
  it("reads guest count from common phrasings", () => {
    assert.equal(
      extractRequirements([user("I need catering for 80 guests")]).guestCount,
      80,
    );
    assert.equal(
      extractRequirements([user("around 1,200 people please")]).guestCount,
      1200,
    );
    assert.equal(extractRequirements([user("guest count: 45")]).guestCount, 45);
    assert.equal(extractRequirements([user("party for 60 pax")]).guestCount, 60);
  });

  it("reads Bangla digits", () => {
    assert.equal(extractRequirements([user("৮০ জনের জন্য খাবার")]).guestCount, 80);
  });

  it("reads total budget in BDT with currency cues", () => {
    assert.equal(extractRequirements([user("my budget is 40,000 BDT")]).budget, 40000);
    assert.equal(extractRequirements([user("budget of ৳50,000")]).budget, 50000);
    assert.equal(extractRequirements([user("I can spend 25000 taka")]).budget, 25000);
    assert.equal(extractRequirements([user("budget 50k")]).budget, 50000);
    assert.equal(extractRequirements([user("within 2 lakh taka")]).budget, 200000);
  });

  it("does not mistake a guest count for the budget", () => {
    const requirements = extractRequirements([
      user("catering for 80 guests, my budget is 40,000"),
    ]);
    assert.equal(requirements.guestCount, 80);
    assert.equal(requirements.budget, 40000);
  });

  it("ignores implausibly small 'budgets'", () => {
    assert.equal(extractRequirements([user("I have 3 guests coming")]).budget, undefined);
  });

  it("identifies the event type", () => {
    assert.equal(
      extractRequirements([user("it's a birthday party")]).eventType,
      "Birthday",
    );
    assert.equal(
      extractRequirements([user("wedding reception catering")]).eventType,
      "Wedding",
    );
    assert.equal(
      extractRequirements([user("corporate conference lunch")]).eventType,
      "Corporate",
    );
    assert.equal(
      extractRequirements([user("a garden picnic BBQ")]).eventType,
      "Outdoor Party",
    );
  });

  it("accumulates food preferences and dietary restrictions", () => {
    const requirements = extractRequirements([
      user("I want chicken and rice"),
      user("also dessert and beverages please, but no spicy"),
      user("vegetarian options too"),
    ]);
    assert.ok(requirements.foodPreferences.includes("chicken"));
    assert.ok(requirements.foodPreferences.includes("rice"));
    assert.ok(requirements.foodPreferences.includes("desserts"));
    assert.ok(requirements.foodPreferences.includes("beverages"));
    assert.ok(requirements.dietaryRestrictions.includes("no spicy"));
    assert.ok(requirements.dietaryRestrictions.includes("vegetarian"));
  });

  it("lets a later message correct an earlier one", () => {
    const requirements = extractRequirements([
      user("50 guests please"),
      user("actually make it 120 guests"),
    ]);
    assert.equal(requirements.guestCount, 120);
  });

  it("ignores assistant turns and empty content", () => {
    const requirements = extractRequirements([
      { role: "assistant", content: "How many guests will attend? 500" },
      user("   "),
    ]);
    assert.equal(requirements.guestCount, undefined);
    assert.equal(requirements.budget, undefined);
  });
});

describe("budget → per-person ceiling", () => {
  it("divides the budget across the guest count", () => {
    assert.equal(maxAffordablePricePerPerson(40_000, 80), 500);
    assert.equal(maxAffordablePricePerPerson(50_000, 100), 500);
  });

  it("stays undefined until both numbers are known", () => {
    assert.equal(maxAffordablePricePerPerson(40_000, undefined), undefined);
    assert.equal(maxAffordablePricePerPerson(undefined, 80), undefined);
    assert.equal(maxAffordablePricePerPerson(40_000, 0), undefined);
  });

  it("rounds down so a customer is never promised more than they can afford", () => {
    assert.equal(maxAffordablePricePerPerson(1_000, 3), 333);
  });
});

describe("estimated total", () => {
  it("is always price per person × guest count", () => {
    assert.equal(estimateTotal(500, 80), 40_000);
    assert.equal(estimateTotal(1_350, 40), 54_000);
  });
});

describe("package eligibility", () => {
  const base = { pricePerPerson: 500, minGuestCount: 40, isAvailable: true };

  it("marks a package eligible when it fits guests and budget", () => {
    const evaluation = evaluateGroundingPackage(
      base,
      req({ guestCount: 80, budget: 40_000 }),
    );
    assert.equal(evaluation.eligible, true);
    assert.equal(evaluation.estimatedTotal, 40_000);
    assert.equal(evaluation.withinBudget, true);
    assert.equal(evaluation.budgetDifference, 0);
  });

  it("marks a package ineligible below its minimum guest count", () => {
    const evaluation = evaluateGroundingPackage(
      base,
      req({ guestCount: 20, budget: 40_000 }),
    );
    assert.equal(evaluation.eligible, false);
    assert.equal(evaluation.meetsMinGuests, false);
    assert.ok(evaluation.reasons.some((reason) => reason.includes("at least 40 guests")));
  });

  it("marks an over-budget package with the real difference", () => {
    const evaluation = evaluateGroundingPackage(
      base,
      req({ guestCount: 100, budget: 40_000 }),
    );
    assert.equal(evaluation.withinBudget, false);
    assert.equal(evaluation.estimatedTotal, 50_000);
    assert.equal(evaluation.budgetDifference, 10_000);
    assert.equal(evaluation.eligible, true); // bookable, just pricier
  });

  it("never marks an unavailable package eligible", () => {
    const evaluation = evaluateGroundingPackage(
      { ...base, isAvailable: false },
      req({ guestCount: 80, budget: 40_000 }),
    );
    assert.equal(evaluation.eligible, false);
    assert.ok(evaluation.reasons.some((reason) => reason.includes("unavailable")));
  });

  it("leaves budget verdicts null when the customer stated no budget", () => {
    const evaluation = evaluateGroundingPackage(base, req({ guestCount: 80 }));
    assert.equal(evaluation.withinBudget, null);
    assert.equal(evaluation.budgetDifference, null);
    assert.equal(evaluation.eligible, true);
  });
});

describe("menu suggestion validation", () => {
  const candidates = [
    {
      id: "pkg-1",
      name: "Birthday Buffet",
      isAvailable: true,
      minGuestCount: 40,
      menuItems: [
        { name: "Chicken Roast", course: "Main Course" },
        { name: "Firni", course: "Desserts" },
      ],
    },
    {
      id: "pkg-2",
      name: "Unavailable Package",
      isAvailable: false,
      minGuestCount: 10,
      menuItems: [{ name: "Beef Tehari", course: "Main Course" }],
    },
  ];
  const noRequirements = {
    foodPreferences: [],
    dietaryRestrictions: [],
    preferredCategories: [],
    additionalRequirements: [],
  };

  it("keeps only items that exist in the packages the model was given", () => {
    const validated = validateMenuSuggestions(
      [
        { itemName: "Chicken Roast", packageId: "pkg-1" },
        { itemName: "Dragon Sushi Platter", packageId: "pkg-1" },
        { itemName: "Firni", packageId: "pkg-unknown" },
      ],
      candidates,
      noRequirements,
    );
    assert.equal(validated.length, 1);
    assert.equal(validated[0]?.itemName, "Chicken Roast");
    assert.equal(validated[0]?.packageName, "Birthday Buffet");
    assert.equal(validated[0]?.course, "Main Course");
  });

  it("never suggests items from an unavailable package", () => {
    const validated = validateMenuSuggestions(
      [{ itemName: "Beef Tehari", packageId: "pkg-2" }],
      candidates,
      noRequirements,
    );
    assert.equal(validated.length, 0);
  });

  it("is case-insensitive but echoes the canonical name", () => {
    const validated = validateMenuSuggestions(
      [{ itemName: "  chicken roast ", packageId: "pkg-1" }],
      candidates,
      noRequirements,
    );
    assert.equal(validated[0]?.itemName, "Chicken Roast");
  });
});

describe("chat request validation", () => {
  const valid = {
    messages: [{ role: "user" as const, content: "Show me wedding packages" }],
  };

  it("accepts a minimal guest request", () => {
    assert.ok(chatRequestSchema.safeParse(valid).success);
  });

  it("rejects an empty message list", () => {
    assert.ok(!chatRequestSchema.safeParse({ messages: [] }).success);
  });

  it("rejects empty and whitespace-only messages", () => {
    assert.ok(
      !chatRequestSchema.safeParse({ messages: [{ role: "user", content: "   " }] })
        .success,
    );
  });

  it("rejects a transcript that does not end with the customer", () => {
    assert.ok(
      !chatRequestSchema.safeParse({
        messages: [
          { role: "user", content: "hello" },
          { role: "assistant", content: "hi" },
        ],
      }).success,
    );
  });

  it("rejects unknown roles, unknown fields and bad package ids", () => {
    assert.ok(
      !chatRequestSchema.safeParse({ messages: [{ role: "system", content: "x" }] })
        .success,
    );
    assert.ok(!chatRequestSchema.safeParse({ ...valid, extra: 1 }).success);
    assert.ok(
      !chatRequestSchema.safeParse({
        ...valid,
        context: { packageId: "not-an-object-id" },
      }).success,
    );
  });

  it("rejects a single message longer than the cap", () => {
    assert.ok(
      !chatRequestSchema.safeParse({
        messages: [{ role: "user", content: "a".repeat(4_001) }],
      }).success,
    );
  });

  it("accepts a valid package id context", () => {
    assert.ok(
      chatRequestSchema.safeParse({
        ...valid,
        context: { packageId: "653f1c8e9a7b2c0012345678" },
      }).success,
    );
  });
});

describe("model output schema", () => {
  it("accepts a well-formed reply", () => {
    const parsed = modelReplySchema.safeParse({
      reply: "Here are two options for you.",
      recommendedPackageIds: ["abc"],
      menuSuggestions: [{ itemName: "Firni", packageId: "abc" }],
    });
    assert.ok(parsed.success);
    assert.equal(parsed.success && parsed.data.recommendedPackageIds.length, 1);
  });

  it("degrades missing arrays to empty instead of failing", () => {
    const parsed = modelReplySchema.safeParse({ reply: "hello" });
    assert.ok(parsed.success);
    assert.deepEqual(parsed.success && parsed.data.recommendedPackageIds, []);
    assert.deepEqual(parsed.success && parsed.data.menuSuggestions, []);
  });

  it("trims an over-long reply instead of rejecting it", () => {
    const parsed = modelReplySchema.safeParse({
      reply: `x`.repeat(5_000),
      recommendedPackageIds: [],
      menuSuggestions: [],
    });
    assert.ok(parsed.success);
    assert.equal(parsed.success && parsed.data.reply.length, 4_000);
  });

  it("returns an empty reply for a non-string so the caller can fall back", () => {
    const parsed = modelReplySchema.safeParse({ reply: { nested: true } });
    assert.ok(parsed.success);
    assert.equal(parsed.success && parsed.data.reply, "");
  });
});

describe("message sanitisation", () => {
  it("collapses whitespace and strips control characters", () => {
    assert.equal(sanitizeText("hi\u0000 there\nfriend"), "hi there friend");
  });

  it("caps length", () => {
    assert.equal(sanitizeText("a".repeat(100), 10).length, 10);
  });
});
