import type { Request, Response } from "express";

import { sql } from "drizzle-orm";

import { db } from "../../db";
import { waitlistSubscribers } from "../../db/schema";

import { logWaitlistError } from "./waitlistController";

export async function adminWaitlistStats(_req: Request, res: Response) {
  try {
    const rows = await db
      .select({
        status: waitlistSubscribers.status,
        count: sql<number>`count(*)::int`,
      })
      .from(waitlistSubscribers)
      .groupBy(waitlistSubscribers.status);

    const stats = {
      total: 0,
      pending: 0,
      confirmed: 0,
      unsubscribed: 0,
      bounced: 0,
    };

    for (const row of rows) {
      stats[row.status] = row.count;
      stats.total += row.count;
    }

    return res.status(200).json(stats);
  } catch (error) {
    logWaitlistError("admin_stats", error);

    return res.status(500).json({
      error: "Unable to load waitlist statistics.",
    });
  }
}
