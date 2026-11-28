-- One insight per (user, kind). Removes duplicates left by concurrent recomputes (keeps the newest), then replaces the
-- plain index with a unique one. Insights are derived data: they are recomputed on the next read.
DELETE FROM "insights" a USING "insights" b
WHERE a."ownerUserId" = b."ownerUserId" AND a."kind" = b."kind" AND (a."computedAt", a."id") < (b."computedAt", b."id");

DROP INDEX IF EXISTS "insights_ownerUserId_kind_idx";
CREATE UNIQUE INDEX "insights_ownerUserId_kind_key" ON "insights"("ownerUserId", "kind");
