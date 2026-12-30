/**
 * Recommendation logic for the CaterPro Assistant (FR-091, FR-092).
 *
 * Trust boundary: NOTHING the model says is believed. The model may only
 * echo package ids that were handed to it in the FACTS block; this module
 * re-reads every referenced package from MongoDB through the same public
 * detail function `GET /packages/:id` uses, re-checks availability and the
 * minimum guest count, and recomputes every price itself. If the database
 * disagrees with the model in any way, the database wins and the card is
 * dropped or corrected silently.
 *
 * Pure math (`estimateTotal`, `evaluateGroundingPackage`) is side-effect
 * free and unit-tested — the displayed numbers must never drift from
 * `pricePerPerson × guestCount`, the exact formula `bookings.service.ts`
 * charges (createBooking → totalAmount).
 */
import { logger } from "../../utils/logger.js";
import {
  findMenuItemsByPackageId,
  findById,
  type PackageMenuItem,
} from "../packages/packages.repository.js";
import type { CustomerRequirements } from "./requirements.js";

/** A recommendation card rendered inside the chat (client: components/ai). */
export interface PackageRecommendation {
  id: string;
  name: string;
  description: string;
  category: string;
  image?: string;
  pricePerPerson: number;
  currency: string;
  minGuestCount: number;
  servingStyle?: string;
  /** Guest count the estimate below was computed for (when stated). */
  guestCount?: number;
  /** pricePerPerson × guestCount — computed HERE, never by the model. */
  estimatedTotal?: number;
  /** `true`/`false` when a budget was stated, `null` otherwise. */
  withinBudget: boolean | null;
  /** `estimatedTotal − budget`; positive means over budget. */
  budgetDifference?: number;
  /** Only `available` packages are ever returned as cards. */
  availability: "available";
  meetsMinGuests: boolean;
  /** Included menu item names (bounded) — straight from MongoDB. */
  menuSummary: string[];
  menuItemCount: number;
  additionalInfo?: string;
}

/** A model-suggested menu item after validation against MongoDB. */
export interface MenuSuggestion {
  itemName: string;
  course: string;
  packageId: string;
  packageName: string;
}

/** Total estimated cost — the ONLY formula used anywhere in the platform. */
export function estimateTotal(pricePerPerson: number, guestCount: number): number {
  return pricePerPerson * guestCount;
}

/** Eligibility verdict used both for the FACTS block and for card filtering. */
export interface GroundingEvaluation {
  /** Safe to present as bookable right now (available + meets minimum). */
  eligible: boolean;
  meetsMinGuests: boolean;
  /** `null` when the customer stated no budget or no guest count. */
  withinBudget: boolean | null;
  estimatedTotal: number | null;
  budgetDifference: number | null;
  /** Human-readable reason when `eligible` is false. */
  reasons: string[];
}

/**
 * Evaluate one candidate from the FACTS block against the customer's
 * stated requirements. Uses only numbers the customer said and numbers
 * read from MongoDB — never a model-generated figure.
 */
export function evaluateGroundingPackage(
  pkg: { pricePerPerson: number; minGuestCount: number; isAvailable: boolean },
  requirements: CustomerRequirements,
): GroundingEvaluation {
  const { guestCount, budget } = requirements;
  const meetsMinGuests = guestCount === undefined || guestCount >= pkg.minGuestCount;
  const estimatedTotal =
    guestCount === undefined ? null : estimateTotal(pkg.pricePerPerson, guestCount);
  const withinBudget =
    estimatedTotal === null || budget === undefined ? null : estimatedTotal <= budget;
  const budgetDifference =
    estimatedTotal === null || budget === undefined ? null : estimatedTotal - budget;

  const reasons: string[] = [];
  if (!pkg.isAvailable) reasons.push("currently unavailable for booking");
  if (!meetsMinGuests && guestCount !== undefined) {
    reasons.push(
      `requires at least ${pkg.minGuestCount} guests (customer needs ${guestCount})`,
    );
  }
  if (withinBudget === false && estimatedTotal !== null && budgetDifference !== null) {
    reasons.push(
      `estimated total ৳${estimatedTotal.toLocaleString("en-US")} exceeds the budget ৳${budget?.toLocaleString("en-US")} by ৳${budgetDifference.toLocaleString("en-US")}`,
    );
  }

  return {
    eligible: pkg.isAvailable && meetsMinGuests,
    meetsMinGuests,
    withinBudget,
    estimatedTotal,
    budgetDifference,
    reasons,
  };
}

/** Menu item names kept on a card (a chat bubble is not a menu page). */
const MAX_MENU_SUMMARY = 8;

/**
 * Build a card for ONE package by re-reading it through the public detail
 * path. Returns `null` when the package is no longer bookable — a card can
 * therefore never advertise a package the detail page would 404 on.
 */
export async function buildPackageCard(
  packageId: string,
  requirements: CustomerRequirements,
): Promise<PackageRecommendation | null> {
  const pkg = await findById(packageId);
  if (!pkg || !pkg.isAvailable || pkg.visibility !== "visible") {
    logger.warn(`[ai] Dropped recommendation ${packageId}: not bookable right now.`);
    return null;
  }

  const evaluation = evaluateGroundingPackage(pkg, requirements);
  if (!evaluation.meetsMinGuests) {
    logger.warn(`[ai] Dropped recommendation ${packageId}: below minimum guest count.`);
    return null;
  }

  const menu = await findMenuItemsByPackageId(packageId);
  const items: PackageMenuItem[] = menu?.items ?? [];

  return {
    id: pkg.id,
    name: pkg.name,
    description: pkg.description,
    category: pkg.category.name,
    ...(pkg.image ? { image: pkg.image } : {}),
    pricePerPerson: pkg.pricePerPerson,
    currency: pkg.currency,
    minGuestCount: pkg.minGuestCount,
    ...(pkg.servingStyle ? { servingStyle: pkg.servingStyle } : {}),
    ...(requirements.guestCount !== undefined
      ? { guestCount: requirements.guestCount }
      : {}),
    ...(evaluation.estimatedTotal !== null
      ? { estimatedTotal: evaluation.estimatedTotal }
      : {}),
    withinBudget: evaluation.withinBudget,
    ...(evaluation.budgetDifference !== null && evaluation.budgetDifference > 0
      ? { budgetDifference: evaluation.budgetDifference }
      : {}),
    availability: "available",
    meetsMinGuests: evaluation.meetsMinGuests,
    menuSummary: items.slice(0, MAX_MENU_SUMMARY).map((item) => item.name),
    menuItemCount: menu?.totalItems ?? items.length,
    ...(pkg.additionalInfo ? { additionalInfo: pkg.additionalInfo } : {}),
  };
}

/** Hard cap on cards per reply — keeps the bubble readable and cheap. */
const MAX_CARDS = 6;
/** When nothing fits the budget, at most this many near-misses are shown. */
const MAX_OVER_BUDGET_ALTERNATIVES = 2;

/**
 * Turn the model's id list into verified cards.
 *
 *  1. Keep only ids that were actually in the FACTS block (the model can
 *     never smuggle in an id from its imagination).
 *  2. Re-read each package from MongoDB; drop anything no longer bookable
 *     or below the customer's guest count.
 *  3. Sort: within budget first, then closest to the budget, then cheapest.
 *  4. If the model suggested nothing usable, fall back to the best real
 *     candidates so the customer still sees genuine options — within budget
 *     only, unless no within-budget package exists at all, in which case up
 *     to two real over-budget packages are shown as clearly-flagged
 *     alternatives.
 */
export async function buildRecommendations(
  modelIds: readonly string[],
  candidates: readonly { id: string }[],
  requirements: CustomerRequirements,
  /**
   * Whether the deterministic fallback may supply cards when the model
   * suggested nothing usable. Set to `false` for messages with no shopping
   * intent (a bare greeting must not dump a package carousel at the
   * customer) — real requests always pass `true`.
   */
  allowFallback = true,
): Promise<PackageRecommendation[]> {
  const candidateIds = new Set(candidates.map((candidate) => candidate.id));
  const requested = [...new Set(modelIds)].filter((id) => candidateIds.has(id));

  const cards = await collectCards(requested, requirements);
  if (cards.length > 0) return sortCards(cards, requirements).slice(0, MAX_CARDS);

  // Fallback: the model refused or hallucinated — use the real candidates.
  if (!allowFallback) return [];
  const fallbackIds = candidates.map((candidate) => candidate.id);
  const fallbackCards = await collectCards(fallbackIds, requirements);
  const sorted = sortCards(fallbackCards, requirements);

  const withinBudget = sorted.filter((card) => card.withinBudget !== false);
  if (withinBudget.length > 0) return withinBudget.slice(0, MAX_CARDS);
  return sorted.slice(0, MAX_OVER_BUDGET_ALTERNATIVES);
}

async function collectCards(
  ids: readonly string[],
  requirements: CustomerRequirements,
): Promise<PackageRecommendation[]> {
  const cards: PackageRecommendation[] = [];
  for (const id of ids) {
    if (cards.length >= MAX_CARDS) break;
    const card = await buildPackageCard(id, requirements);
    if (card) cards.push(card);
  }
  return cards;
}

/** Within-budget first, then closest to budget, then cheapest per person. */
function sortCards(
  cards: PackageRecommendation[],
  requirements: CustomerRequirements,
): PackageRecommendation[] {
  const budget = requirements.budget;
  return [...cards].sort((a, b) => {
    const aWithin = a.withinBudget === true ? 0 : a.withinBudget === false ? 1 : 2;
    const bWithin = b.withinBudget === true ? 0 : b.withinBudget === false ? 1 : 2;
    if (aWithin !== bWithin) return aWithin - bWithin;
    if (
      budget !== undefined &&
      a.estimatedTotal !== undefined &&
      b.estimatedTotal !== undefined
    ) {
      const aGap = Math.abs(a.estimatedTotal - budget);
      const bGap = Math.abs(b.estimatedTotal - budget);
      if (aGap !== bGap) return aGap - bGap;
    }
    return a.pricePerPerson - b.pricePerPerson;
  });
}

/**
 * Validate the model's menu suggestions against the packages it was given.
 * An item name that does not exist verbatim in one of those packages is
 * dropped — hypothetical dishes can never reach the customer.
 */
export function validateMenuSuggestions(
  suggestions: readonly { itemName: string; packageId: string }[],
  candidates: readonly {
    id: string;
    name: string;
    isAvailable: boolean;
    minGuestCount: number;
    menuItems: readonly { name: string; course: string }[];
  }[],
  requirements: CustomerRequirements,
): MenuSuggestion[] {
  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const validated: MenuSuggestion[] = [];
  const seen = new Set<string>();

  for (const suggestion of suggestions.slice(0, 10)) {
    const candidate = byId.get(suggestion.packageId);
    if (!candidate || !candidate.isAvailable) continue;
    // Menu suggestions follow the same guest-count rule as cards: an item
    // from a package the customer could not book is not offered as included.
    if (
      requirements.guestCount !== undefined &&
      requirements.guestCount < candidate.minGuestCount
    ) {
      continue;
    }

    const wanted = suggestion.itemName.trim().toLowerCase();
    if (!wanted) continue;
    const item = candidate.menuItems.find(
      (entry) => entry.name.trim().toLowerCase() === wanted,
    );
    if (!item) continue;

    const key = `${candidate.id}:${item.name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    validated.push({
      itemName: item.name,
      course: item.course,
      packageId: candidate.id,
      packageName: candidate.name,
    });
  }

  return validated;
}
