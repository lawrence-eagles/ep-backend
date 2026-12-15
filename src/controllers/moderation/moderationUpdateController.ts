import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db";
import { reports } from "../../db/schema";

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────

function getModeratorId(req: Request): string | null {
  return req.user?.id ?? null;
}

const reportIdSchema = z.uuid();

const updateReportSchema = z.object({
  status: z.enum(["in_review", "resolved", "dismissed"]),

  resolutionNotes: z.string().trim().max(2000).optional(),
});

// ─────────────────────────────────────────────
// UPDATE REPORT STATUS
// PATCH /api/v1/moderation/reports/:reportId
// ─────────────────────────────────────────────

export const updateModerationReportController = async (
  req: Request,
  res: Response,
) => {
  try {
    const moderatorId = getModeratorId(req);

    if (!moderatorId) {
      return res.status(401).json({
        error: "Unauthorized user",
      });
    }

    const idParsed = reportIdSchema.safeParse(req.params.reportId);

    if (!idParsed.success) {
      return res.status(400).json({
        error: "Invalid report ID",
      });
    }

    const bodyParsed = updateReportSchema.safeParse(req.body);

    if (!bodyParsed.success) {
      return res.status(400).json({
        error: "Invalid report update",
        details: z.flattenError(bodyParsed.error),
      });
    }

    const { status, resolutionNotes } = bodyParsed.data;
    const now = new Date();

    const [updated] = await db
      .update(reports)
      .set({
        status,
        reviewedBy: moderatorId,
        reviewedAt: now,
        resolvedAt: status === "in_review" ? null : now,
        resolutionNotes: resolutionNotes ?? null,
        updatedAt: now,
      })
      .where(eq(reports.id, idParsed.data))
      .returning();

    if (!updated) {
      return res.status(404).json({
        error: "Report not found",
      });
    }

    return res.status(200).json({
      message: "Report updated successfully",
      report: updated,
    });
  } catch (error) {
    console.error("UPDATE_MODERATION_REPORT_ERROR:", error);

    return res.status(500).json({
      error: "Unable to update report",
    });
  }
};
