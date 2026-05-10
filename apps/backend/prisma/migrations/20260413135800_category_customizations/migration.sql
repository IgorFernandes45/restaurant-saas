-- AlterTable
ALTER TABLE "Category"
ADD COLUMN "meatPointsJson" JSONB,
ADD COLUMN "sauceOptionsJson" JSONB,
ADD COLUMN "ingredientAddonsJson" JSONB;
