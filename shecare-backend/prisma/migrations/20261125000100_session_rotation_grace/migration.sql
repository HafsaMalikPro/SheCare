-- DropIndex
DROP INDEX "symptom_logs_owner_recent";

-- AlterTable
ALTER TABLE "auth_sessions" ADD COLUMN     "previousTokenHash" TEXT,
ADD COLUMN     "previousValidTo" TIMESTAMPTZ;

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_previousTokenHash_key" ON "auth_sessions"("previousTokenHash");

