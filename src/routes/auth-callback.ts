import { Router } from "express";
import type { Request, Response } from "express";
import { requireAuth } from "../middleware/requireAuth";

const router = Router();

/**
 * AUTH CALLBACK
 *
 * Version One:
 * - Confirms that the user is authenticated.
 * - Does not track signup conversions.
 * - Does not track returning-user opens.
 * - Does not read or use attribution cookies.
 * - Does not clear legacy attribution cookies.
 *
 * Attribution cookies are intentionally not implemented
 * in Version One.
 */
router.post("/", requireAuth, async (req: Request, res: Response) => {
  try {
    // =========================================
    // 1. AUTHENTICATION VALIDATION
    // =========================================

    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: "Unauthorized user",
      });
    }

    // =========================================
    // 2. AUTHENTICATED USER VALIDATION
    // =========================================

    const user = req.user as {
      id: string;
    };

    if (typeof user.id !== "string" || user.id.trim().length === 0) {
      return res.status(401).json({
        success: false,
        error: "Invalid authenticated user",
      });
    }

    // =========================================
    // 3. CONVERSION TRACKING DISABLED
    // =========================================

    // Attribution cookies are not implemented in Version One.
    // Never read req.cookies.sid or attribute conversions here.

    // =========================================
    // 4. RESPONSE
    // =========================================

    return res.status(200).json({
      success: true,
      tracked: false,
    });
  } catch (error) {
    console.error("Auth callback error:", error);

    return res.status(500).json({
      success: false,
      error: "Internal server error",
    });
  }
});

export default router;

/**
 * =========================================
 * CLIENT USAGE
 * =========================================
 *
 * await fetch("/api/after-auth", {
 *   method: "POST",
 *   credentials: "include",
 * });
 */
