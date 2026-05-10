-- AlterTable
ALTER TABLE "Category"
ADD COLUMN "flavorOptionsJson" JSONB,
ADD COLUMN "volumeOptionsJson" JSONB,
ADD COLUMN "sizeOptionsJson" JSONB;
