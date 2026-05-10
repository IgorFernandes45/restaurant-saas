import { Type } from 'class-transformer';
import { IsBoolean, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class UpdateBillingSettingsDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(30)
  serviceFeePercent?: number;

  @IsOptional()
  @IsBoolean()
  serviceFeeDefaultEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  couvertEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  couvertValue?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  couvertLabel?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(240)
  customerQrSessionTimeoutMinutes?: number;
}

export class UpdateDeliverySettingsDto {
  @IsOptional()
  @IsBoolean()
  allowDelivery?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  whatsappPhone?: string;
}

export class CreateDeliveryZoneDto {
  @IsString()
  @MaxLength(80)
  label!: string;

  @IsString()
  @MaxLength(80)
  district!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fee!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateDeliveryZoneDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  district?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fee?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
