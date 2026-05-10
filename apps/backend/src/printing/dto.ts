import { PrintJobStatus, PrintTarget } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class PrinterChannelConfigDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  host?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  port?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  copies?: number;
}

export class UpdatePrintingConfigDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => PrinterChannelConfigDto)
  kitchen?: PrinterChannelConfigDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => PrinterChannelConfigDto)
  bar?: PrinterChannelConfigDto;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  retryLimit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  staleProcessingMinutes?: number;
}

export class CreatePairingCodeDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(60)
  expiresInMinutes?: number;
}

export class ListPrintJobsQueryDto {
  @IsOptional()
  @IsEnum(PrintTarget)
  target?: PrintTarget;

  @IsOptional()
  @IsEnum(PrintJobStatus)
  status?: PrintJobStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateTestPrintJobDto {
  @IsEnum(PrintTarget)
  target!: PrintTarget;
}

export class ClaimPrintJobsDto {
  @IsString()
  restaurantSlug!: string;

  @IsString()
  token!: string;

  @IsOptional()
  @IsString()
  agentName?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  limit?: number;
}

export class ReportPrintJobResultDto {
  @IsString()
  restaurantSlug!: string;

  @IsString()
  token!: string;

  @IsEnum(PrintJobStatus)
  status!: PrintJobStatus;

  @IsOptional()
  @IsString()
  errorMessage?: string;
}

export class PairAgentDto {
  @IsString()
  restaurantSlug!: string;

  @IsString()
  pairingCode!: string;

  @IsOptional()
  @IsString()
  agentName?: string;
}
