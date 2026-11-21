-- Reverses 20261121150000_trade_fills. Each execution gets back a single tradeId (the
-- first trade it belongs to; a flip execution's second trade link cannot be represented).

-- AlterTable
ALTER TABLE "executions" ADD COLUMN     "tradeId" TEXT;

-- Data: restore the single link from trade_fills.
UPDATE "executions" e SET "tradeId" = f."tradeId"
FROM (
    SELECT DISTINCT ON (tf."executionId") tf."executionId", tf."tradeId"
    FROM "trade_fills" tf JOIN "trades" t ON t."id" = tf."tradeId"
    ORDER BY tf."executionId", t."openedAt", t."id"
) f
WHERE f."executionId" = e."id";

-- DropForeignKey
ALTER TABLE "trade_fills" DROP CONSTRAINT "trade_fills_tradeId_fkey";

-- DropForeignKey
ALTER TABLE "trade_fills" DROP CONSTRAINT "trade_fills_executionId_fkey";

-- DropIndex
DROP INDEX "executions_accountId_executedAt_idx";

-- AlterTable
ALTER TABLE "executions" DROP COLUMN "legGroup",
DROP COLUMN "multiplier";

-- AlterTable
ALTER TABLE "trades" DROP COLUMN "firstExecutionId",
DROP COLUMN "legGroup",
DROP COLUMN "openQuantity";

-- DropTable
DROP TABLE "trade_fills";

-- DropEnum
DROP TYPE "FillRole";

-- CreateIndex
CREATE INDEX "executions_tradeId_idx" ON "executions"("tradeId");

-- AddForeignKey
ALTER TABLE "executions" ADD CONSTRAINT "executions_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "trades"("id") ON DELETE SET NULL ON UPDATE CASCADE;
