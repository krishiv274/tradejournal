-- CreateEnum
CREATE TYPE "ExecutionSource" AS ENUM ('IMPORT', 'MANUAL', 'SYNC');

-- AlterTable
ALTER TABLE "executions" ADD COLUMN     "source" "ExecutionSource" NOT NULL DEFAULT 'IMPORT';

-- AlterTable
ALTER TABLE "import_jobs" ADD COLUMN     "duplicateCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "errorCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "errors" JSONB,
ADD COLUMN     "importedCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "mapping" JSONB,
ADD COLUMN     "options" JSONB,
ADD COLUMN     "rowCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "skippedCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "broker_connections" ADD COLUMN     "externalAccountId" TEXT,
ADD COLUMN     "lastError" TEXT,
ADD COLUMN     "syncEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "tokenExpiresAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "import_jobs_accountId_createdAt_idx" ON "import_jobs"("accountId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "broker_connections_accountId_broker_key" ON "broker_connections"("accountId", "broker");
