import { and, eq, sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { devicesTable, type Device } from "@workspace/db/schema";

interface RegisterDeviceParams {
  userId: string;
  platform: string;
  name?: string;
  fingerprint?: string;
  osVersion?: string;
  appVersion?: string;
  pushToken?: string;
}

export const deviceService = {
  async register(params: RegisterDeviceParams): Promise<Device> {
    const userId = params.userId as `${string}-${string}-${string}-${string}-${string}`;

    // If a fingerprint is provided, try to find an existing device by fingerprint stored in metadata
    if (params.fingerprint) {
      const existing = await db.query.devicesTable.findFirst({
        where: and(
          eq(devicesTable.userId, userId),
          sql`${devicesTable.metadata}->>'fingerprint' = ${params.fingerprint}`,
        ),
      });
      if (existing) {
        const [updated] = await db
          .update(devicesTable)
          .set({
            platform: params.platform,
            name: params.name,
            osVersion: params.osVersion,
            appVersion: params.appVersion,
            pushToken: params.pushToken,
            lastActiveAt: new Date(),
            updatedAt: new Date(),
            metadata: { ...(existing.metadata ?? {}), fingerprint: params.fingerprint },
          })
          .where(eq(devicesTable.id, existing.id))
          .returning();
        return updated;
      }
    }

    const [device] = await db
      .insert(devicesTable)
      .values({
        userId,
        platform: params.platform,
        name: params.name,
        osVersion: params.osVersion,
        appVersion: params.appVersion,
        pushToken: params.pushToken,
        lastActiveAt: new Date(),
        source: params.platform === "web" ? "web" : "mobile",
        metadata: params.fingerprint ? { fingerprint: params.fingerprint } : undefined,
      })
      .returning();
    return device;
  },

  toResponse(device: Device) {
    return {
      id: device.id,
      platform: device.platform,
      name: device.name ?? null,
      createdAt: device.createdAt.toISOString(),
    };
  },
};
