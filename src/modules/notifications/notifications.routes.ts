import { Router, type Request, type Response } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { sendSuccess } from "../../utils/api-response.js";
import * as repo from "./notifications.repository.js";

export const notificationsRouter: Router = Router();

notificationsRouter.use("/notifications", requireAuth);

notificationsRouter.get("/notifications", async (req: Request, res: Response) => {
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const data = await repo.listNotificationsForUser(req.user!.id, limit);
  sendSuccess(res, { message: "Notifications", data });
});

notificationsRouter.patch("/notifications/read-all", async (req: Request, res: Response) => {
  await repo.markAllNotificationsAsRead(req.user!.id);
  sendSuccess(res, { message: "All notifications marked as read", data: { ok: true } });
});

notificationsRouter.patch("/notifications/:id/read", async (req: Request, res: Response) => {
  const raw = req.params.id;
  const id = Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
  await repo.markNotificationAsRead(req.user!.id, id);
  sendSuccess(res, { message: "Notification marked as read", data: { ok: true } });
});
