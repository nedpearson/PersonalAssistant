import type { Response, NextFunction } from "express";
import type { AuthRequest } from "./requireAuth";
import { assertConnectorOwner, ConnectorAccessDeniedError } from "../services/connectorOwnerGuard";

/**
 * Express middleware that enforces Google connector tenant isolation on HTTP
 * routes. Delegates to `assertConnectorOwner` (the canonical service-layer
 * check) so the guard logic stays in one place.
 *
 * Apply after `requireAuth` on any route that calls through to a Google
 * connector (google-mail or google-calendar). Routes that only read from the
 * local DB (already scoped by userId) do NOT need this guard.
 */
export function requireConnectorOwner(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  try {
    assertConnectorOwner(req.userId);
    next();
  } catch (err) {
    if (err instanceof ConnectorAccessDeniedError) {
      res.status(err.httpStatus).json({
        error: "ConnectorAccessDenied",
        message: err.message,
      });
      return;
    }
    res.status(500).json({ error: "InternalError", message: "Connector access check failed." });
  }
}
