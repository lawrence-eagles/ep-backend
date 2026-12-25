import type { Request, Response } from "express";
import { desc } from "drizzle-orm";

import { db } from "../../db";
import { waitlistSubscribers } from "../../db/schema";

import { logWaitlistError } from "./waitlistController";

// ─────────────────────────────────────────────
// 📤 ADMIN CSV EXPORT
// ─────────────────────────────────────────────

function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);

  // Prevent spreadsheet formula injection.
  if (/^[\s]*[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export async function adminExportSubscribers(_req: Request, res: Response) {
  try {
    const rows = await db
      .select({
        email: waitlistSubscribers.email,
        status: waitlistSubscribers.status,
        source: waitlistSubscribers.source,
        consentAt: waitlistSubscribers.consentAt,
        confirmedAt: waitlistSubscribers.confirmedAt,
        unsubscribedAt: waitlistSubscribers.unsubscribedAt,
        createdAt: waitlistSubscribers.createdAt,
      })
      .from(waitlistSubscribers)
      .orderBy(desc(waitlistSubscribers.createdAt));

    const headers = [
      "email",
      "status",
      "source",
      "consent_at",
      "confirmed_at",
      "unsubscribed_at",
      "created_at",
    ];

    const lines = [
      headers.map(csvCell).join(","),
      ...rows.map((row) =>
        [
          row.email,
          row.status,
          row.source,
          row.consentAt?.toISOString(),
          row.confirmedAt?.toISOString(),
          row.unsubscribedAt?.toISOString(),
          row.createdAt.toISOString(),
        ]
          .map(csvCell)
          .join(","),
      ),
    ];

    res.setHeader("Content-Type", "text/csv; charset=utf-8");

    res.setHeader(
      "Content-Disposition",
      'attachment; filename="eaglespress-waitlist.csv"',
    );

    return res.status(200).send(lines.join("\r\n"));
  } catch (error) {
    logWaitlistError("admin_export_subscribers", error);

    return res.status(500).json({
      error: "Unable to export subscribers.",
    });
  }
}
