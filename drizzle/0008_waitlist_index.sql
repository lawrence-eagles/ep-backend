-- I added this as recommended. 
CREATE EXTENSION IF NOT EXISTS pg_trgm;
-- my addition ends

DROP INDEX "waitlist_subscribers_status_created_idx";--> statement-breakpoint
DROP INDEX "waitlist_subscribers_created_idx";--> statement-breakpoint
CREATE INDEX "waitlist_created_at_id_idx" ON "waitlist_subscribers" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "waitlist_status_created_at_id_idx" ON "waitlist_subscribers" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "waitlist_subscribers_email_trgm_idx" ON "waitlist_subscribers" USING gin ("email" gin_trgm_ops);