DROP INDEX "moderation_actions_target_idx";--> statement-breakpoint
CREATE INDEX "moderation_actions_created_at_id_idx" ON "moderation_actions" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "moderation_actions_target_idx" ON "moderation_actions" USING btree ("target_type","target_id","created_at" DESC NULLS LAST);