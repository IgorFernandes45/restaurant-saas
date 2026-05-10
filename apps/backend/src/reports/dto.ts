import { OrderSource, ProductSector } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

const sourceValues = ['ALL', ...Object.values(OrderSource)] as const;
const sectorValues = ['ALL', ...Object.values(ProductSector)] as const;

export type ReportSourceFilter = (typeof sourceValues)[number];
export type ReportSectorFilter = (typeof sectorValues)[number];

export class ReportsOverviewQueryDto {
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'month deve estar no formato YYYY-MM',
  })
  month?: string;

  @IsOptional()
  @IsIn(sourceValues)
  source?: ReportSourceFilter;

  @IsOptional()
  @IsIn(sectorValues)
  sector?: ReportSectorFilter;

  @IsOptional()
  @IsString()
  waiterId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(3)
  @Max(50)
  top?: number;
}

export class UpdateAutoCloseConfigDto {
  @IsBoolean()
  autoCloseEnabled!: boolean;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'autoCloseTime deve estar no formato HH:mm',
  })
  autoCloseTime!: string;
}
