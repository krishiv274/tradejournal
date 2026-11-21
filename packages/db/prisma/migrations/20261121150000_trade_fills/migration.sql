-- Phase 2: executions link to trades through trade_fills (a flip execution belongs to two
-- trades). Existing executions.tradeId links are copied into trade_fills before the
-- column is dropped, so no data is lost.

-- CreateEnum
CREATE TYPE "FillRole" AS ENUM ('ENTRY', 'EXIT');

-- CreateTable
CREATE TABLE "trade_fills" (
    "id" TEXT NOT NULL,
    "tradeId" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "role" "FillRole" NOT NULL,
    "quantity" DECIMAL(28,10) NOT NULL,
    "fees" DECIMAL(28,10) NOT NULL DEFAULT 0,
    "realizedGross" DECIMAL(28,10) NOT NULL DEFAULT 0,

    CONSTRAINT "trade_fills_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "executions" ADD COLUMN     "legGroup" TEXT,
ADD COLUMN     "multiplier" DECIMAL(28,10) NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "trades" ADD COLUMN     "firstExecutionId" TEXT,
ADD COLUMN     "legGroup" TEXT,
ADD COLUMN     "openQuantity" DECIMAL(28,10) NOT NULL DEFAULT 0;

-- Data: carry existing links over. A buy on a long trade (or sell on a short) is an entry.
INSERT INTO "trade_fills" ("id", "tradeId", "executionId", "role", "quantity", "fees")
SELECT gen_random_uuid()::text, e."tradeId", e."id",
       CASE WHEN (e."side" = 'BUY') = (t."side" = 'LONG') THEN 'ENTRY'::"FillRole"
            ELSE 'EXIT'::"FillRole" END,
       e."quantity", e."fees"
FROM "executions" e JOIN "trades" t ON t."id" = e."tradeId";

UPDATE "executions" e SET "multiplier" = t."multiplier"
FROM "trades" t WHERE t."id" = e."tradeId";

UPDATE "trades" t SET "firstExecutionId" = (
    SELECT e."id" FROM "executions" e WHERE e."tradeId" = t."id"
    ORDER BY e."executedAt", e."id" LIMIT 1
);

UPDATE "trades" SET "openQuantity" = "quantity" WHERE "isOpen";

-- DropForeignKey
ALTER TABLE "executions" DROP CONSTRAINT "executions_tradeId_fkey";

-- DropIndex
DROP INDEX "executions_tradeId_idx";

-- AlterTable
ALTER TABLE "executions" DROP COLUMN "tradeId";

-- CreateIndex
CREATE INDEX "trade_fills_executionId_idx" ON "trade_fills"("executionId");

-- CreateIndex
CREATE UNIQUE INDEX "trade_fills_tradeId_executionId_role_key" ON "trade_fills"("tradeId", "executionId", "role");

-- CreateIndex
CREATE INDEX "executions_accountId_executedAt_idx" ON "executions"("accountId", "executedAt");

-- AddForeignKey
ALTER TABLE "trade_fills" ADD CONSTRAINT "trade_fills_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "trades"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_fills" ADD CONSTRAINT "trade_fills_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
