-- Improve report and command lookup performance on growing datasets
CREATE INDEX "Category_restaurantId_isActive_sortOrder_idx"
ON "Category"("restaurantId", "isActive", "sortOrder");

CREATE INDEX "Product_categoryId_isActive_isFeatured_sortOrder_idx"
ON "Product"("categoryId", "isActive", "isFeatured", "sortOrder");

CREATE INDEX "Product_restaurantId_isActive_name_idx"
ON "Product"("restaurantId", "isActive", "name");

CREATE INDEX "Order_restaurantId_status_closedAt_idx"
ON "Order"("restaurantId", "status", "closedAt");

CREATE INDEX "Order_restaurantId_type_commandNumber_status_createdAt_idx"
ON "Order"("restaurantId", "type", "commandNumber", "status", "createdAt");

CREATE INDEX "OrderItem_restaurantId_status_orderId_idx"
ON "OrderItem"("restaurantId", "status", "orderId");
