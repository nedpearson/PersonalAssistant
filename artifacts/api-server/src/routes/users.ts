import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { userService } from "../services/user";
import { encryptionService } from "../services/encryption";
import { authService } from "../services/auth";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import { disconnectAllForUser } from "../services/integrations/googleHomeIntegrationService";

const router: IRouter = Router();

const updateProfileSchema = z.object({
  displayName: z.string().optional(),
  timezone: z.string().optional(),
  locale: z.string().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, "New password must be at least 8 characters"),
});

router.patch("/users/me", requireAuth, async (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }

  const updated = await userService.update(
    (req as AuthRequest).userId,
    parsed.data,
  );
  if (!updated) {
    res.status(404).json({ error: "NotFound", message: "User not found" });
    return;
  }
  res.json(userService.toProfile(updated));
});

router.patch("/users/me/password", requireAuth, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }

  const user = await userService.findById((req as AuthRequest).userId);
  if (!user) {
    res.status(401).json({ error: "Unauthorized", message: "User not found" });
    return;
  }

  const valid = user.passwordHash
    ? await encryptionService.verifyPassword(parsed.data.currentPassword, user.passwordHash)
    : false;

  if (!valid) {
    res.status(400).json({ error: "BadRequest", message: "Current password is incorrect" });
    return;
  }

  const passwordHash = await encryptionService.hashPassword(parsed.data.newPassword);
  await userService.update(user.id, { passwordHash });
  // Revoke all existing sessions so any attacker holding a stolen token is
  // immediately evicted when the real user changes their password.
  await authService.revokeAllUserSessions(user.id);
  // Disconnect all external voice integrations (Google Home, IFTTT, Zapier) so
  // a stolen bearer token cannot be converted into a persistent webhook backdoor
  // that survives session revocation. The attacker's minted integration row is
  // severed here; the real user can re-link from scratch if needed.
  await disconnectAllForUser(user.id);
  res.status(204).send();
});

export default router;
