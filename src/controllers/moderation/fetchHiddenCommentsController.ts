import type { Request, Response } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db";
import { comments, userHiddenComments, user } from "../../db/schema";

// ─────────────────────────────────────────────
// VALIDATION
// ─────────────────────────────────────────────

const querySchema = z.object({
  // An omitted cursor means the first page.
  // An explicitly empty cursor is invalid.
  cursor: z.string().min(1).optional(),

  limit: z.coerce.number().int().min(1).max(50).default(10),
});

// Cursor timestamps are generated in UTC with six
// fractional digits to preserve PostgreSQL microseconds.
const cursorTimestampSchema = z.iso.datetime({ offset: true }).refine(
  (value) => {
    // Only accept canonical UTC timestamps.
    // This prevents timezone normalization from changing
    // the supported year boundary.
    if (!value.endsWith("Z")) {
      return false;
    }

    const year = Number(value.slice(0, 4));

    if (year < 1 || year > 9999) {
      return false;
    }

    // Validate that JavaScript can parse the timestamp
    // and that its normalized UTC year remains supported.
    const date = new Date(value);

    return (
      Number.isFinite(date.getTime()) &&
      date.getUTCFullYear() >= 1 &&
      date.getUTCFullYear() <= 9999
    );
  },
  {
    message: "Invalid or unsupported cursor timestamp",
  },
);

const cursorSchema = z.object({
  createdAt: cursorTimestampSchema,
  commentId: z.uuid(),
});

function getUserId(req: Request): string | null {
  return req.user?.id ?? null;
}

// ─────────────────────────────────────────────
// GET ALL HIDDEN COMMENTS
// GET /api/v1/comments/hidden
// ─────────────────────────────────────────────

export const getHiddenCommentsController = async (
  req: Request,
  res: Response,
) => {
  try {
    // ─────────────────────────────────────────
    // AUTHENTICATION
    // ─────────────────────────────────────────

    const userId = getUserId(req);

    if (!userId) {
      return res.status(401).json({
        error: "Unauthorized user",
      });
    }

    // ─────────────────────────────────────────
    // VALIDATE QUERY PARAMETERS
    // ─────────────────────────────────────────

    const parsedQuery = querySchema.safeParse(req.query);

    if (!parsedQuery.success) {
      return res.status(400).json({
        error: "Invalid pagination parameters",
        details: parsedQuery.error.flatten(),
      });
    }

    const { cursor, limit } = parsedQuery.data;

    // ─────────────────────────────────────────
    // DECODE AND VALIDATE CURSOR
    // ─────────────────────────────────────────

    let decodedCursor:
      | {
          createdAt: string;
          commentId: string;
        }
      | undefined;

    // Only an omitted cursor represents the first page.
    // An empty cursor has already been rejected by Zod.
    if (cursor !== undefined) {
      try {
        const decoded = Buffer.from(cursor, "base64url").toString("utf8");

        const parsedCursor = cursorSchema.safeParse(JSON.parse(decoded));

        if (!parsedCursor.success) {
          return res.status(400).json({
            error: "Invalid cursor",
          });
        }

        decodedCursor = {
          // Keep the original timestamp string.
          // Do not convert it to Date, because Date loses
          // PostgreSQL microsecond precision.
          createdAt: parsedCursor.data.createdAt,
          commentId: parsedCursor.data.commentId,
        };
      } catch {
        return res.status(400).json({
          error: "Invalid cursor",
        });
      }
    }

    // ─────────────────────────────────────────
    // BUILD CURSOR CONDITION
    // ─────────────────────────────────────────

    // PostgreSQL row comparison:
    //
    // (created_at, comment_id) < (cursor_timestamp, cursor_id)
    //
    // This preserves strict descending pagination and allows
    // PostgreSQL to use the composite index as an index bound.

    const cursorCondition = decodedCursor
      ? sql`
          (
            ${userHiddenComments.createdAt},
            ${userHiddenComments.commentId}
          ) < (
            ${decodedCursor.createdAt}::timestamptz,
            ${decodedCursor.commentId}::uuid
          )
        `
      : undefined;

    // ─────────────────────────────────────────
    // FETCH HIDDEN COMMENTS
    // ─────────────────────────────────────────

    const hiddenComments = await db
      .select({
        commentId: comments.id,
        content: comments.content,
        createdAt: comments.createdAt,

        // Hidden comment metadata
        hiddenAt: userHiddenComments.createdAt,

        // Lossless UTC timestamp for cursor generation.
        // PostgreSQL formats the timestamp directly,
        // preserving all six fractional digits.
        cursorTimestamp: sql<string>`
          to_char(
            ${userHiddenComments.createdAt} AT TIME ZONE 'UTC',
            'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
          )
        `.as("cursorTimestamp"),

        // Comment author.
        // LEFT JOIN preserves comments whose authors
        // have subsequently been deleted.
        userId: user.id,
        username: user.name,
        userImage: user.image,
      })
      .from(userHiddenComments)
      .innerJoin(comments, eq(userHiddenComments.commentId, comments.id))
      .leftJoin(user, eq(comments.userId, user.id))
      .where(
        and(
          eq(userHiddenComments.userId, userId),

          // Exclude soft-deleted comments before pagination.
          eq(comments.isDeleted, false),

          // Apply the strict cursor boundary when provided.
          cursorCondition,
        ),
      )
      .orderBy(
        desc(userHiddenComments.createdAt),
        desc(userHiddenComments.commentId),
      )
      .limit(limit + 1);

    // ─────────────────────────────────────────
    // CHECK FOR NEXT PAGE
    // ─────────────────────────────────────────

    const hasNextPage = hiddenComments.length > limit;

    const items = hasNextPage ? hiddenComments.slice(0, limit) : hiddenComments;

    // ─────────────────────────────────────────
    // GENERATE NEXT CURSOR
    // ─────────────────────────────────────────

    const lastItem = items[items.length - 1];

    const nextCursor =
      hasNextPage && lastItem
        ? Buffer.from(
            JSON.stringify({
              // Use the lossless PostgreSQL timestamp,
              // NOT hiddenAt.toISOString().
              createdAt: lastItem.cursorTimestamp,
              commentId: lastItem.commentId,
            }),
          ).toString("base64url")
        : null;

    // ─────────────────────────────────────────
    // RESPONSE DATA
    // ─────────────────────────────────────────

    // Keep the internal cursorTimestamp out of the API response.
    // Preserve the original response fields.
    const data = items.map((item) => ({
      commentId: item.commentId,
      content: item.content,
      createdAt: item.createdAt,
      hiddenAt: item.hiddenAt,
      userId: item.userId,
      username: item.username,
      userImage: item.userImage,
    }));

    // ─────────────────────────────────────────
    // RESPONSE
    // ─────────────────────────────────────────

    return res.status(200).json({
      message: "Hidden comments fetched successfully",

      data,

      pagination: {
        limit,
        hasNextPage,
        nextCursor,
      },
    });
  } catch (error) {
    console.error("GET_HIDDEN_COMMENTS_ERROR:", error);

    return res.status(500).json({
      error: "Unable to fetch hidden comments",
    });
  }
};
