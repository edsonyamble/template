-- CreateEnum
CREATE TYPE "transaction_type" AS ENUM ('DEPOSIT', 'WITHDRAWAL', 'TRANSFER');

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN "type" "transaction_type" NOT NULL DEFAULT 'DEPOSIT';

-- AlterTable
ALTER TABLE "transactions" ALTER COLUMN "amount" TYPE NUMERIC(18, 2);

-- Amount must be positive
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_amount_positive" CHECK ("amount" > 0);

-- CreateIndex
CREATE INDEX "transactions_account_from_id_status_created_at_idx" ON "transactions"("account_from", "status", "created_at");

-- CreateIndex
CREATE INDEX "transactions_account_to_id_status_created_at_idx" ON "transactions"("account_to", "status", "created_at");
