import type { Request, Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "../../db";

// -----------------------------------------------------------------------------
// Validation schemas
// -----------------------------------------------------------------------------

const cursorSchema = z.object({
  createdAt: z.iso.datetime(),
  id: z.uuid(),
});

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),

  search: z.string().trim().max(256).optional(),

  actionType: z.string().trim().min(1).max(100).optional(),

  targetType: z.string().trim().min(1).max(100).optional(),

  moderatorId: z.string().trim().min(1).max(256).optional(),

  commentId: z.uuid().optional(),

  reportId: z.uuid().optional(),

  cursor: z.string().max(1024).optional(),
});

type ModerationCursor = z.infer<typeof cursorSchema>;

// -----------------------------------------------------------------------------
// Cursor helpers
// -----------------------------------------------------------------------------

function encodeCursor(cursor: ModerationCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeCursor(cursor: string): ModerationCursor | null {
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

export async function fetchModerationHistoryController(
  req: Request,
  res: Response,
): Promise<Response> {
  if (!req.user?.id) {
    return res.status(401).json({
      error: "Authentication required",
    });
  }

  // ---------------------------------------------------------------------------
  // Validate query parameters
  // ---------------------------------------------------------------------------

  const parsedQuery = querySchema.safeParse(req.query);

  if (!parsedQuery.success) {
    return res.status(400).json({
      error: "Invalid query parameters",
      details: z.treeifyError(parsedQuery.error),
    });
  }

  const {
    limit,
    search,
    actionType,
    targetType,
    moderatorId,
    commentId,
    reportId,
    cursor: rawCursor,
  } = parsedQuery.data;

  // ---------------------------------------------------------------------------
  // Decode and validate cursor
  // ---------------------------------------------------------------------------

  let cursor: ModerationCursor | null = null;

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
    // Build dynamic SQL conditions
    // -------------------------------------------------------------------------

    const conditions = [sql`TRUE`];

    // Search moderator, action, target, and reason.
    if (search) {
      const searchPattern = `%${search}%`;

      conditions.push(sql`
        (
          moderator.name ILIKE ${searchPattern}
          OR moderator.email ILIKE ${searchPattern}
          OR moderator.id ILIKE ${searchPattern}
          OR ma.action_type ILIKE ${searchPattern}
          OR ma.target_type ILIKE ${searchPattern}
          OR ma.target_id ILIKE ${searchPattern}
          OR ma.reason ILIKE ${searchPattern}
          OR ma.comment_id::text ILIKE ${searchPattern}
          OR ma.report_id::text ILIKE ${searchPattern}
        )
      `);
    }

    // Filter by moderation action.
    if (actionType) {
      conditions.push(sql`
        ma.action_type = ${actionType}
      `);
    }

    // Filter by target type.
    if (targetType) {
      conditions.push(sql`
        ma.target_type = ${targetType}
      `);
    }

    // Filter by moderator.
    if (moderatorId) {
      conditions.push(sql`
        ma.moderator_id = ${moderatorId}
      `);
    }

    // Filter by comment.
    if (commentId) {
      conditions.push(sql`
        ma.comment_id = ${commentId}::uuid
      `);
    }

    // Filter by report.
    if (reportId) {
      conditions.push(sql`
        ma.report_id = ${reportId}::uuid
      `);
    }

    // -------------------------------------------------------------------------
    // Cursor condition
    //
    // Results are ordered by:
    // 1. created_at DESC
    // 2. id DESC
    //
    // The compound cursor prevents duplicate or skipped records when multiple
    // moderation actions have identical timestamps.
    // -------------------------------------------------------------------------

    if (cursor) {
      conditions.push(sql`
        (
          ma.created_at,
          ma.id
        ) < (
          ${cursor.createdAt}::timestamptz,
          ${cursor.id}::uuid
        )
      `);
    }

    const whereCondition = sql.join(conditions, sql` AND `);

    // -------------------------------------------------------------------------
    // Fetch moderation history
    //
    // Fetch limit + 1 records to determine whether another page exists.
    //
    // Normalize created_at to UTC and preserve all six fractional-second
    // digits. Return it as a string to avoid JavaScript Date precision loss.
    // -------------------------------------------------------------------------

    const historyResult = await db.execute<{
      id: string;
      moderator_id: string | null;
      moderator_name: string | null;
      moderator_email: string | null;
      moderator_image: string | null;
      action_type: string;
      target_type: string;
      target_id: string;
      comment_id: string | null;
      report_id: string | null;
      reason: string;
      metadata: Record<string, unknown>;
      created_at: string;
    }>(sql`
      SELECT
        ma.id,

        ma.moderator_id,

        moderator.name AS moderator_name,

        moderator.email AS moderator_email,

        moderator.image AS moderator_image,

        ma.action_type,

        ma.target_type,

        ma.target_id,

        ma.comment_id,

        ma.report_id,

        ma.reason,

        ma.metadata,

        to_char(
          ma.created_at AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
        ) AS created_at

      FROM moderation_actions ma

      LEFT JOIN "user" moderator
        ON moderator.id = ma.moderator_id

      WHERE ${whereCondition}

      ORDER BY
        ma.created_at DESC,
        ma.id DESC

      LIMIT ${limit + 1}
    `);

    // -------------------------------------------------------------------------
    // Determine pagination state
    // -------------------------------------------------------------------------

    const hasMore = historyResult.rows.length > limit;

    // Remove the additional record used to determine hasMore.
    const actions = hasMore
      ? historyResult.rows.slice(0, limit)
      : historyResult.rows;

    // -------------------------------------------------------------------------
    // Generate next cursor
    // -------------------------------------------------------------------------

    const lastAction = actions[actions.length - 1];

    const nextCursor =
      hasMore && lastAction
        ? encodeCursor({
            createdAt: lastAction.created_at,
            id: lastAction.id,
          })
        : null;

    // -------------------------------------------------------------------------
    // Response
    // -------------------------------------------------------------------------

    return res.status(200).json({
      actions: actions.map((row) => ({
        id: row.id,

        moderator: row.moderator_id
          ? {
              id: row.moderator_id,
              name: row.moderator_name,
              email: row.moderator_email,
              image: row.moderator_image,
            }
          : null,

        actionType: row.action_type,

        target: {
          type: row.target_type,
          id: row.target_id,
        },

        commentId: row.comment_id,

        reportId: row.report_id,

        reason: row.reason,

        metadata: row.metadata,

        createdAt: row.created_at,
      })),

      pagination: {
        limit,
        nextCursor,
        hasMore,
      },
    });
  } catch (error) {
    console.error("fetchModerationHistoryController error:", error);

    return res.status(500).json({
      error: "Failed to fetch moderation history",
    });
  }
}
