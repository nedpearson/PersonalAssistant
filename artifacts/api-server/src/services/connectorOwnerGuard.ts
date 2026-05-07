/**
 * Replit Google connectors (google-mail, google-calendar) are
 * deployment-scoped — they are bound to a single Google account for the
 * entire server. Any authenticated user who can reach a connector-touching
 * service function would be operating on that shared Google identity, not
 * their own.
 *
 * This module provides a single, centralized ownership check that must be
 * called by every service function that makes a real Google API call.
 * Guarding here (rather than only at the HTTP route layer) means the
 * constraint is enforced even through voice, webhook, and any future
 * internal caller that bypasses the route middleware.
 *
 * Configuration: set GOOGLE_CONNECTOR_OWNER_USER_ID to the LifeFlow UUID
 * of the user whose Google account is connected to the deployment.
 */

export class ConnectorAccessDeniedError extends Error {
  readonly code = "ConnectorAccessDenied";
  readonly httpStatus: number;

  constructor(message: string, httpStatus = 403) {
    super(message);
    this.name = "ConnectorAccessDeniedError";
    this.httpStatus = httpStatus;
  }
}

/**
 * Throws ConnectorAccessDeniedError (403) if userId is not the designated
 * connector owner, or (503) if the owner is not configured at all.
 *
 * Call this at the top of any service function that proxies to a Google
 * connector (google-mail or google-calendar).
 */
export function assertConnectorOwner(userId: string): void {
  const ownerId = process.env.GOOGLE_CONNECTOR_OWNER_USER_ID;

  if (!ownerId) {
    throw new ConnectorAccessDeniedError(
      "Google connector owner is not configured. " +
        "Set GOOGLE_CONNECTOR_OWNER_USER_ID to enable Google sync features.",
      503,
    );
  }

  if (userId !== ownerId) {
    throw new ConnectorAccessDeniedError(
      "Google connector operations are restricted to the account owner. " +
        "This deployment's Google Calendar and Gmail connector is bound to a " +
        "single Google account and cannot be accessed by other users.",
      403,
    );
  }
}
