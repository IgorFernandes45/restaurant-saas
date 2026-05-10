-- Extra indexes for high-concurrency queue and table lookups
CREATE INDEX "PrintJob_restaurantId_status_createdAt_idx"
ON "PrintJob"("restaurantId", "status", "createdAt");

CREATE INDEX "PrintJob_restaurantId_status_claimedAt_idx"
ON "PrintJob"("restaurantId", "status", "claimedAt");

CREATE INDEX "Table_restaurantId_isActive_number_idx"
ON "Table"("restaurantId", "isActive", "number");
