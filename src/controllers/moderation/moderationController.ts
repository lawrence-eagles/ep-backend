import type { Request, Response } from "express";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db";
import { moderatorRoles, user } from "../../db/schema";

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────

function getModeratorId(req: Request): string | null {
  return req.user?.id ?? null;
}

// ─────────────────────────────────────────────
// LIST MODERATORS
// GET /api/v1/moderation/roles
// Bootstrap administrators only.
// ─────────────────────────────────────────────

export const getModeratorsController = async (_req: Request, res: Response) => {
  try {
    const results = await db
      .select({
        userId: moderatorRoles.userId,
        name: user.name,
        email: user.email,
        grantedBy: moderatorRoles.grantedBy,
        createdAt: moderatorRoles.createdAt,
      })
      .from(moderatorRoles)
      .innerJoin(user, eq(moderatorRoles.userId, user.id))
      .orderBy(desc(moderatorRoles.createdAt));

    return res.status(200).json({
      moderators: results,
    });
  } catch (error) {
    console.error("GET_MODERATORS_ERROR:", error);

    return res.status(500).json({
      error: "Unable to retrieve moderators",
    });
  }
};

// ─────────────────────────────────────────────
// GRANT MODERATOR ROLE
// POST /api/v1/moderation/roles
// Bootstrap administrators only.
// ─────────────────────────────────────────────

const grantModeratorSchema = z.object({
  userId: z.string().trim().min(1).max(256),
});

export const grantModeratorController = async (req: Request, res: Response) => {
  try {
    const adminId = getModeratorId(req);

    if (!adminId) {
      return res.status(401).json({
        error: "Unauthorized user",
      });
    }

    const parsed = grantModeratorSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid request payload",
        details: z.flattenError(parsed.error),
      });
    }

    const { userId } = parsed.data;

    const [targetUser] = await db
      .select({
        id: user.id,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);

    if (!targetUser) {
      return res.status(404).json({
        error: "User not found",
      });
    }

    const [created] = await db
      .insert(moderatorRoles)
      .values({
        userId,
        grantedBy: adminId,
      })
      .onConflictDoNothing()
      .returning({
        userId: moderatorRoles.userId,
      });

    return res.status(created ? 201 : 200).json({
      message: created
        ? "Moderator role granted successfully"
        : "User is already a moderator",
      userId,
    });
  } catch (error) {
    console.error("GRANT_MODERATOR_ERROR:", error);

    return res.status(500).json({
      error: "Unable to grant moderator role",
    });
  }
};

// ─────────────────────────────────────────────
// REVOKE MODERATOR ROLE
// DELETE /api/v1/moderation/roles/:userId
// Bootstrap administrators only.
// ─────────────────────────────────────────────

export const revokeModeratorController = async (
  req: Request,
  res: Response,
) => {
  try {
    const userId = z
      .string()
      .trim()
      .min(1)
      .max(256)
      .safeParse(req.params.userId);

    if (!userId.success) {
      return res.status(400).json({
        error: "Invalid user ID",
      });
    }

    const [removed] = await db
      .delete(moderatorRoles)
      .where(eq(moderatorRoles.userId, userId.data))
      .returning({
        userId: moderatorRoles.userId,
      });

    if (!removed) {
      return res.status(404).json({
        error: "Moderator role not found",
      });
    }

    return res.status(200).json({
      message: "Moderator role revoked successfully",
      userId: removed.userId,
    });
  } catch (error) {
    console.error("REVOKE_MODERATOR_ERROR:", error);

    return res.status(500).json({
      error: "Unable to revoke moderator role",
    });
  }
};
