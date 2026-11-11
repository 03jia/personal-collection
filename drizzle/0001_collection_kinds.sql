DROP INDEX "bookmarks_user_url_unique";--> statement-breakpoint
DROP INDEX "bookmarks_user_archived_created_idx";--> statement-breakpoint
DROP INDEX "bookmarks_user_folder_idx";--> statement-breakpoint
DROP INDEX "folders_user_parent_idx";--> statement-breakpoint
DROP INDEX "folders_user_parent_name_unique";--> statement-breakpoint
ALTER TABLE "bookmarks" ADD COLUMN "kind" text DEFAULT 'site' NOT NULL;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD COLUMN "meta" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "folders" ADD COLUMN "kind" text DEFAULT 'site' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "bookmarks_user_kind_url_unique" ON "bookmarks" USING btree ("user_id","kind","url");--> statement-breakpoint
CREATE UNIQUE INDEX "bookmarks_user_kind_external_unique" ON "bookmarks" USING btree ("user_id","kind","external_id") WHERE "bookmarks"."external_id" is not null;--> statement-breakpoint
CREATE INDEX "bookmarks_user_kind_archived_created_idx" ON "bookmarks" USING btree ("user_id","kind","archived","created_at");--> statement-breakpoint
CREATE INDEX "bookmarks_user_kind_folder_idx" ON "bookmarks" USING btree ("user_id","kind","folder_id");--> statement-breakpoint
CREATE INDEX "folders_user_kind_parent_idx" ON "folders" USING btree ("user_id","kind","parent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "folders_user_kind_parent_name_unique" ON "folders" USING btree ("user_id","kind","parent_id","name");
