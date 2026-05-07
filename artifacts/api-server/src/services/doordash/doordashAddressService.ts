/**
 * Delivery address book — CRUD scoped to user. Supports a default address.
 * Saving a new default automatically demotes the previous one.
 */
import { db } from "@workspace/db";
import { doordashDeliveryAddressesTable } from "@workspace/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Source } from "@workspace/db";

export interface AddressInput {
  label?: string | null;
  recipientName?: string | null;
  line1: string;
  line2?: string | null;
  city?: string | null;
  region?: string | null;
  postalCode?: string | null;
  country?: string | null;
  instructions?: string | null;
  isDefault?: boolean;
  latitude?: number | null;
  longitude?: number | null;
}

export async function listAddresses(userId: string) {
  return db
    .select()
    .from(doordashDeliveryAddressesTable)
    .where(
      and(
        eq(doordashDeliveryAddressesTable.userId, userId),
        isNull(doordashDeliveryAddressesTable.deletedAt),
      ),
    )
    .orderBy(desc(doordashDeliveryAddressesTable.isDefault), desc(doordashDeliveryAddressesTable.updatedAt));
}

export async function getAddress(userId: string, addressId: string) {
  const [row] = await db
    .select()
    .from(doordashDeliveryAddressesTable)
    .where(
      and(
        eq(doordashDeliveryAddressesTable.id, addressId),
        eq(doordashDeliveryAddressesTable.userId, userId),
        isNull(doordashDeliveryAddressesTable.deletedAt),
      ),
    );
  return row ?? null;
}

export async function getDefaultAddress(userId: string) {
  const [row] = await db
    .select()
    .from(doordashDeliveryAddressesTable)
    .where(
      and(
        eq(doordashDeliveryAddressesTable.userId, userId),
        eq(doordashDeliveryAddressesTable.isDefault, 1),
        isNull(doordashDeliveryAddressesTable.deletedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function createAddress(
  userId: string,
  input: AddressInput,
  source: Source = "web",
) {
  const isDefault = input.isDefault ? 1 : 0;
  return db.transaction(async (tx) => {
    if (isDefault === 1) {
      await tx
        .update(doordashDeliveryAddressesTable)
        .set({ isDefault: 0, updatedAt: new Date() })
        .where(
          and(
            eq(doordashDeliveryAddressesTable.userId, userId),
            eq(doordashDeliveryAddressesTable.isDefault, 1),
            isNull(doordashDeliveryAddressesTable.deletedAt),
          ),
        );
    }
    const [row] = await tx
      .insert(doordashDeliveryAddressesTable)
      .values({
        userId,
        label: input.label ?? null,
        recipientName: input.recipientName ?? null,
        line1: input.line1,
        line2: input.line2 ?? null,
        city: input.city ?? null,
        region: input.region ?? null,
        postalCode: input.postalCode ?? null,
        country: input.country ?? "US",
        instructions: input.instructions ?? null,
        isDefault,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        source,
      })
      .returning();
    return row;
  });
}

export async function updateAddress(
  userId: string,
  addressId: string,
  patch: Partial<AddressInput>,
) {
  return db.transaction(async (tx) => {
    if (patch.isDefault) {
      await tx
        .update(doordashDeliveryAddressesTable)
        .set({ isDefault: 0, updatedAt: new Date() })
        .where(
          and(
            eq(doordashDeliveryAddressesTable.userId, userId),
            eq(doordashDeliveryAddressesTable.isDefault, 1),
            isNull(doordashDeliveryAddressesTable.deletedAt),
          ),
        );
    }
    const [row] = await tx
      .update(doordashDeliveryAddressesTable)
      .set({
        ...(patch.label !== undefined ? { label: patch.label } : {}),
        ...(patch.recipientName !== undefined ? { recipientName: patch.recipientName } : {}),
        ...(patch.line1 !== undefined ? { line1: patch.line1 } : {}),
        ...(patch.line2 !== undefined ? { line2: patch.line2 } : {}),
        ...(patch.city !== undefined ? { city: patch.city } : {}),
        ...(patch.region !== undefined ? { region: patch.region } : {}),
        ...(patch.postalCode !== undefined ? { postalCode: patch.postalCode } : {}),
        ...(patch.country !== undefined && patch.country !== null ? { country: patch.country } : {}),
        ...(patch.instructions !== undefined ? { instructions: patch.instructions } : {}),
        ...(patch.isDefault !== undefined ? { isDefault: patch.isDefault ? 1 : 0 } : {}),
        ...(patch.latitude !== undefined ? { latitude: patch.latitude } : {}),
        ...(patch.longitude !== undefined ? { longitude: patch.longitude } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(doordashDeliveryAddressesTable.id, addressId),
          eq(doordashDeliveryAddressesTable.userId, userId),
          isNull(doordashDeliveryAddressesTable.deletedAt),
        ),
      )
      .returning();
    return row ?? null;
  });
}

export async function deleteAddress(userId: string, addressId: string) {
  const [row] = await db
    .update(doordashDeliveryAddressesTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(doordashDeliveryAddressesTable.id, addressId),
        eq(doordashDeliveryAddressesTable.userId, userId),
        isNull(doordashDeliveryAddressesTable.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

async function clearDefault(userId: string) {
  await db
    .update(doordashDeliveryAddressesTable)
    .set({ isDefault: 0, updatedAt: new Date() })
    .where(
      and(
        eq(doordashDeliveryAddressesTable.userId, userId),
        eq(doordashDeliveryAddressesTable.isDefault, 1),
        isNull(doordashDeliveryAddressesTable.deletedAt),
      ),
    );
}

/** Format an address into a single-line string suitable for handoff payloads. */
export function formatAddress(addr: {
  line1: string;
  line2?: string | null;
  city?: string | null;
  region?: string | null;
  postalCode?: string | null;
}): string {
  const parts: string[] = [addr.line1];
  if (addr.line2) parts.push(addr.line2);
  const tail = [addr.city, addr.region, addr.postalCode].filter(Boolean).join(" ");
  if (tail) parts.push(tail);
  return parts.join(", ");
}
