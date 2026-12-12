import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth";
import {
  hideCommentController,
  unhideCommentController,
} from "../controllers/moderation/hideCommentsController";
import { getHiddenCommentsController } from "../controllers/moderation/fetchHiddenCommentsController";

const router = Router();

router.use(requireAuth);

router.get("/fetch", getHiddenCommentsController);

router.post("/:commentId/hide", hideCommentController);

router.delete("/:commentId/hide", unhideCommentController);

export default router;
