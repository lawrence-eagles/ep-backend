import type { Request, Response } from "express";
import { z } from "zod";
import { eq } from "drizzle-orm";

import { db } from "../../db";
import { waitlistSubscribers } from "../../db/schema";

import { logWaitlistError } from "./waitlistController";

// ─────────────────────────────────────────────
// 🛠️ ADMIN SUBSCRIBER DETAIL
// ─────────────────────────────────────────────

const adminGetSubscriberSchema = z.object({
  subscriberId: z.uuid(),
});

export async function adminGetSubscriber(req: Request, res: Response) {
  const parsed = adminGetSubscriberSchema.safeParse({
    subscriberId: req.params.subscriberId,
  });

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid subscriber ID.",
    });
  }

  const { subscriberId } = parsed.data;

  try {
    const [subscriber] = await db
      .select({
        id: waitlistSubscribers.id,
        email: waitlistSubscribers.email,
        status: waitlistSubscribers.status,
        source: waitlistSubscribers.source,
        consentAt: waitlistSubscribers.consentAt,
        verificationSentAt: waitlistSubscribers.verificationSentAt,
        confirmedAt: waitlistSubscribers.confirmedAt,
        unsubscribedAt: waitlistSubscribers.unsubscribedAt,
        createdAt: waitlistSubscribers.createdAt,
        updatedAt: waitlistSubscribers.updatedAt,
      })
      .from(waitlistSubscribers)
      .where(eq(waitlistSubscribers.id, subscriberId))
      .limit(1);

    if (!subscriber) {
      return res.status(404).json({
        error: "Subscriber not found.",
      });
    }

    return res.status(200).json({
      data: subscriber,
    });
  } catch (error) {
    logWaitlistError("admin_get_subscriber", error);

    return res.status(500).json({
      error: "Unable to load subscriber details.",
    });
  }
}
