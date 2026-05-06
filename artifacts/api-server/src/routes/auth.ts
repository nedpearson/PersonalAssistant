import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { authService } from "../services/auth";
import { userService } from "../services/user";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";

const router: IRouter = Router();

const registerSchema = z.object({
  email: z.email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  displayName: z.string().optional(),
  deviceFingerprint: z.string().optional(),
  platform: z.string().optional(),
});

const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
  deviceFingerprint: z.string().optional(),
  platform: z.string().optional(),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

const logoutSchema = z.object({
  refreshToken: z.string().min(1),
});

function getMeta(req: import("express").Request) {
  return {
    ip: (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || "",
    userAgent: req.headers["user-agent"] || "",
  };
}

router.post("/auth/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({
      error: "ValidationError",
      message: z.prettifyError(parsed.error),
    });
    return;
  }
  const { email, password, displayName, deviceFingerprint, platform } = parsed.data;

  try {
    const result = await authService.register(email, password, displayName, {
      deviceFingerprint,
      platform,
      ...getMeta(req),
    });
    res.status(201).json(result);
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: e.constructor.name, message: e.message });
  }
});

router.post("/auth/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({
      error: "ValidationError",
      message: z.prettifyError(parsed.error),
    });
    return;
  }
  const { email, password, deviceFingerprint, platform } = parsed.data;

  try {
    const result = await authService.login(email, password, {
      deviceFingerprint,
      platform,
      ...getMeta(req),
    });
    res.json(result);
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: e.constructor.name, message: e.message });
  }
});

router.post("/auth/refresh", async (req, res) => {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: "refreshToken required" });
    return;
  }

  try {
    const result = await authService.refresh(parsed.data.refreshToken, getMeta(req));
    res.json(result);
  } catch {
    res.status(401).json({ error: "Unauthorized", message: "Invalid or expired refresh token" });
  }
});

router.post("/auth/logout", requireAuth, async (req, res) => {
  const parsed = logoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: "refreshToken required" });
    return;
  }

  try {
    const { sessionId } = await authService.verifyRefreshToken(parsed.data.refreshToken);
    await authService.logout(sessionId, (req as AuthRequest).userId, getMeta(req));
  } catch {
    // best-effort logout — always succeed from client perspective
  }
  res.status(204).send();
});

router.get("/auth/me", requireAuth, async (req, res) => {
  const user = await userService.findById((req as AuthRequest).userId);
  if (!user) {
    res.status(401).json({ error: "Unauthorized", message: "User not found" });
    return;
  }
  res.json(userService.toProfile(user));
});

export default router;
