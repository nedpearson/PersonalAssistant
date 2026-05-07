import rateLimit, { type RateLimitRequestHandler } from "express-rate-limit";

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
