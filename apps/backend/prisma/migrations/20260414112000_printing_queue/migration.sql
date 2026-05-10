-- CreateEnum
CREATE TYPE "PrintTarget" AS ENUM ('KITCHEN', 'BAR');

-- CreateEnum
CREATE TYPE "PrintJobStatus" AS ENUM ('PENDING', 'PROCESSING', 'PRINTED', 'FAILED', 'CANCELED');

-- AlterTable
ALTER TABLE "RestaurantSettings"
ADD COLUMN "printConfigJson" JSONB;

-- CreateTable
CREATE TABLE "PrintJob" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "target" "PrintTarget" NOT NULL,
    "status" "PrintJobStatus" NOT NULL DEFAULT 'PENDING',
    "orderId" TEXT,
    "orderCode" INTEGER,
    "commandNumber" INTEGER,
    "tableNumber" INTEGER,
    "source" "OrderSource",
    "waiterName" TEXT,
    "customerName" TEXT,
    "payloadJson" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "lastError" TEXT,
    "claimedAt" TIMESTAMP(3),
    "claimedBy" TEXT,
    "printedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrintJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PrintJob_restaurantId_status_target_createdAt_idx" ON "PrintJob"("restaurantId", "status", "target", "createdAt");

-- CreateIndex
CREATE INDEX "PrintJob_restaurantId_createdAt_idx" ON "PrintJob"("restaurantId", "createdAt");

-- AddForeignKey
ALTER TABLE "PrintJob" ADD CONSTRAINT "PrintJob_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

