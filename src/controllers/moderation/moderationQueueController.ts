import type { Request, Response } from "express";
import { and, desc, eq, lt, or, type SQL } from "drizzle-orm";
import { z } from "zod";

import { db } from "../../db";
import { reports } from "../../db/schema";

// ─────────────────────────────────────────────
// VALIDATION
// ─────────────────────────────────────────────

const reportCursorSchema = z
  .object({
    createdAt: z.iso.datetime(),
    id: z.uuid(),
  })
  .strict();

const reportListQuerySchema = z.object({
  status: z.enum(["pending", "in_review", "resolved", "dismissed"]).optional(),

  targetType: z.enum(["post", "comment", "user"]).optional(),

  limit: z.coerce.number().int().min(1).max(100).default(50),

  cursor: z.string().min(1).max(512).optional(),
});

// ─────────────────────────────────────────────
// CURSOR HELPERS
// ─────────────────────────────────────────────

type ReportCursor = z.infer<typeof reportCursorSchema>;

/**
 * Decode and validate a base64url cursor.
 */
const decodeCursor = (cursor: string): ReportCursor | null => {
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");

    // Reject malformed or non-canonical base64url encodings.
    if (Buffer.from(decoded, "utf8").toString("base64url") !== cursor) {
      return null;
    }

    const parsedJson: unknown = JSON.parse(decoded);

    const parsed = reportCursorSchema.safeParse(parsedJson);

    if (!parsed.success) {
      return null;
    }

    return parsed.data;
  } catch {
    return null;
  }
};

/**
 * Encode the last report returned into a base64url cursor.
 */
const encodeCursor = (report: { createdAt: Date; id: string }): string => {
  const cursor: ReportCursor = {
    createdAt: report.createdAt.toISOString(),
    id: report.id,
  };

  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
};

// ─────────────────────────────────────────────
// GET REPORT QUEUE
// GET /api/v1/moderation/reports
// ─────────────────────────────────────────────

export const getModerationReportsController = async (
  req: Request,
  res: Response,
) => {
  try {
    // ─────────────────────────────────────────
    // 1. VALIDATE QUERY PARAMETERS
    // ─────────────────────────────────────────

    const parsed = reportListQuerySchema.safeParse(req.query);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid query parameters",
        details: z.flattenError(parsed.error),
      });
    }

    const { status, targetType, limit, cursor: encodedCursor } = parsed.data;

    // ─────────────────────────────────────────
    // 2. DECODE CURSOR
    // ─────────────────────────────────────────

    let cursor: ReportCursor | null = null;

    if (encodedCursor) {
      cursor = decodeCursor(encodedCursor);

      if (!cursor) {
        return res.status(400).json({
          error: "Invalid pagination cursor",
        });
      }
    }

    // ─────────────────────────────────────────
    // 3. BUILD QUERY CONDITIONS
    // ─────────────────────────────────────────

    const conditions: SQL[] = [];

    if (status) {
      conditions.push(eq(reports.status, status));
    }

    if (targetType) {
      conditions.push(eq(reports.targetType, targetType));
    }

    // Composite cursor pagination:
    //
    // ORDER BY created_at DESC, id DESC
    //
    // Fetch records strictly after the cursor
    // in descending order.

    if (cursor) {
      const cursorDate = new Date(cursor.createdAt);

      conditions.push(
        or(
          lt(reports.createdAt, cursorDate),

          and(eq(reports.createdAt, cursorDate), lt(reports.id, cursor.id)),
        )!,
      );
    }

    // ─────────────────────────────────────────
    // 4. FETCH REPORTS
    // ─────────────────────────────────────────

    const results = await db
      .select()
      .from(reports)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(reports.createdAt), desc(reports.id))
      .limit(limit + 1);

    // ─────────────────────────────────────────
    // 5. DETERMINE WHETHER MORE RECORDS EXIST
    // ─────────────────────────────────────────

    const hasMore = results.length > limit;

    // Remove the extra record used to detect
    // whether another page exists.

    const reportResults = hasMore ? results.slice(0, limit) : results;

    // ─────────────────────────────────────────
    // 6. GENERATE NEXT CURSOR
    // ─────────────────────────────────────────

    const lastReport = reportResults.at(-1);

    const nextCursor = hasMore && lastReport ? encodeCursor(lastReport) : null;

    // ─────────────────────────────────────────
    // 7. RETURN RESPONSE
    // ─────────────────────────────────────────

    return res.status(200).json({
      reports: reportResults,

      pagination: {
        limit,
        returned: reportResults.length,
        hasMore,
        nextCursor,
      },
    });
  } catch (error) {
    console.error("GET_MODERATION_REPORTS_ERROR:", error);

    return res.status(500).json({
      error: "Unable to retrieve moderation reports",
    });
  }
};
