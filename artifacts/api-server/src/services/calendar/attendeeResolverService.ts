/**
 * Resolve attendee references (display names, emails, "Mom", "Jack") into
 * usable email addresses + family-member links.
 *
 * Rules:
 *  - If the slot already looks like an email, accept it (basic shape check).
 *  - Otherwise look up `family_members` by case-insensitive name match for
 *    the calling user.
 *  - If a matching family member has no email → return `needs_email` with
 *    the family member's display name so the agent can ask the user.
 */
import { db } from "@workspace/db";
import { familyMembersTable } from "@workspace/db/schema";
import { and, eq, ilike, isNull } from "drizzle-orm";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ResolvedAttendee =
  | {
      kind: "resolved";
      email: string;
      displayName: string | null;
      familyMemberId: string | null;
    }
  | {
      kind: "needs_email";
      displayName: string;
      familyMemberId: string;
    }
  | {
      kind: "unknown";
      input: string;
    };

export async function resolveAttendee(
  userId: string,
  raw: string,
): Promise<ResolvedAttendee> {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "unknown", input: raw };

  if (EMAIL_RE.test(trimmed)) {
    return {
      kind: "resolved",
      email: trimmed.toLowerCase(),
      displayName: null,
      familyMemberId: null,
    };
  }

  const [member] = await db
    .select()
    .from(familyMembersTable)
    .where(
      and(
        eq(familyMembersTable.userId, userId),
        ilike(familyMembersTable.name, trimmed),
        isNull(familyMembersTable.deletedAt),
      ),
    )
    .limit(1);

  if (!member) return { kind: "unknown", input: trimmed };
  if (!member.email) {
    return {
      kind: "needs_email",
      displayName: member.name,
      familyMemberId: member.id,
    };
  }
  return {
    kind: "resolved",
    email: member.email.toLowerCase(),
    displayName: member.name,
    familyMemberId: member.id,
  };
}

export async function resolveAttendees(
  userId: string,
  raws: string[],
): Promise<ResolvedAttendee[]> {
  const out: ResolvedAttendee[] = [];
  for (const r of raws) out.push(await resolveAttendee(userId, r));
  return out;
}

/**
 * Given a single name (e.g. "Jack"), resolve to a family_members.id if any.
 * Used for the `familyMember` slot — we want the link even when the family
 * member has no email and isn't an attendee.
 */
export async function findFamilyMemberByName(
  userId: string,
  name: string,
): Promise<{ id: string; name: string; email: string | null } | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const [member] = await db
    .select({
      id: familyMembersTable.id,
      name: familyMembersTable.name,
      email: familyMembersTable.email,
    })
    .from(familyMembersTable)
    .where(
      and(
        eq(familyMembersTable.userId, userId),
        ilike(familyMembersTable.name, trimmed),
        isNull(familyMembersTable.deletedAt),
      ),
    )
    .limit(1);
  return member ?? null;
}
