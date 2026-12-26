-- I added this requirement below
CREATE EXTENSION IF NOT EXISTS pg_trgm;

DROP INDEX "waitlist_subscribers_status_created_idx";--> statement-breakpoint
DROP INDEX "waitlist_subscribers_created_idx";--> statement-breakpoint
CREATE INDEX "waitlist_created_at_id_idx" ON "waitlist_subscribers" USING btree ("created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "waitlist_status_created_at_id_idx" ON "waitlist_subscribers" USING btree ("status","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "waitlist_subscribers_email_trgm_idx" ON "waitlist_subscribers" USING gin ("email" gin_trgm_ops);