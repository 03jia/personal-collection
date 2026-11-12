DROP INDEX "bookmarks_user_kind_archived_created_idx";--> statement-breakpoint
CREATE INDEX "bookmarks_user_kind_created_idx" ON "bookmarks" USING btree ("user_id","kind","created_at");--> statement-breakpoint
ALTER TABLE "bookmarks" DROP COLUMN "archived";