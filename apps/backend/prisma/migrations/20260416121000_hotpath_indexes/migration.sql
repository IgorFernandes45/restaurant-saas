-- Hot-path indexes to reduce p95 latency on command/order/report endpoints
CREATE INDEX IF NOT EXISTS "Order_open_dinein_command_idx"
ON "Order" ("restaurantId", "commandNumber", "createdAt" DESC)
WHERE "type" = 'DINE_IN'
  AND "status" IN ('RECEIVED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY');

CREATE INDEX IF NOT EXISTS "Order_delivered_closedAt_source_waiter_idx"
ON "Order" ("restaurantId", "closedAt", "source", "createdByUserId")
WHERE "status" = 'DELIVERED';

CREATE INDEX IF NOT EXISTS "Order_cancelled_createdAt_source_waiter_idx"
ON "Order" ("restaurantId", "createdAt", "source", "createdByUserId")
WHERE "status" = 'CANCELLED';

CREATE INDEX IF NOT EXISTS "OrderItem_report_sector_status_orderId_idx"
ON "OrderItem" ("restaurantId", "sector", "status", "orderId");
