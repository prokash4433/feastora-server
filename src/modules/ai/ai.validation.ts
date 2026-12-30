/**
 * Zod schemas for the AI endpoints — request validation at the edge and
 * validation of everything the model returns (FR-090–FR-093, FR-102,
 * api-documentation.md §3.9).
 *
 * Two contracts live here:
 *  - `chatRequestSchema`  what the browser may send (`{ messages, context? }`)
 *  - `modelReplySchema`   what Gemini's structured output must look like.
 *
 * The model schema is deliberately forgiving (`.catch(...)`) so a partially
 * malformed answer degrades into an empty id list instead of a 500 — but a
 * non-string `reply` fails outright, which triggers the plain-text fallback.
 * Neither schema is ever a substitute for MongoDB validation: package ids
 * and prices coming back from the model are re-checked against the database
 * in `recommendation.service.ts`.
 */
import { z } from "zod";
import { sanitizeText } from "./requirements.js";

/** Longest single chat message the endpoint accepts. */
export const MAX_MESSAGE_LENGTH = 4_000;
/** Transcript ceiling — bounds both validation work and the Gemini prompt. */
export const MAX_TRANSCRIPT_LENGTH = 60_000;
/** Most turns the endpoint accepts (client also trims before sending). */
export const MAX_MESSAGES = 60;

const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"], {
    errorMap: () => ({ message: "Message role must be `user` or `assistant`." }),
  }),
  content: z
    .string({ required_error: "Message content is required." })
    .trim()
    .min(1, "Messages cannot be empty.")
    .max(MAX_MESSAGE_LENGTH, `Messages are limited to ${MAX_MESSAGE_LENGTH} characters.`),
});

/**
 * `POST /ai/chat` body. Guests may chat without an account (OPEN-13), so
 * nothing here is identity-related; `context.packageId` is only a hint about
 * which package page the customer has open and is validated as an ObjectId.
 */
export const chatRequestSchema = z
  .object({
    messages: z
      .array(chatMessageSchema)
      .min(1, "At least one message is required.")
      .max(MAX_MESSAGES, `Conversation history is limited to ${MAX_MESSAGES} messages.`),
    context: z
      .object({
        /** The package the customer is currently viewing, if any. */
        packageId: z
          .string()
          .trim()
          .regex(/^[0-9a-fA-F]{24}$/, "Invalid package id.")
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const last = value.messages[value.messages.length - 1];
    if (last && last.role !== "user") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["messages"],
        message: "The last message must come from the customer.",
      });
    }
    const total = value.messages.reduce(
      (sum, message) => sum + message.content.length,
      0,
    );
    if (total > MAX_TRANSCRIPT_LENGTH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["messages"],
        message: "The conversation is too long — please start a new chat.",
      });
    }
  });

export type ChatRequest = z.infer<typeof chatRequestSchema>;

/** Menu suggestion echoed back by the model — validated against MongoDB later. */
const modelMenuSuggestionSchema = z.object({
  itemName: z.string().catch(""),
  packageId: z.string().catch(""),
});

/**
 * Structured output contract for Gemini. Every field degrades to a safe
 * default rather than throwing; `reply` falling back to `""` is what tells
 * `ai.service.ts` to retry once in plain-text mode.
 */
export const modelReplySchema = z.object({
  reply: z
    .string()
    .catch("")
    .transform((value) => sanitizeText(value, MAX_MESSAGE_LENGTH)),
  recommendedPackageIds: z.array(z.string().trim().min(1).max(64)).max(24).catch([]),
  menuSuggestions: z.array(modelMenuSuggestionSchema).max(12).catch([]),
});

export type ModelReply = z.infer<typeof modelReplySchema>;
