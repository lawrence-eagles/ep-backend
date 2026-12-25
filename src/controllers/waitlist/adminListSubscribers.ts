import type { Request, Response } from "express";
import { z } from "zod";
import { and, desc, eq, ilike, lt, or, sql, type SQL } from "drizzle-orm";

import { db } from "../../db";
import { waitlistSubscribers } from "../../db/schema";

import { logWaitlistError } from "./waitlistController";

// ─────────────────────────────────────────────
// 🛠️ ADMIN ENDPOINTS
// ─────────────────────────────────────────────

const adminListSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),

  status: z
    .enum(["pending", "confirmed", "unsubscribed", "bounced"])
    .optional(),

  search: z.string().trim().max(254).optional(),

  cursor: z.string().max(512).optional(),
});

const cursorPayloadSchema = z.object({
  createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/),
  id: z.uuid(),
});

type SubscriberCursor = z.infer<typeof cursorPayloadSchema>;

// ─────────────────────────────────────────────
// 🔐 CURSOR HELPERS
// ─────────────────────────────────────────────

function isValidTimestamp(value: string): boolean {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d{6})Z$/.exec(value);

  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  // Validate calendar date, including leap years.
  if (month < 1 || month > 12) {
    return false;
  }

  const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

  const daysInMonth = [
    31,
    isLeapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];

  if (day < 1 || day > daysInMonth[month - 1]) {
    return false;
  }

  // Validate time components.
  if (hour > 23 || minute > 59 || second > 59) {
    return false;
  }

  return true;
}

function encodeCursor(cursor: SubscriberCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeCursor(cursor: string): SubscriberCursor | null {
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");

    // Reject malformed or non-canonical Base64URL input.
    if (Buffer.from(decoded, "utf8").toString("base64url") !== cursor) {
      return null;
    }

    const parsed = JSON.parse(decoded);
    const result = cursorPayloadSchema.safeParse(parsed);

    if (!result.success) {
      return null;
    }

    // Validate calendar and time components without Date normalization.
    if (!isValidTimestamp(result.data.createdAt)) {
      return null;
    }

    // Preserve the original six-digit microsecond timestamp.
    return result.data;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────
// 📋 LIST SUBSCRIBERS
// ─────────────────────────────────────────────

export async function adminListSubscribers(req: Request, res: Response) {
  const parsed = adminListSchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid query parameters.",
    });
  }

  const { limit, status, search, cursor: rawCursor } = parsed.data;

  // Validate cursor.
  let cursor: SubscriberCursor | null = null;

  if (rawCursor) {
    cursor = decodeCursor(rawCursor);

    if (!cursor) {
      return res.status(400).json({
        error: "Invalid pagination cursor.",
      });
    }
  }

  const filters: SQL[] = [];

  // Status filter.
  if (status) {
    filters.push(eq(waitlistSubscribers.status, status));
  }

  // Email search.
  if (search) {
    const escaped = search.replace(/[\\%_]/g, "\\$&");

    filters.push(ilike(waitlistSubscribers.email, `%${escaped}%`));
  }

  // Composite cursor pagination.
  //
  // Results are ordered by:
  // 1. createdAt DESC
  // 2. id DESC
  //
  // Preserve the full PostgreSQL timestamp precision (microseconds)
  // when comparing against the cursor.
  if (cursor) {
    filters.push(
      or(
        lt(
          waitlistSubscribers.createdAt,
          sql`(${cursor.createdAt}::timestamptz)`,
        ),
        and(
          eq(
            waitlistSubscribers.createdAt,
            sql`(${cursor.createdAt}::timestamptz)`,
          ),
          lt(waitlistSubscribers.id, cursor.id),
        ),
      )!,
    );
  }

  const where = filters.length ? and(...filters) : undefined;

  try {
    // Fetch one extra record to determine whether another page exists.
    // Return createdAt as text with six fractional digits to preserve
    // PostgreSQL microsecond precision.
    const subscribers = await db
      .select({
        id: waitlistSubscribers.id,
        email: waitlistSubscribers.email,
        status: waitlistSubscribers.status,
        source: waitlistSubscribers.source,
        consentAt: waitlistSubscribers.consentAt,
        confirmedAt: waitlistSubscribers.confirmedAt,
        unsubscribedAt: waitlistSubscribers.unsubscribedAt,
        createdAt: sql<string>`to_char(
          ${waitlistSubscribers.createdAt} AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
        )`.as("created_at"),
      })
      .from(waitlistSubscribers)
      .where(where)
      .orderBy(
        desc(waitlistSubscribers.createdAt),
        desc(waitlistSubscribers.id),
      )
      .limit(limit + 1);

    const hasMore = subscribers.length > limit;

    // Remove the extra record used to determine hasMore.
    const data = hasMore ? subscribers.slice(0, limit) : subscribers;

    // Generate the next cursor from the last returned record.
    // createdAt is already a full-precision timestamp string.
    const lastSubscriber = data[data.length - 1];

    const nextCursor =
      hasMore && lastSubscriber
        ? encodeCursor({
            createdAt: lastSubscriber.createdAt,
            id: lastSubscriber.id,
          })
        : null;

    return res.status(200).json({
      data,
      pagination: {
        limit,
        hasMore,
        nextCursor,
      },
    });
  } catch (error) {
    logWaitlistError("admin_list_subscribers", error);

    return res.status(500).json({
      error: "Unable to load subscribers.",
    });
  }
}
