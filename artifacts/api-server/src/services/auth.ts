import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { and, eq, gt, ne } from "drizzle-orm";
import { db } from "@workspace/db";
import { authSessionsTable } from "@workspace/db/schema";
import { encryptionService } from "./encryption";
import { userService } from "./user";
import { auditLogService } from "./auditLog";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error("JWT_SECRET is required");

const ACCESS_TOKEN_TTL = 15 * 60; // 15 min in seconds
const REFRESH_TOKEN_TTL = 7 * 24 * 60 * 60; // 7 days in seconds

type UserId = `${string}-${string}-${string}-${string}-${string}`;

export interface AccessTokenPayload {
  sub: string;
  /** Session this access token is bound to — validated server-side on every request. */
  sessionId: string;
  type: "access";
  iat?: number;
  exp?: number;
}

export interface RefreshTokenPayload {
  sub: string;
  sessionId: string;
  type: "refresh";
  iat?: number;
  exp?: number;
}

export const authService = {
  signAccessToken(userId: string, sessionId: string): string {
    const payload: AccessTokenPayload = { sub: userId, sessionId, type: "access" };
    return jwt.sign(payload, JWT_SECRET!, { expiresIn: ACCESS_TOKEN_TTL });
  },

  verifyAccessToken(token: string): AccessTokenPayload {
    const payload = jwt.verify(token, JWT_SECRET!) as AccessTokenPayload;
    if (payload.type !== "access") throw new Error("Not an access token");
    return payload;
  },

  /**
   * Creates a DB session row and returns signed refresh + access tokens as a
   * matched pair sharing the same sessionId. Callers must use this instead of
   * calling signAccessToken/signRefreshToken independently so the binding is
   * always consistent.
   */
  async createTokenPair(
    userId: string,
    meta: { deviceFingerprint?: string; ip?: string; userAgent?: string },
  ): Promise<{ accessToken: string; refreshToken: string; expiresIn: number; sessionId: string }> {
    const sessionId = crypto.randomUUID();
    const rawToken = crypto.randomBytes(40).toString("hex");
    const tokenHash = encryptionService.hashToken(rawToken);

    await db.insert(authSessionsTable).values({
      id: sessionId as UserId,
      userId: userId as UserId,
      refreshTokenHash: tokenHash,
      deviceFingerprint: meta.deviceFingerprint,
      ip: meta.ip,
      userAgent: meta.userAgent,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL * 1000),
      source: "system",
    });

    const refreshPayload: RefreshTokenPayload = { sub: userId, sessionId, type: "refresh" };
    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken(userId, sessionId),
      Promise.resolve(
        jwt.sign(
          { ...refreshPayload, rawToken } as Record<string, unknown>,
          JWT_SECRET!,
          { expiresIn: REFRESH_TOKEN_TTL },
        ),
      ),
    ]);

    return { accessToken, refreshToken, expiresIn: ACCESS_TOKEN_TTL, sessionId };
  },

  async verifyRefreshToken(
    token: string,
  ): Promise<{ userId: string; sessionId: string }> {
    const payload = jwt.verify(token, JWT_SECRET!) as RefreshTokenPayload & {
      rawToken: string;
    };
    if (payload.type !== "refresh") throw new Error("Not a refresh token");

    const tokenHash = encryptionService.hashToken(payload.rawToken);
    const session = await db.query.authSessionsTable.findFirst({
      where: and(
        eq(authSessionsTable.id, payload.sessionId as UserId),
        eq(authSessionsTable.refreshTokenHash, tokenHash),
        eq(authSessionsTable.status, "active"),
        gt(authSessionsTable.expiresAt, new Date()),
      ),
    });
    if (!session || session.revokedAt) throw new Error("Session not found or revoked");

    return { userId: payload.sub, sessionId: payload.sessionId };
  },

  async revokeSession(sessionId: string): Promise<void> {
    await db
      .update(authSessionsTable)
      .set({ revokedAt: new Date(), status: "cancelled", updatedAt: new Date() })
      .where(eq(authSessionsTable.id, sessionId as UserId));
  },

  async revokeAllUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
    const conditions = [
      eq(authSessionsTable.userId, userId as UserId),
      eq(authSessionsTable.status, "active"),
    ];
    if (exceptSessionId) {
      conditions.push(ne(authSessionsTable.id, exceptSessionId as UserId));
    }
    await db
      .update(authSessionsTable)
      .set({ revokedAt: new Date(), status: "cancelled", updatedAt: new Date() })
      .where(and(...conditions));
  },

  async register(
    email: string,
    password: string,
    displayName: string | undefined,
    meta: { deviceFingerprint?: string; platform?: string; ip?: string; userAgent?: string },
  ) {
    const existing = await userService.findByEmail(email);
    if (existing) {
      const err = new Error("Email already in use") as Error & { status: number };
      err.status = 409;
      throw err;
    }

    const passwordHash = await encryptionService.hashPassword(password);
    const user = await userService.create({
      email: email.toLowerCase().trim(),
      displayName: displayName?.trim() || null,
      passwordHash,
      source: meta.platform === "mobile" ? "mobile" : "web",
    });

    await auditLogService.log({
      userId: user.id,
      action: "auth.register",
      objectType: "user",
      objectId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
      source: meta.platform === "mobile" ? "mobile" : "web",
    });

    const { accessToken, refreshToken } = await this.createTokenPair(user.id, meta);

    return {
      accessToken,
      refreshToken,
      expiresIn: ACCESS_TOKEN_TTL,
      user: userService.toProfile(user),
    };
  },

  async login(
    email: string,
    password: string,
    meta: { deviceFingerprint?: string; platform?: string; ip?: string; userAgent?: string },
  ) {
    const user = await userService.findByEmail(email);
    const valid =
      user && user.passwordHash
        ? await encryptionService.verifyPassword(password, user.passwordHash)
        : false;

    if (!valid || !user) {
      await auditLogService.log({
        action: "auth.login.failed",
        ip: meta.ip,
        userAgent: meta.userAgent,
        source: meta.platform === "mobile" ? "mobile" : "web",
      });
      const err = new Error("Invalid credentials") as Error & { status: number };
      err.status = 401;
      throw err;
    }

    await auditLogService.log({
      userId: user.id,
      action: "auth.login",
      objectType: "user",
      objectId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
      source: meta.platform === "mobile" ? "mobile" : "web",
    });

    const { accessToken, refreshToken } = await this.createTokenPair(user.id, meta);

    return {
      accessToken,
      refreshToken,
      expiresIn: ACCESS_TOKEN_TTL,
      user: userService.toProfile(user),
    };
  },

  async refresh(
    refreshToken: string,
    meta: { ip?: string; userAgent?: string },
  ) {
    // Decode and verify JWT signature + expiry first
    const payload = jwt.verify(refreshToken, JWT_SECRET!) as RefreshTokenPayload & {
      rawToken: string;
    };
    if (payload.type !== "refresh") throw new Error("Not a refresh token");

    const tokenHash = encryptionService.hashToken(payload.rawToken);

    // Atomically claim (revoke) the session in a single UPDATE...RETURNING.
    // The WHERE guard on status='active' means only one concurrent request can
    // succeed — the second will find the row already cancelled and get back an
    // empty array, eliminating the TOCTOU race in verify-then-revoke.
    const claimed = await db
      .update(authSessionsTable)
      .set({ revokedAt: new Date(), status: "cancelled", updatedAt: new Date() })
      .where(
        and(
          eq(authSessionsTable.id, payload.sessionId as UserId),
          eq(authSessionsTable.refreshTokenHash, tokenHash),
          eq(authSessionsTable.status, "active"),
          gt(authSessionsTable.expiresAt, new Date()),
        ),
      )
      .returning({ userId: authSessionsTable.userId });

    if (claimed.length === 0) {
      throw Object.assign(new Error("Session not found, expired, or already used"), { status: 401 });
    }

    // Use the userId from the DB claim result as the authoritative identity —
    // do not trust payload.sub beyond what the signature already guarantees.
    const userId = claimed[0].userId;
    const user = await userService.findById(userId);
    if (!user) throw Object.assign(new Error("User not found"), { status: 401 });

    const { accessToken: newAccess, refreshToken: newRefresh } = await this.createTokenPair(userId, meta);

    return {
      accessToken: newAccess,
      refreshToken: newRefresh,
      expiresIn: ACCESS_TOKEN_TTL,
      user: userService.toProfile(user),
    };
  },

  async logout(sessionId: string, userId: string, meta: { ip?: string; userAgent?: string }) {
    await this.revokeSession(sessionId);
    await auditLogService.log({
      userId,
      action: "auth.logout",
      ip: meta.ip,
      userAgent: meta.userAgent,
      source: "system",
    });
  },
};
