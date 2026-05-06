import { eq, sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { usersTable, type InsertUser, type User } from "@workspace/db/schema";

export const userService = {
  async findById(id: string): Promise<User | undefined> {
    return db.query.usersTable.findFirst({
      where: eq(usersTable.id, id as `${string}-${string}-${string}-${string}-${string}`),
    });
  },

  async findByEmail(email: string): Promise<User | undefined> {
    return db.query.usersTable.findFirst({
      where: sql`lower(${usersTable.email}) = lower(${email})`,
    });
  },

  async create(data: InsertUser): Promise<User> {
    const [user] = await db.insert(usersTable).values(data).returning();
    return user;
  },

  async update(
    id: string,
    data: Partial<Pick<User, "displayName" | "avatarUrl" | "timezone" | "locale" | "passwordHash">>,
  ): Promise<User | undefined> {
    const [updated] = await db
      .update(usersTable)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(usersTable.id, id as `${string}-${string}-${string}-${string}-${string}`))
      .returning();
    return updated;
  },

  toProfile(user: User) {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName ?? null,
      avatarUrl: user.avatarUrl ?? null,
      timezone: user.timezone,
      locale: user.locale,
      createdAt: user.createdAt.toISOString(),
    };
  },
};
