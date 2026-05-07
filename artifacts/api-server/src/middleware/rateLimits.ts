import rateLimit, { ipKeyGenerator, type RateLimitRequestHandler } from "express-rate-limit";
import type { Request } from "express";
import type { AuthRequest } from "./requireAuth";

export const authRateLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: "TooManyRequests",
    message: "Too many authentication attempts. Please try again in a minute.",
  },
});

/**
 * Rate limiter for public external voice webhook endpoints.
 *
 * These endpoints are unauthenticated by design (the HMAC signature IS the
 * auth). Without a cap, a flood of requests with random tokens would write
 * a DB row per request and exhaust storage. 60 req/min per IP is generous
 * for legitimate automation (Google Home, IFTTT, Zapier) while bounding
 * the cost of unauthenticated abuse to a manageable level.
 */
export const webhookRateLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: "TooManyRequests",
    message: "Too many webhook requests. Please try again in a minute.",
  },
});

export const chatRateLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req: Request) => (req as AuthRequest).userId ?? ipKeyGenerator(req.ip ?? "unknown"),
  message: {
    error: "TooManyRequests",
    message: "Too many chat requests. Please wait a moment before sending more messages.",
  },
});
