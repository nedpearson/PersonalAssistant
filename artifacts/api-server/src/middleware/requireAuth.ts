import type { Request, Response, NextFunction } from "express";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@workspace/db";
import { authSessionsTable } from "@workspace/db/schema";
import { authService } from "../services/auth";

export interface AuthRequest extends Request {
  userId: string;
  sessionId: string;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized", message: "Missing bearer token" });
    return;
  }

  try {
    const token = header.slice(7);
    const payload = authService.verifyAccessToken(token);

    // Validate that the session the access token is bound to is still active,
    // belongs to the claimed user, and has not expired. This enforces immediate
    // revocation after a password change or logout even within the access
    // token's 15-minute window, and prevents cross-user session confusion.
    const session = await db.query.authSessionsTable.findFirst({
      where: and(
        eq(
          authSessionsTable.id,
          payload.sessionId as `${string}-${string}-${string}-${string}-${string}`,
        ),
        eq(
          authSessionsTable.userId,
          payload.sub as `${string}-${string}-${string}-${string}-${string}`,
        ),
        eq(authSessionsTable.status, "active"),
        gt(authSessionsTable.expiresAt, new Date()),
      ),
      columns: { id: true },
    });

    if (!session) {
      res.status(401).json({ error: "Unauthorized", message: "Session revoked or expired" });
      return;
    }

    (req as AuthRequest).userId = payload.sub;
    (req as AuthRequest).sessionId = payload.sessionId;
    next();
  } catch {
    res.status(401).json({ error: "Unauthorized", message: "Invalid or expired token" });
  }
}
