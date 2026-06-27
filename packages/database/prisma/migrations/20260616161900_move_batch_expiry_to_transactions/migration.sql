-- Move batch tracking from InventoryItem to InventoryTransaction
-- Each purchase transaction now tracks its own batch number and expiry date

-- Step 1: Add batch/expiry columns to inventory_transactions
ALTER TABLE "inventory_transactions" ADD COLUMN "batchNumber" TEXT;
ALTER TABLE "inventory_transactions" ADD COLUMN "expiryDate" TIMESTAMP(3);

-- Step 2: Migrate existing batch/expiry data from items to a synthetic transaction record
-- (preserves any existing data before we drop the columns)
INSERT INTO "inventory_transactions" ("id", "tenantId", "itemId", "type", "quantity", "balanceBefore", "balanceAfter", "batchNumber", "expiryDate", "notes", "performedById", "createdAt")
SELECT
  gen_random_uuid()::text,
  i."tenantId",
  i."id",
  'PURCHASE',
  i."quantity",
  0,
  i."quantity",
  i."batchNumber",
  i."expiryDate",
  'Migrated from item-level batch/expiry data',
  (SELECT u."id" FROM "users" u WHERE u."tenantId" = i."tenantId" AND u."role" = 'CLINIC_ADMIN' LIMIT 1),
  i."createdAt"
FROM "inventory_items" i
WHERE i."batchNumber" IS NOT NULL OR i."expiryDate" IS NOT NULL;

-- Step 3: Remove batch/expiry columns from inventory_items
ALTER TABLE "inventory_items" DROP COLUMN IF EXISTS "batchNumber";
ALTER TABLE "inventory_items" DROP COLUMN IF EXISTS "expiryDate";
ALTER TABLE "inventory_items" DROP COLUMN IF EXISTS "manufactureDate";

-- Step 4: Drop old index, create new one
DROP INDEX IF EXISTS "inventory_items_expiryDate_idx";
CREATE INDEX "inventory_transactions_expiryDate_idx" ON "inventory_transactions"("expiryDate");
