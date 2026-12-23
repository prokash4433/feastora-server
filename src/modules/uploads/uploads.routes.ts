import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/authenticate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { sendSuccess } from "../../utils/api-response.js";
import { AppError } from "../../utils/app-error.js";

const ALLOWED_MIME_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const MAX_BYTES = 5 * 1024 * 1024; // 5MB

const uploadImageSchema = z.object({
  data: z.string().min(1, "Image data is required"),
  mimeType: z.string().optional(),
  fileName: z.string().optional(),
});

const uploadImageHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();

  const { data, mimeType: rawMime } = uploadImageSchema.parse(req.body);

  let mimeType = rawMime?.toLowerCase().trim();
  let base64Payload = data.trim();

  const dataUrlMatch = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(base64Payload);
  if (dataUrlMatch && dataUrlMatch[1] && dataUrlMatch[2]) {
    mimeType = dataUrlMatch[1].toLowerCase();
    base64Payload = dataUrlMatch[2];
  }

  const ext = mimeType ? ALLOWED_MIME_TYPES[mimeType] : undefined;
  if (!ext) {
    throw AppError.badRequest(
      "Unsupported image format. Allowed: JPEG, PNG, WebP, GIF.",
      "INVALID_IMAGE_TYPE",
    );
  }

  const buffer = Buffer.from(base64Payload, "base64");
  if (buffer.length === 0) {
    throw AppError.badRequest("Empty image payload.", "EMPTY_IMAGE");
  }
  if (buffer.length > MAX_BYTES) {
    throw AppError.badRequest("Image size must be 5MB or less.", "IMAGE_TOO_LARGE");
  }

  const uploadsDir = path.resolve(process.cwd(), "uploads");
  await mkdir(uploadsDir, { recursive: true });

  const fileName = `${randomUUID()}.${ext}`;
  const filePath = path.join(uploadsDir, fileName);
  await writeFile(filePath, buffer);

  const url = `/uploads/${fileName}`;
  sendSuccess(res, { url, fileName, size: buffer.length }, "Image uploaded.", 201);
});

export const uploadsRouter: Router = Router();
uploadsRouter.post("/uploads/image", requireAuth, uploadImageHandler);
