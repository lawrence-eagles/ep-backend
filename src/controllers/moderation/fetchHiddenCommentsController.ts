import type { Request, Response } from "express";
import { and, desc, eq, lt, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db";
import { comments, userHiddenComments, user } from "../../db/schema";

// ─────────────────────────────────────────────
// VALIDATION
// ─────────────────────────────────────────────

const querySchema = z.object({
  cursor: z.string().optional(),

  limit: z.coerce.number().int().min(1).max(50).default(10),
});

const cursorSchema = z.object({
  createdAt: z.iso.datetime({ offset: true }),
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

    let decodedCursor:
      | {
          createdAt: Date;
          commentId: string;
        }
      | undefined;

    if (cursor) {
      try {
        const decoded = Buffer.from(cursor, "base64url").toString("utf8");

        const parsedCursor = cursorSchema.safeParse(JSON.parse(decoded));

        if (!parsedCursor.success) {
          return res.status(400).json({
            error: "Invalid cursor",
          });
        }

        decodedCursor = {
          createdAt: new Date(parsedCursor.data.createdAt),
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

    const cursorCondition = decodedCursor
      ? or(
          lt(userHiddenComments.createdAt, decodedCursor.createdAt),

          and(
            eq(userHiddenComments.createdAt, decodedCursor.createdAt),

            lt(userHiddenComments.commentId, decodedCursor.commentId),
          ),
        )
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

        // Comment author
        userId: user.id,
        username: user.name,
        userImage: user.image,
      })
      .from(userHiddenComments)
      .innerJoin(comments, eq(userHiddenComments.commentId, comments.id))
      .innerJoin(user, eq(comments.userId, user.id))
      .where(
        cursorCondition
          ? and(eq(userHiddenComments.userId, userId), cursorCondition)
          : eq(userHiddenComments.userId, userId),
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
              createdAt: lastItem.hiddenAt.toISOString(),
              commentId: lastItem.commentId,
            }),
          ).toString("base64url")
        : null;

    // ─────────────────────────────────────────
    // RESPONSE
    // ─────────────────────────────────────────

    return res.status(200).json({
      message: "Hidden comments fetched successfully",

      data: items,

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
