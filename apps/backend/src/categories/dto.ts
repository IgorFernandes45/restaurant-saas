import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class CategoryIngredientAddonDto {
  @IsString()
  name!: string;

  @IsNumber()
  price!: number;
}

export class CategoryPricedOptionDto {
  @IsString()
  name!: string;

  @IsNumber()
  price!: number;
}

export class CategoryDrinkOptionsDto {
  @IsOptional()
  @IsBoolean()
  allowIce?: boolean;

  @IsOptional()
  @IsBoolean()
  allowLemon?: boolean;

  @IsOptional()
  @IsBoolean()
  allowSugar?: boolean;
}

export class CategoryCustomizationsDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  meatPoints?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  sauces?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CategoryIngredientAddonDto)
  ingredientAddons?: CategoryIngredientAddonDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CategoryPricedOptionDto)
  flavorOptions?: CategoryPricedOptionDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CategoryPricedOptionDto)
  volumeOptions?: CategoryPricedOptionDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CategoryPricedOptionDto)
  sizeOptions?: CategoryPricedOptionDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => CategoryDrinkOptionsDto)
  drinkOptions?: CategoryDrinkOptionsDto;
}

export class UpsertCategoryDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => CategoryCustomizationsDto)
  customizations?: CategoryCustomizationsDto;
}
