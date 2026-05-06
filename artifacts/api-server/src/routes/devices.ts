import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { deviceService } from "../services/device";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";

const router: IRouter = Router();

const registerDeviceSchema = z.object({
  platform: z.string().min(1),
  name: z.string().optional(),
  fingerprint: z.string().optional(),
  osVersion: z.string().optional(),
  appVersion: z.string().optional(),
  pushToken: z.string().optional(),
});

router.post("/devices/register", requireAuth, async (req, res) => {
  const parsed = registerDeviceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }

  const device = await deviceService.register({
    userId: (req as AuthRequest).userId,
    ...parsed.data,
  });
  res.json(deviceService.toResponse(device));
});

export default router;
