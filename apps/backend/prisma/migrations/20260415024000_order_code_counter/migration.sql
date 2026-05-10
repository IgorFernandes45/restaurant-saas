ALTER TABLE "Restaurant"
ADD COLUMN "orderCodeCounter" INTEGER NOT NULL DEFAULT 0;

UPDATE "Restaurant" AS r
SET "orderCodeCounter" = COALESCE(order_codes.max_code, 0)
FROM (
  SELECT "restaurantId", MAX("code") AS max_code
  FROM "Order"
  GROUP BY "restaurantId"
) AS order_codes
WHERE order_codes."restaurantId" = r."id";
