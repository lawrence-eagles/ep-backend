import type { Request, Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "../../db";

// -----------------------------------------------------------------------------
// Validation schemas
// -----------------------------------------------------------------------------

const cursorSchema = z.object({
  bannedAt: z.iso.datetime(),
  userId: z.string().min(1).max(256),
});

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(256).optional(),
  cursor: z.string().max(1024).optional(),
});

type BanCursor = z.infer<typeof cursorSchema>;

// -----------------------------------------------------------------------------
// Cursor helpers
// -----------------------------------------------------------------------------

function encodeCursor(cursor: BanCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeCursor(cursor: string): BanCursor | null {
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");

    const parsed = JSON.parse(decoded);

    const result = cursorSchema.safeParse(parsed);

    if (!result.success) {
      return null;
    }

    return result.data;
  } catch {
    return null;
  }
}

// -----------------------------------------------------------------------------
// Controller
// -----------------------------------------------------------------------------

export async function fetchBannedUsersController(
  req: Request,
  res: Response,
): Promise<Response> {
  if (!req.user?.id) {
    return res.status(401).json({
      error: "Authentication required",
    });
  }

  const parsedQuery = querySchema.safeParse(req.query);

  if (!parsedQuery.success) {
    return res.status(400).json({
      error: "Invalid query parameters",
      details: z.treeifyError(parsedQuery.error),
    });
  }

  const { limit, search, cursor: rawCursor } = parsedQuery.data;

  // ---------------------------------------------------------------------------
  // Decode and validate cursor
  // ---------------------------------------------------------------------------

  let cursor: BanCursor | null = null;

  if (rawCursor) {
    cursor = decodeCursor(rawCursor);

    if (!cursor) {
      return res.status(400).json({
        error: "Invalid pagination cursor",
      });
    }
  }

  try {
    // -------------------------------------------------------------------------
    // Search condition
    // -------------------------------------------------------------------------

    const searchCondition = search
      ? sql`
          AND (
            u.name ILIKE ${`%${search}%`}
            OR u.email ILIKE ${`%${search}%`}
            OR u.id ILIKE ${`%${search}%`}
          )
        `
      : sql``;

    // -------------------------------------------------------------------------
    // Cursor condition
    //
    // Results are ordered by:
    // 1. banned_at DESC
    // 2. user_id DESC
    //
    // The compound cursor prevents duplicate or skipped records when
    // multiple users have identical banned_at timestamps.
    //
    // The timestamp is bound directly as timestamptz.
    // No JavaScript Date conversion is performed.
    // -------------------------------------------------------------------------

    const cursorCondition = cursor
      ? sql`
          AND (
            b.banned_at,
            b.user_id
          ) < (
            ${cursor.bannedAt}::timestamptz,
            ${cursor.userId}
          )
        `
      : sql``;

    // -------------------------------------------------------------------------
    // Fetch one additional record to determine whether another page exists.
    //
    // Normalize banned_at to UTC using PostgreSQL.
    //
    // US preserves all six fractional-second digits.
    // The trailing Z ensures compatibility with z.iso.datetime().
    //
    // The returned value is a string, not a JavaScript Date.
    // -------------------------------------------------------------------------

    const usersResult = await db.execute<{
      user_id: string;
      name: string;
      email: string;
      image: string | null;
      banned_by: string | null;
      moderator_name: string | null;
      reason: string;
      banned_at: string;
      expires_at: string | null;
    }>(sql`
      SELECT
        u.id AS user_id,
        u.name,
        u.email,
        u.image,
        b.banned_by,
        moderator.name AS moderator_name,
        b.reason,

        to_char(
          b.banned_at AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
        ) AS banned_at,

        b.expires_at

      FROM user_comment_bans b

      INNER JOIN "user" u
        ON u.id = b.user_id

      LEFT JOIN "user" moderator
        ON moderator.id = b.banned_by

      WHERE (
        b.expires_at IS NULL
        OR b.expires_at > NOW()
      )

      ${searchCondition}

      ${cursorCondition}

      ORDER BY
        b.banned_at DESC,
        b.user_id DESC

      LIMIT ${limit + 1}
    `);

    // -------------------------------------------------------------------------
    // Determine pagination state
    // -------------------------------------------------------------------------

    const hasMore = usersResult.rows.length > limit;

    // Remove the additional record used to determine hasMore.
    const users = hasMore ? usersResult.rows.slice(0, limit) : usersResult.rows;

    // -------------------------------------------------------------------------
    // Generate next cursor from the last returned record.
    //
    // banned_at is already a normalized UTC ISO timestamp string.
    // Do not convert it through Date because that would lose precision.
    // -------------------------------------------------------------------------

    const lastUser = users[users.length - 1];

    const nextCursor =
      hasMore && lastUser
        ? encodeCursor({
            bannedAt: lastUser.banned_at,
            userId: lastUser.user_id,
          })
        : null;

    // -------------------------------------------------------------------------
    // Response
    // -------------------------------------------------------------------------

    return res.status(200).json({
      users: users.map((row) => ({
        userId: row.user_id,
        name: row.name,
        email: row.email,
        image: row.image,
        bannedBy: row.banned_by,
        moderatorName: row.moderator_name,
        reason: row.reason,
        bannedAt: row.banned_at,
        expiresAt: row.expires_at,
      })),

      pagination: {
        limit,
        nextCursor,
        hasMore,
      },
    });
  } catch (error) {
    console.error("fetchBannedUsersController error:", error);

    return res.status(500).json({
      error: "Failed to fetch banned users",
    });
  }
}
