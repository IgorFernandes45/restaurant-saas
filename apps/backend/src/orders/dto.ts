import { OrderItemStatus, OrderType, ProductSector, OrderSource } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsEnum, IsInt, IsNumber, IsObject, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

export class CreateOrderItemExtraDto {
  @IsString()
  name!: string;

  @IsNumber()
  price!: number;
}

export class CreateOrderItemDto {
  @IsString()
  productId!: string;

  @IsInt()
  quantity!: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemExtraDto)
  extras?: CreateOrderItemExtraDto[];
}

export class CreateOrderDto {
  @IsEnum(OrderType)
  type!: OrderType;

  @IsOptional()
  @IsString()
  tableId?: string;

  @IsOptional()
  @IsInt()
  tableNumber?: number;

  @IsOptional()
  @IsString()
  qrCodeToken?: string;

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsEnum(OrderSource)
  source?: OrderSource;

  @IsOptional()
  @IsBoolean()
  serviceFeeApplied?: boolean;

  @IsOptional()
  @IsString()
  waiterName?: string;

  @IsOptional()
  @IsString()
  waiterId?: string;

  @IsOptional()
  @IsObject()
  address?: {
    customerName: string;
    phone: string;
    zipCode: string;
    street: string;
    number: string;
    complement?: string;
    district: string;
    city: string;
    state: string;
    reference?: string;
  };

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items!: CreateOrderItemDto[];
}

export class UpdateOrderItemStatusDto {
  @IsEnum(ProductSector)
  sector!: ProductSector;

  @IsEnum(OrderItemStatus)
  status!: OrderItemStatus;
}

export class UpdateOrderItemDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateOrderDto extends CreateOrderDto {}

export class CloseOrderDto {
  @IsString()
  paymentMethod!: string;

  @IsOptional()
  @IsNumber()
  paidAmount?: number;

  @IsOptional()
  @IsNumber()
  changeAmount?: number;

  @IsOptional()
  @IsBoolean()
  includeServiceFee?: boolean;

  @IsOptional()
  @IsBoolean()
  includeCouvert?: boolean;
}

export class TransferOrderTableDto {
  @IsOptional()
  @IsString()
  targetTableId?: string;

  @IsOptional()
  @IsInt()
  targetTableNumber?: number;
}

export class PartialCloseItemDto {
  @IsString()
  orderItemId!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;
}

export class PartialCloseOrderDto {
  @IsString()
  paymentMethod!: string;

  @IsOptional()
  @IsNumber()
  paidAmount?: number;

  @IsOptional()
  @IsString()
  customerLabel?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PartialCloseItemDto)
  items!: PartialCloseItemDto[];
}

export class SplitPreviewDto {
  @IsOptional()
  @IsInt()
  @Min(2)
  people?: number;

  @IsOptional()
  @IsNumber()
  customServiceFeePercent?: number;
}

export class RequestBillDto {
  @IsOptional()
  @IsEnum(OrderSource)
  source?: OrderSource;

  @IsOptional()
  @IsString()
  qrCodeToken?: string;

  @IsOptional()
  @IsString()
  requesterName?: string;

  @IsOptional()
  @IsString()
  waiterId?: string;

  @IsOptional()
  @IsString()
  waiterName?: string;

  @IsOptional()
  @IsString()
  customerName?: string;
}
