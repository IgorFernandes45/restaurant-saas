-- AlterTable
ALTER TABLE "RestaurantSettings" ADD COLUMN     "autoCloseEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "autoCloseTime" TEXT NOT NULL DEFAULT '23:59',
ADD COLUMN     "lastAutoCloseAt" TIMESTAMP(3);
