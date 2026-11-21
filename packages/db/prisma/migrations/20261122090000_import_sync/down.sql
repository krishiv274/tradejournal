-- DropIndex
DROP INDEX "import_jobs_accountId_createdAt_idx";

-- DropIndex
DROP INDEX "broker_connections_accountId_broker_key";

-- AlterTable
ALTER TABLE "executions" DROP COLUMN "source";

-- AlterTable
ALTER TABLE "import_jobs" DROP COLUMN "duplicateCount",
DROP COLUMN "errorCount",
DROP COLUMN "errors",
DROP COLUMN "importedCount",
DROP COLUMN "mapping",
DROP COLUMN "options",
DROP COLUMN "rowCount",
DROP COLUMN "skippedCount";

-- AlterTable
ALTER TABLE "broker_connections" DROP COLUMN "externalAccountId",
DROP COLUMN "lastError",
DROP COLUMN "syncEnabled",
DROP COLUMN "tokenExpiresAt";

-- DropEnum
DROP TYPE "ExecutionSource";
