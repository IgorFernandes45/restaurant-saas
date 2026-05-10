CREATE TABLE "DeliveryZone" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "city" TEXT,
    "fee" DECIMAL(10,2) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryZone_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DeliveryZone_restaurantId_isActive_sortOrder_idx" ON "DeliveryZone"("restaurantId", "isActive", "sortOrder");
CREATE INDEX "DeliveryZone_restaurantId_district_city_idx" ON "DeliveryZone"("restaurantId", "district", "city");

ALTER TABLE "DeliveryZone"
ADD CONSTRAINT "DeliveryZone_restaurantId_fkey"
FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

