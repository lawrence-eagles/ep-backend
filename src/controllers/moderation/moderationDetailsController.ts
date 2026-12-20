import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "../../db";
import { comments, posts, reports, user } from "../../db/schema";

// ─────────────────────────────────────────────
// VALIDATION
// ─────────────────────────────────────────────

const reportIdSchema = z.uuid();

const targetIdSchema = z.uuid();

const userTargetIdSchema = z.string().min(1);

// ─────────────────────────────────────────────
// GET MODERATION REPORT DETAILS
// GET /api/v1/moderation/reports/:reportId
// ─────────────────────────────────────────────

export const getModerationReportController = async (
  req: Request,
  res: Response,
) => {
  try {
    // ─────────────────────────────────────────
    // 1. VALIDATE REPORT ID
    // ─────────────────────────────────────────

    const parsedReportId = reportIdSchema.safeParse(req.params.reportId);

    if (!parsedReportId.success) {
      return res.status(400).json({
        error: "Invalid report ID",
      });
    }

    // ─────────────────────────────────────────
    // 2. FETCH REPORT
    // ─────────────────────────────────────────

    const [report] = await db
      .select()
      .from(reports)
      .where(eq(reports.id, parsedReportId.data))
      .limit(1);

    if (!report) {
      return res.status(404).json({
        error: "Report not found",
      });
    }

    // ─────────────────────────────────────────
    // 3. FETCH REPORTED TARGET
    // ─────────────────────────────────────────

    switch (report.targetType) {
      // ───────────────────────────────────────
      // REPORTED POST
      // ───────────────────────────────────────

      case "post": {
        const parsedTargetId = targetIdSchema.safeParse(report.targetId);

        if (!parsedTargetId.success) {
          return res.status(200).json({
            report,
            target: null,
            targetAvailable: false,
            message: "The reported post has an invalid ID.",
          });
        }

        const [post] = await db
          .select()
          .from(posts)
          .where(eq(posts.id, parsedTargetId.data))
          .limit(1);

        return res.status(200).json({
          report,
          target: post
            ? {
                type: "post",
                data: post,
              }
            : null,
          targetAvailable: Boolean(post),
          message: post
            ? "Report and reported post retrieved successfully."
            : "The reported post no longer exists.",
        });
      }

      // ───────────────────────────────────────
      // REPORTED COMMENT OR REPLY
      // ───────────────────────────────────────

      case "comment": {
        const parsedTargetId = targetIdSchema.safeParse(report.targetId);

        if (!parsedTargetId.success) {
          return res.status(200).json({
            report,
            target: null,
            targetAvailable: false,
            message: "The reported comment has an invalid ID.",
          });
        }

        // ─────────────────────────────────────
        // 3A. FETCH REPORTED COMMENT
        // ─────────────────────────────────────

        const [comment] = await db
          .select()
          .from(comments)
          .where(eq(comments.id, parsedTargetId.data))
          .limit(1);

        if (!comment) {
          return res.status(200).json({
            report,
            target: null,
            targetAvailable: false,
            message: "The reported comment or reply no longer exists.",
          });
        }

        // ─────────────────────────────────────
        // 3B. FETCH COMMENT AUTHOR
        // ─────────────────────────────────────

        const [commentAuthor] = comment.userId
          ? await db
              .select({
                id: user.id,
                name: user.name,
                email: user.email,
                image: user.image,
              })
              .from(user)
              .where(eq(user.id, comment.userId))
              .limit(1)
          : [];

        // ─────────────────────────────────────
        // 3C. FETCH ASSOCIATED POST
        // ─────────────────────────────────────

        const [associatedPost] = await db
          .select()
          .from(posts)
          .where(eq(posts.id, comment.postId))
          .limit(1);

        // ─────────────────────────────────────
        // 3D. RETURN COMPLETE REPORT DETAILS
        // ─────────────────────────────────────

        return res.status(200).json({
          report,

          target: {
            type: "comment",

            data: comment,

            isReply: comment.parentId !== null,

            author: commentAuthor ?? null,

            post: associatedPost ?? null,
          },

          targetAvailable: true,

          message:
            "Report, reported comment, comment author and associated post retrieved successfully.",
        });
      }

      // ───────────────────────────────────────
      // REPORTED USER
      // ───────────────────────────────────────

      case "user": {
        const parsedTargetId = userTargetIdSchema.safeParse(report.targetId);

        if (!parsedTargetId.success) {
          return res.status(200).json({
            report,
            target: null,
            targetAvailable: false,
            message: "The reported user has an invalid ID.",
          });
        }

        const [reportedUser] = await db
          .select({
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
          })
          .from(user)
          .where(eq(user.id, parsedTargetId.data))
          .limit(1);

        return res.status(200).json({
          report,
          target: reportedUser
            ? {
                type: "user",
                data: reportedUser,
              }
            : null,
          targetAvailable: Boolean(reportedUser),
          message: reportedUser
            ? "Report and reported user retrieved successfully."
            : "The reported user no longer exists.",
        });
      }

      // ───────────────────────────────────────
      // UNKNOWN TARGET TYPE
      // ───────────────────────────────────────

      default: {
        return res.status(500).json({
          error: "Unsupported report target type",
        });
      }
    }
  } catch (error) {
    console.error("GET_MODERATION_REPORT_ERROR:", error);

    return res.status(500).json({
      error: "Unable to retrieve moderation report details",
    });
  }
};
