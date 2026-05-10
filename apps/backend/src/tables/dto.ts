import { IsBoolean, IsInt, IsOptional, IsString } from 'class-validator';

export class UpsertTableDto {
  @IsInt()
  number!: number;

  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
