ALTER TABLE "RestaurantSettings"
ADD COLUMN "serviceFeeDefaultEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "couvertEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "couvertValue" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN "couvertLabel" TEXT;

ALTER TABLE "RestaurantSettings"
ALTER COLUMN "serviceFeePercent" SET DEFAULT 10;

UPDATE "RestaurantSettings"
SET "serviceFeePercent" = 10
WHERE "serviceFeePercent" = 0;

ALTER TABLE "Order"
ADD COLUMN "serviceFeeApplied" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "serviceFeePercent" DECIMAL(5,2) NOT NULL DEFAULT 10,
ADD COLUMN "serviceFeeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN "couvertAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN "billRequestedAt" TIMESTAMP(3),
ADD COLUMN "billRequestedBySource" "OrderSource",
ADD COLUMN "billRequestedByName" TEXT;

CREATE INDEX "Order_restaurantId_status_billRequestedAt_idx"
ON "Order"("restaurantId", "status", "billRequestedAt");
