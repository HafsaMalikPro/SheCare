-- "Recently deleted": encrypted snapshots of user-deleted records, restorable for 30 days (TrashService).
-- CreateTable
CREATE TABLE "deleted_records" (
    "id" UUID NOT NULL,
    "ownerUserId" UUID NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" UUID NOT NULL,
    "model" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "deletedAt" TIMESTAMPTZ NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deleted_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "deleted_records_ownerUserId_deletedAt_idx" ON "deleted_records"("ownerUserId", "deletedAt");

-- CreateIndex
CREATE INDEX "deleted_records_expiresAt_idx" ON "deleted_records"("expiresAt");

-- AddForeignKey
ALTER TABLE "deleted_records" ADD CONSTRAINT "deleted_records_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Owner isolation, like every other member-owned table.
ALTER TABLE "deleted_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "deleted_records" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "deleted_records" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));
