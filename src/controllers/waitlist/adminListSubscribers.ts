import type { Request, Response } from "express";
import { z } from "zod";
import { and, desc, eq, ilike, sql, type SQL } from "drizzle-orm";

import { db } from "../../db";
import { waitlistSubscribers } from "../../db/schema";

import { logWaitlistError } from "./waitlistController";

// ─────────────────────────────────────────────
// 🛠️ ADMIN ENDPOINTS
// ─────────────────────────────────────────────

const adminListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z
    .enum(["pending", "confirmed", "unsubscribed", "bounced"])
    .optional(),
  search: z.string().trim().max(254).optional(),
});

export async function adminListSubscribers(req: Request, res: Response) {
  const parsed = adminListSchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid query parameters.",
    });
  }

  const { page, limit, status, search } = parsed.data;

  const filters: SQL[] = [];

  if (status) {
    filters.push(eq(waitlistSubscribers.status, status));
  }

  if (search) {
    filters.push(ilike(waitlistSubscribers.email, `%${search}%`));
  }

  const where = filters.length ? and(...filters) : undefined;

  try {
    const [subscribers, totalResult] = await Promise.all([
      db
        .select({
          id: waitlistSubscribers.id,
          email: waitlistSubscribers.email,
          status: waitlistSubscribers.status,
          source: waitlistSubscribers.source,
          consentAt: waitlistSubscribers.consentAt,
          confirmedAt: waitlistSubscribers.confirmedAt,
          unsubscribedAt: waitlistSubscribers.unsubscribedAt,
          createdAt: waitlistSubscribers.createdAt,
        })
        .from(waitlistSubscribers)
        .where(where)
        .orderBy(
          desc(waitlistSubscribers.createdAt),
          desc(waitlistSubscribers.id),
        )
        .limit(limit)
        .offset((page - 1) * limit),

      db
        .select({
          count: sql<number>`count(*)::int`,
        })
        .from(waitlistSubscribers)
        .where(where),
    ]);

    const total = totalResult[0]?.count ?? 0;

    return res.status(200).json({
      data: subscribers,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    logWaitlistError("admin_list_subscribers", error);

    return res.status(500).json({
      error: "Unable to load subscribers.",
    });
  }
}
