import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash } from 'crypto';
import {
  OrderItemStatus,
  OrderSource,
  OrderStatus,
  OrderType,
  Prisma,
  ProductSector,
  UserRole,
} from '@prisma/client';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { PrintingService } from '../printing/printing.service';
import { SettingsService } from '../settings/settings.service';
import { WsEventsGateway } from '../sockets/ws-events.gateway';
import {
  CloseOrderDto,
  CreateOrderDto,
  PartialCloseOrderDto,
  RequestBillDto,
  SplitPreviewDto,
  TransferOrderTableDto,
  UpdateOrderDto,
  UpdateOrderItemDto,
  UpdateOrderItemStatusDto,
} from './dto';

type Actor = { id?: string; sub?: string; name?: string; role?: string } | undefined;
type MutationOptions = { lite?: boolean };
type BillingConfig = {
  serviceFeePercent: number;
  serviceFeeDefaultEnabled: boolean;
  couvertEnabled: boolean;
  couvertValue: number;
  couvertLabel: string;
};
type LaunchPrintItem = {
  productName: string;
  quantity: number;
  notes?: string;
  sector: ProductSector;
  extras: Array<{ name: string; price: number }>;
};

type OpenCommandProjection = {
  id: string;
  source: OrderSource;
  notes: string | null;
  customerName: string | null;
  customerPhone: string | null;
  createdByUserId: string | null;
  createdByUserName: string | null;
  commandNumber: number | null;
  status: OrderStatus;
  type: OrderType;
};

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);
  private readonly commandSummaryCacheTtlSeconds = 12;
  private readonly commandSummaryVersionTtlSeconds = 86_400;
  private readonly commandSummaryVersionThrottleMs = 5_000;
  private readonly openCommandCacheTtlSeconds = 180;
  private readonly commandSummaryVersionBumps = new Map<string, number>();
  private readonly orderFullInclude = { table: true, address: true, items: true, createdByUser: true } as const;
  private readonly orderLiteSelect = {
    id: true,
    code: true,
    commandNumber: true,
    status: true,
    source: true,
    type: true,
    createdByUserName: true,
    customerName: true,
    subtotal: true,
    total: true,
    billRequestedAt: true,
    billRequestedBySource: true,
    billRequestedByName: true,
    createdAt: true,
    updatedAt: true,
  } as const;
  private readonly openCommandSelect = {
    id: true,
    source: true,
    notes: true,
    customerName: true,
    customerPhone: true,
    createdByUserId: true,
    createdByUserName: true,
    commandNumber: true,
    status: true,
    type: true,
  } as const;
  private readonly openOrderStatuses = [
    OrderStatus.RECEIVED,
    OrderStatus.PREPARING,
    OrderStatus.READY,
    OrderStatus.OUT_FOR_DELIVERY,
  ] as const;
  private readonly productCache = new Map<
    string,
    { expiresAt: number; product: { id: string; name: string; price: Prisma.Decimal; sector: ProductSector } }
  >();
  private readonly productCacheTtlMs = 8_000;
  private readonly billingConfigCache = new Map<string, { expiresAt: number; config: BillingConfig }>();
  private readonly billingConfigCacheTtlMs = 30_000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ws: WsEventsGateway,
    private readonly printingService: PrintingService,
    private readonly cache: CacheService,
    private readonly settingsService: SettingsService,
  ) {}

  findAll(restaurantId: string) {
    return this.prisma.order.findMany({
      where: { restaurantId },
      include: { table: true, address: true, items: true, createdByUser: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  findOne(restaurantId: string, orderId: string) {
    return this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { table: true, address: true, items: true, createdByUser: true },
    });
  }

  async findOpenCommands(restaurantId: string, options?: { summary?: boolean }) {
    if (options?.summary) {
      const version = await this.getCommandSummaryVersion(restaurantId);
      const cacheKey = this.commandSummaryCacheKey(restaurantId, version);
      return this.cache.getOrSetJson(cacheKey, this.commandSummaryCacheTtlSeconds, async () => {
        const commands = await this.prisma.order.findMany({
          where: {
            restaurantId,
            type: OrderType.DINE_IN,
            status: { in: [...this.openOrderStatuses] },
          },
          distinct: ['commandNumber'],
          select: {
            id: true,
            commandNumber: true,
            status: true,
            source: true,
            createdByUserName: true,
            total: true,
            billRequestedAt: true,
            billRequestedBySource: true,
            billRequestedByName: true,
          },
          orderBy: [{ commandNumber: 'asc' }, { createdAt: 'desc' }],
        });
        return commands.map((command) => ({
          ...command,
          table: command.commandNumber ? { number: command.commandNumber } : null,
        }));
      });
    }

    return this.prisma.order.findMany({
      where: {
        restaurantId,
        type: OrderType.DINE_IN,
        status: { in: [...this.openOrderStatuses] },
      },
      include: { table: true, items: true, createdByUser: true },
      orderBy: [{ commandNumber: 'asc' }, { createdAt: 'desc' }],
    });
  }

  findOpenByTable(restaurantId: string, tableNumber: number) {
    return this.prisma.order.findFirst({
      where: {
        restaurantId,
        type: OrderType.DINE_IN,
        commandNumber: tableNumber,
        status: { in: [...this.openOrderStatuses] },
      },
      select: {
        id: true,
        commandNumber: true,
        status: true,
        source: true,
        createdByUserName: true,
        customerName: true,
        subtotal: true,
        serviceFeeApplied: true,
        serviceFeePercent: true,
        serviceFeeAmount: true,
        couvertAmount: true,
        billRequestedAt: true,
        billRequestedBySource: true,
        billRequestedByName: true,
        total: true,
        table: {
          select: {
            number: true,
          },
        },
        items: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            productName: true,
            quantity: true,
            total: true,
            status: true,
            notes: true,
            sector: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOpenByTablePublic(restaurantSlug: string, tableNumber: number, tableToken?: string) {
    const restaurantId = await this.resolveRestaurantIdBySlug(restaurantSlug);
    await this.assertPublicTableQrToken(restaurantId, tableNumber, tableToken);
    return this.findOpenByTable(restaurantId, tableNumber);
  }

  findProductionQueue(restaurantId: string, sector: ProductSector) {
    return this.prisma.order.findMany({
      where: {
        restaurantId,
        items: {
          some: { sector, status: { in: [OrderItemStatus.NEW, OrderItemStatus.PREPARING] } },
        },
        status: { not: OrderStatus.CANCELLED },
      },
      include: {
        table: { select: { number: true } },
        items: {
          where: { sector, status: { in: [OrderItemStatus.NEW, OrderItemStatus.PREPARING, OrderItemStatus.READY] } },
          select: {
            id: true,
            quantity: true,
            productName: true,
            notes: true,
            sector: true,
            status: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async requestBillPublic(
    restaurantSlug: string,
    tableNumber: number,
    dto: RequestBillDto,
    tableToken?: string,
  ) {
    const restaurantId = await this.resolveRestaurantIdBySlug(restaurantSlug);
    const qrCodeToken = dto.qrCodeToken?.trim() || tableToken?.trim() || undefined;
    await this.assertPublicTableQrToken(restaurantId, tableNumber, qrCodeToken);

    const order = await this.prisma.order.findFirst({
      where: {
        restaurantId,
        type: OrderType.DINE_IN,
        commandNumber: tableNumber,
        status: { in: [...this.openOrderStatuses] },
      },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
    });
    if (!order) throw new NotFoundException('Comanda aberta nao encontrada para a mesa');

    const source = dto.source === OrderSource.WAITER ? OrderSource.WAITER : OrderSource.CUSTOMER_QR;
    const requesterName =
      dto.requesterName?.trim() ||
      dto.waiterName?.trim() ||
      dto.customerName?.trim() ||
      (source === OrderSource.WAITER ? 'Garcom' : 'Cliente QR');

    return this.markBillRequested(restaurantId, order.id, source, requesterName);
  }

  async requestBill(restaurantId: string, orderId: string, actor?: Actor, dto?: RequestBillDto) {
    const source = actor?.role === UserRole.WAITER ? OrderSource.WAITER : OrderSource.ADMIN;
    const requesterName = dto?.requesterName?.trim() || actor?.name || (source === OrderSource.WAITER ? 'Garcom' : 'Restaurante');
    return this.markBillRequested(restaurantId, orderId, source, requesterName);
  }

  async createPublic(restaurantSlug: string, dto: CreateOrderDto, options?: MutationOptions) {
    const restaurantId = await this.resolveRestaurantIdBySlug(restaurantSlug);
    const customerName = dto.customerName?.trim() || dto.address?.customerName?.trim();

    if (dto.source === OrderSource.CUSTOMER_QR && !customerName) {
      throw new BadRequestException('Informe o nome do cliente');
    }
    if (dto.source === OrderSource.WAITER && !dto.waiterId) {
      throw new BadRequestException('Garcom nao identificado');
    }

    const source =
      dto.source === OrderSource.WAITER && dto.waiterId
        ? OrderSource.WAITER
        : OrderSource.CUSTOMER_QR;
    const qrCodeToken = dto.qrCodeToken?.trim() || undefined;

    if (dto.type === OrderType.DINE_IN) {
      await this.assertPublicTableQrToken(restaurantId, dto.tableNumber, qrCodeToken);
    }

    return this.create(
      restaurantId,
      { ...dto, customerName: customerName || dto.customerName, qrCodeToken, source },
      undefined,
      options,
    );
  }

  async create(restaurantId: string, dto: CreateOrderDto, actor?: Actor, options?: MutationOptions) {
    if (dto.type === OrderType.DELIVERY) {
      await this.assertDeliveryEnabled(restaurantId);
    }

    const table = await this.resolveTable(restaurantId, dto);
    const productIds = Array.from(new Set(dto.items.map((item) => item.productId)));
    const productsById = await this.getProductsByIds(restaurantId, productIds);

    const launchItems: LaunchPrintItem[] = [];
    const mappedItems = dto.items.map((item) => {
      const product = productsById.get(item.productId);
      if (!product) throw new NotFoundException(`Produto ${item.productId} nao encontrado`);
      const normalizedExtras = (item.extras ?? []).map((extra) => ({
        name: extra.name,
        price: Number(extra.price),
      }));
      const extrasTotal = normalizedExtras.reduce((sum, extra) => sum + Number(extra.price), 0);
      const unitPrice = Number(product.price) + extrasTotal;
      launchItems.push({
        productName: product.name,
        quantity: item.quantity,
        notes: item.notes,
        sector: product.sector,
        extras: normalizedExtras,
      });
      return {
        restaurantId,
        productId: product.id,
        productName: product.name,
        productPrice: product.price,
        quantity: item.quantity,
        notes: item.notes,
        sector: product.sector,
        extrasJson: normalizedExtras as unknown as Prisma.InputJsonValue,
        total: unitPrice * item.quantity,
      };
    });

    const subtotal = mappedItems.reduce((sum, item) => sum + Number(item.total), 0);
    const deliveryAddressInput =
      dto.type === OrderType.DELIVERY ? this.requireDeliveryAddress(dto.address) : dto.address ?? null;

    const source =
      dto.source ??
      (actor?.role === 'WAITER'
        ? OrderSource.WAITER
        : actor?.role === 'ADMIN'
        ? OrderSource.ADMIN
        : OrderSource.CUSTOMER_QR);

    let createdByUserId = this.resolveActorUserId(actor);
    let createdByName =
      actor?.name ??
      dto.waiterName ??
      (source === OrderSource.CUSTOMER_QR ? 'Cliente QR' : 'Operador interno');

    if (!createdByUserId && source === OrderSource.WAITER && dto.waiterId) {
      const waiter = await this.prisma.user.findFirst({
        where: {
          id: dto.waiterId,
          restaurantId,
          role: UserRole.WAITER,
          isActive: true,
        },
        select: { id: true, name: true },
      });
      if (waiter) {
        createdByUserId = waiter.id;
        createdByName = waiter.name;
      }
    }

    if (!createdByUserId && source === OrderSource.WAITER) {
      throw new BadRequestException('Lancamento de garcom requer identificacao valida');
    }

    const currentTableNumber = table?.number ?? dto.tableNumber ?? null;
    if (dto.type === OrderType.DINE_IN && currentTableNumber) {
      const cachedOpenCommand = await this.getCachedOpenCommand(restaurantId, currentTableNumber);
      const appended = cachedOpenCommand
        ? await this.tryAppendToOpenDineInOrder({
            restaurantId,
            tableNumber: currentTableNumber,
            openCommand: cachedOpenCommand,
            dto,
            mappedItems,
            subtotal,
            source,
            createdByUserId,
            createdByName,
            options,
          })
        : null;
      const dineIn = appended
        ? appended
        : await this.createDineInWithTableLock({
            restaurantId,
            tableId: table?.id ?? dto.tableId ?? null,
            tableNumber: currentTableNumber,
            dto,
            mappedItems,
            subtotal,
            source,
            createdByUserId,
            createdByName,
            options,
            billingConfig: await this.getBillingConfig(restaurantId),
          });
      const order = dineIn.order;

      if (dineIn.created) {
        if (options?.lite) {
          this.ws.emitRestaurant(restaurantId, 'orders:new', order);
          this.emitLaunchTicketsFromItems(restaurantId, order, launchItems);
          this.ws.emitRestaurant(restaurantId, 'client:status', {
            orderId: order.id,
            status: order.status,
            commandNumber: order.commandNumber,
          });
        } else {
          this.broadcast(restaurantId, order);
        }
      } else {
        this.ws.emitRestaurant(restaurantId, 'orders:updated', order);
        if (options?.lite) {
          this.emitLaunchTicketsFromItems(restaurantId, order, launchItems);
        } else {
          this.ws.emitRestaurant(restaurantId, 'kitchen:new', this.toKitchenTicket(order, ProductSector.KITCHEN));
          this.ws.emitRestaurant(restaurantId, 'bar:new', this.toKitchenTicket(order, ProductSector.BAR));
        }
        this.ws.emitRestaurant(restaurantId, 'client:status', {
          orderId: order.id,
          status: order.status,
          commandNumber: order.commandNumber,
        });
      }

      void this.cacheOpenCommand(restaurantId, currentTableNumber, dineIn.snapshot);
      void this.invalidateCommandSummary(restaurantId);
      void this.safeEnqueuePrintJobs(restaurantId, order, launchItems);
      return options?.lite ? this.toOrderLite(order) : order;
    }

    const [deliveryFee, billingConfig] = await Promise.all([
      dto.type === OrderType.DELIVERY
        ? this.resolveDeliveryFeeForAddress(restaurantId, deliveryAddressInput)
        : Promise.resolve(0),
      this.getBillingConfig(restaurantId),
    ]);
    const charges = this.computeTotals({
      type: dto.type,
      subtotal,
      deliveryFee,
      serviceFeeApplied: false,
      serviceFeePercent: billingConfig.serviceFeePercent,
      couvertEnabled: false,
      couvertValue: billingConfig.couvertValue,
    });

    const order = await this.prisma.$transaction(async (tx) => {
      const address = deliveryAddressInput
        ? await tx.address.create({ data: { restaurantId, ...deliveryAddressInput } })
        : null;
      const nextCode = await this.nextOrderCodeTx(tx, restaurantId);
      const createData = {
        restaurantId,
        code: nextCode,
        commandNumber: dto.type === OrderType.DINE_IN ? currentTableNumber : null,
        source,
        createdByUserId,
        createdByUserName: createdByName,
        type: dto.type,
        tableId: table?.id ?? dto.tableId,
        addressId: address?.id,
        customerName: dto.customerName ?? dto.address?.customerName,
        customerPhone: dto.customerPhone ?? dto.address?.phone,
        notes: dto.notes,
        subtotal: charges.subtotal,
        deliveryFee: charges.deliveryFee,
        serviceFeeApplied: charges.serviceFeeApplied,
        serviceFeePercent: charges.serviceFeePercent,
        serviceFeeAmount: charges.serviceFeeAmount,
        couvertAmount: charges.couvertAmount,
        total: charges.total,
        items: { createMany: { data: mappedItems } },
      };
      return options?.lite
        ? tx.order.create({
            data: createData,
            select: this.orderLiteSelect,
          })
        : tx.order.create({
            data: createData,
            include: this.orderFullInclude,
          });
    });

    if (options?.lite) {
      this.ws.emitRestaurant(restaurantId, 'orders:new', order);
      this.emitLaunchTicketsFromItems(restaurantId, order, launchItems);
      this.ws.emitRestaurant(restaurantId, 'client:status', {
        orderId: order.id,
        status: order.status,
        commandNumber: order.commandNumber,
      });
    } else {
      this.broadcast(restaurantId, order);
    }
    if (dto.type === OrderType.DINE_IN && currentTableNumber && order.id) {
      void this.cacheOpenCommand(restaurantId, currentTableNumber, {
        id: order.id,
        source: source,
        notes: dto.notes ?? null,
        customerName: dto.customerName ?? dto.address?.customerName ?? null,
        customerPhone: dto.customerPhone ?? dto.address?.phone ?? null,
        createdByUserId: createdByUserId ?? null,
        createdByUserName: createdByName ?? null,
        commandNumber: currentTableNumber,
        status: OrderStatus.RECEIVED,
        type: OrderType.DINE_IN,
      });
    }
    void this.invalidateCommandSummary(restaurantId);
    void this.safeEnqueuePrintJobs(restaurantId, order, launchItems);
    return options?.lite ? this.toOrderLite(order) : order;
  }

  async update(restaurantId: string, orderId: string, dto: UpdateOrderDto, actor?: Actor, options?: MutationOptions) {
    const existing = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { items: true, table: true, address: true, createdByUser: true },
    });
    if (!existing) throw new NotFoundException('Comanda nao encontrada');
    this.assertOrderEditable(existing.status);

    const table = await this.resolveTable(restaurantId, dto);
    const productsById = await this.getProductsByIds(
      restaurantId,
      Array.from(new Set(dto.items.map((item) => item.productId))),
    );
    const launchItems: LaunchPrintItem[] = [];
    const mappedItems = dto.items.map((item) => {
      const product = productsById.get(item.productId);
      if (!product) throw new NotFoundException(`Produto ${item.productId} nao encontrado`);
      const normalizedExtras = (item.extras ?? []).map((extra) => ({
        name: extra.name,
        price: Number(extra.price),
      }));
      const extrasTotal = normalizedExtras.reduce((sum, extra) => sum + Number(extra.price), 0);
      const unitPrice = Number(product.price) + extrasTotal;

      launchItems.push({
        productName: product.name,
        quantity: item.quantity,
        notes: item.notes,
        sector: product.sector,
        extras: normalizedExtras,
      });

      return {
        restaurantId,
        orderId: existing.id,
        productId: product.id,
        productName: product.name,
        productPrice: product.price,
        quantity: item.quantity,
        notes: item.notes,
        sector: product.sector,
        extrasJson: normalizedExtras as unknown as Prisma.InputJsonValue,
        total: unitPrice * item.quantity,
      };
    });

    const subtotal = mappedItems.reduce((sum, item) => sum + Number(item.total), 0);
    const billingConfig = await this.getBillingConfig(restaurantId);
    const currentTableNumber = table?.number ?? dto.tableNumber ?? existing.commandNumber ?? null;

    if (dto.type === OrderType.DINE_IN && currentTableNumber != null) {
      const openOnTarget = await this.prisma.order.findFirst({
        where: {
          restaurantId,
          id: { not: existing.id },
          type: OrderType.DINE_IN,
          commandNumber: currentTableNumber,
          status: { in: [...this.openOrderStatuses] },
        },
        select: { id: true, commandNumber: true },
      });
      if (openOnTarget) {
        throw new BadRequestException(
          `Mesa ${currentTableNumber} ja possui comanda aberta (${openOnTarget.commandNumber})`,
        );
      }
    }

    let addressId = existing.addressId;
    let effectiveDeliveryAddress: CreateOrderDto['address'] | null = dto.address ?? null;

    if (dto.address) {
      if (existing.addressId) {
        await this.prisma.address.update({
          where: { id: existing.addressId },
          data: { ...dto.address, restaurantId },
        });
      } else {
        const address = await this.prisma.address.create({ data: { ...dto.address, restaurantId } });
        addressId = address.id;
      }
    }

    if (dto.type === OrderType.DELIVERY) {
      if (!effectiveDeliveryAddress && existing.addressId) {
        const existingAddress = await this.prisma.address.findFirst({
          where: { id: existing.addressId, restaurantId },
          select: {
            customerName: true,
            phone: true,
            zipCode: true,
            street: true,
            number: true,
            complement: true,
            district: true,
            city: true,
            state: true,
            reference: true,
          },
        });
        if (existingAddress) {
          effectiveDeliveryAddress = existingAddress;
        }
      }

      effectiveDeliveryAddress = this.requireDeliveryAddress(effectiveDeliveryAddress);
      if (!addressId) {
        const createdAddress = await this.prisma.address.create({
          data: { restaurantId, ...effectiveDeliveryAddress },
        });
        addressId = createdAddress.id;
      }
    }

    const deliveryFee =
      dto.type === OrderType.DELIVERY
        ? await this.resolveDeliveryFeeForAddress(restaurantId, effectiveDeliveryAddress)
        : 0;

    await this.prisma.$transaction(async (tx) => {
      await tx.orderItem.deleteMany({ where: { orderId: existing.id, restaurantId } });
      if (mappedItems.length) {
        await tx.orderItem.createMany({ data: mappedItems });
      }
    });
    const nextCharges = this.computeTotals({
      type: dto.type,
      subtotal,
      deliveryFee,
      serviceFeeApplied: false,
      serviceFeePercent: billingConfig.serviceFeePercent,
      couvertEnabled: false,
      couvertValue: billingConfig.couvertValue,
    });

    const updated = await this.prisma.order.update({
      where: { id: existing.id },
      data: {
        type: dto.type,
        tableId: dto.type === OrderType.DINE_IN ? table?.id ?? existing.tableId : null,
        commandNumber: dto.type === OrderType.DINE_IN ? currentTableNumber : null,
        addressId: dto.type === OrderType.DELIVERY ? addressId : existing.addressId,
        customerName: dto.customerName ?? dto.address?.customerName ?? existing.customerName,
        customerPhone: dto.customerPhone ?? dto.address?.phone ?? existing.customerPhone,
        notes: dto.notes ?? existing.notes,
        status: OrderStatus.RECEIVED,
        source: existing.source,
        subtotal: nextCharges.subtotal,
        deliveryFee: nextCharges.deliveryFee,
        serviceFeeApplied: nextCharges.serviceFeeApplied,
        serviceFeePercent: nextCharges.serviceFeePercent,
        serviceFeeAmount: nextCharges.serviceFeeAmount,
        couvertAmount: nextCharges.couvertAmount,
        total: nextCharges.total,
        billRequestedAt: null,
        billRequestedBySource: null,
        billRequestedByName: null,
      },
      include: { table: true, address: true, items: true, createdByUser: true },
    });

    this.ws.emitRestaurant(restaurantId, 'orders:updated', updated);
    this.ws.emitRestaurant(restaurantId, 'kitchen:ticket', this.toKitchenTicket(updated, ProductSector.KITCHEN));
    this.ws.emitRestaurant(restaurantId, 'bar:ticket', this.toKitchenTicket(updated, ProductSector.BAR));
    this.ws.emitRestaurant(restaurantId, 'client:status', {
      orderId: updated.id,
      status: updated.status,
      commandNumber: updated.commandNumber,
    });
    void this.safeEnqueuePrintJobs(restaurantId, updated, launchItems);
    return options?.lite ? this.toOrderLite(updated) : updated;
  }

  async updateItem(restaurantId: string, orderId: string, orderItemId: string, dto: UpdateOrderItemDto) {
    if (dto.quantity == null && dto.notes == null) {
      throw new BadRequestException('Informe quantidade ou observacao para editar o item');
    }

    const order = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { table: true, address: true, items: true, createdByUser: true },
    });
    if (!order) throw new NotFoundException('Comanda nao encontrada');
    this.assertOrderEditable(order.status);

    const targetItem = order.items.find((item) => item.id === orderItemId);
    if (!targetItem) throw new NotFoundException('Item da comanda nao encontrado');
    if (targetItem.status === OrderItemStatus.CANCELLED || targetItem.status === OrderItemStatus.DELIVERED) {
      throw new BadRequestException('Item entregue/cancelado nao pode ser editado');
    }

    const hasQuantity = dto.quantity != null;
    const nextQuantity = hasQuantity ? Number(dto.quantity) : targetItem.quantity;
    const unitPrice = Number(targetItem.total) / targetItem.quantity;
    const nextTotal = Number((unitPrice * nextQuantity).toFixed(2));

    await this.prisma.orderItem.update({
      where: { id: targetItem.id },
      data: {
        quantity: hasQuantity ? nextQuantity : targetItem.quantity,
        total: hasQuantity ? nextTotal : targetItem.total,
        notes: dto.notes != null ? dto.notes : targetItem.notes,
      },
    });

    const updatedItems = await this.prisma.orderItem.findMany({
      where: { orderId, restaurantId },
      orderBy: { createdAt: 'asc' },
    });
    const activeSubtotal = updatedItems
      .filter((item) => item.status !== OrderItemStatus.CANCELLED)
      .reduce((sum, item) => sum + Number(item.total), 0);
    const billingConfig = await this.getBillingConfig(restaurantId);
    const nextCharges = this.computeTotals({
      type: order.type,
      subtotal: activeSubtotal,
      deliveryFee: Number(order.deliveryFee),
      serviceFeeApplied: false,
      serviceFeePercent: billingConfig.serviceFeePercent,
      couvertEnabled: false,
      couvertValue: billingConfig.couvertValue,
    });

    const updatedOrder = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        subtotal: nextCharges.subtotal,
        deliveryFee: nextCharges.deliveryFee,
        serviceFeeApplied: nextCharges.serviceFeeApplied,
        serviceFeePercent: nextCharges.serviceFeePercent,
        serviceFeeAmount: nextCharges.serviceFeeAmount,
        couvertAmount: nextCharges.couvertAmount,
        total: nextCharges.total,
      },
      include: { table: true, address: true, items: true, createdByUser: true },
    });

    this.ws.emitRestaurant(restaurantId, 'orders:updated', updatedOrder);
    this.ws.emitRestaurant(restaurantId, 'kitchen:ticket', this.toKitchenTicket(updatedOrder, ProductSector.KITCHEN));
    this.ws.emitRestaurant(restaurantId, 'bar:ticket', this.toKitchenTicket(updatedOrder, ProductSector.BAR));
    void this.invalidateCommandSummary(restaurantId);
    return updatedOrder;
  }

  async splitPreview(restaurantId: string, orderId: string, dto: SplitPreviewDto) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { items: true, table: true },
    });
    if (!order) throw new NotFoundException('Comanda nao encontrada');

    const people = Math.max(dto.people ?? 2, 2);
    const serviceFeePercent = dto.customServiceFeePercent ?? 0;
    const serviceFee = Number(order.total) * (serviceFeePercent / 100);
    const totalWithFee = Number(order.total) + serviceFee;
    const amountPerPerson = totalWithFee / people;

    return {
      orderId: order.id,
      commandNumber: order.commandNumber,
      people,
      subtotal: Number(order.total),
      serviceFeePercent,
      serviceFee,
      totalWithFee,
      amountPerPerson,
      roundedSuggestions: [Number(amountPerPerson.toFixed(2)), Number(Math.ceil(amountPerPerson).toFixed(2))],
      itemPreview: order.items.map((item) => ({
        orderItemId: item.id,
        name: item.productName,
        quantity: item.quantity,
        total: Number(item.total),
      })),
    };
  }

  async partialClose(restaurantId: string, orderId: string, dto: PartialCloseOrderDto, actor?: Actor) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { items: true, table: true, address: true, createdByUser: true },
    });
    if (!order) throw new NotFoundException('Comanda nao encontrada');

    const selectedItems = dto.items.map((selected) => {
      const item = order.items.find((candidate) => candidate.id === selected.orderItemId);
      if (!item) throw new NotFoundException(`Item ${selected.orderItemId} nao encontrado na comanda`);
      const qty = Math.min(selected.quantity ?? item.quantity, item.quantity);
      const unitPrice = Number(item.total) / item.quantity;
      return {
        orderItemId: item.id,
        name: item.productName,
        quantity: qty,
        unitPrice,
        total: Number((unitPrice * qty).toFixed(2)),
      };
    });

    const partialTotal = selectedItems.reduce((sum, item) => sum + item.total, 0);
    const paidAmount = dto.paidAmount ?? partialTotal;
    const orderPaid = Number(order.paidAmount ?? 0) + paidAmount;
    const remainingBalance = Math.max(Number(order.total) - orderPaid, 0);
    const actorLabel = actor?.name ?? 'Operador';
    const note = `[PARCIAL ${new Date().toISOString()}] ${dto.customerLabel ?? 'Cliente'} pagou R$ ${paidAmount.toFixed(
      2,
    )} via ${dto.paymentMethod} para ${selectedItems.length} item(ns). Registro por ${actorLabel}.`;
    const nextStatus = remainingBalance <= 0 ? OrderStatus.DELIVERED : order.status;

    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        paidAmount: orderPaid,
        paymentMethod: remainingBalance <= 0 ? dto.paymentMethod : order.paymentMethod,
        closedAt: remainingBalance <= 0 ? new Date() : order.closedAt,
        closedByUserId: remainingBalance <= 0 ? this.resolveActorUserId(actor) : order.closedByUserId,
        closedByUserName: remainingBalance <= 0 ? actor?.name ?? order.closedByUserName : order.closedByUserName,
        status: nextStatus,
        notes: [order.notes, note].filter(Boolean).join(' | '),
      },
      include: { table: true, address: true, items: true, createdByUser: true },
    });

    this.ws.emitRestaurant(restaurantId, 'orders:partial-closed', {
      orderId: updated.id,
      commandNumber: updated.commandNumber,
      paidAmount: orderPaid,
      remainingBalance,
      paymentMethod: dto.paymentMethod,
      actorName: actorLabel,
    });

    if (remainingBalance <= 0) {
      if (updated.commandNumber) {
        void this.clearOpenCommandCache(restaurantId, updated.commandNumber);
      }
      this.ws.emitRestaurant(restaurantId, 'client:status', {
        orderId: updated.id,
        status: updated.status,
        commandNumber: updated.commandNumber,
      });
    }
    void this.invalidateCommandSummary(restaurantId);

    return {
      order: updated,
      settlement: {
        customerLabel: dto.customerLabel ?? 'Cliente',
        paymentMethod: dto.paymentMethod,
        paidAmount,
        selectedItems,
        partialTotal,
        remainingBalance,
        isFullyPaid: remainingBalance <= 0,
      },
    };
  }

  async close(restaurantId: string, orderId: string, dto: CloseOrderDto, actor?: Actor) {
    const existing = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { items: true, table: true, createdByUser: true, address: true },
    });
    if (!existing) throw new NotFoundException('Comanda nao encontrada');

    const billingConfig = await this.getBillingConfig(restaurantId);
    const includeServiceFee =
      existing.type === OrderType.DINE_IN ? dto.includeServiceFee ?? billingConfig.serviceFeeDefaultEnabled : false;
    const includeCouvert =
      existing.type === OrderType.DINE_IN ? dto.includeCouvert ?? billingConfig.couvertEnabled : false;
    const closedTotals = this.computeTotals({
      type: existing.type,
      subtotal: Number(existing.subtotal),
      deliveryFee: Number(existing.deliveryFee),
      serviceFeeApplied: includeServiceFee,
      serviceFeePercent: billingConfig.serviceFeePercent,
      couvertEnabled: includeCouvert,
      couvertValue: billingConfig.couvertValue,
    });

    await this.prisma.orderItem.updateMany({
      where: {
        restaurantId,
        orderId,
        status: { not: OrderItemStatus.CANCELLED },
      },
      data: { status: OrderItemStatus.DELIVERED },
    });

    const order = await this.prisma.order.update({
      where: { id: existing.id },
      data: {
        status: OrderStatus.DELIVERED,
        closedAt: new Date(),
        closedByUserId: this.resolveActorUserId(actor),
        closedByUserName: actor?.name ?? 'Operador',
        paymentMethod: dto.paymentMethod,
        subtotal: closedTotals.subtotal,
        deliveryFee: closedTotals.deliveryFee,
        serviceFeeApplied: closedTotals.serviceFeeApplied,
        serviceFeePercent: closedTotals.serviceFeePercent,
        serviceFeeAmount: closedTotals.serviceFeeAmount,
        couvertAmount: closedTotals.couvertAmount,
        total: closedTotals.total,
        paidAmount: dto.paidAmount ?? closedTotals.total,
        changeAmount: dto.changeAmount,
      },
      include: { table: true, address: true, items: true, createdByUser: true },
    });

    this.ws.emitRestaurant(restaurantId, 'orders:closed', order);
    if (existing.commandNumber) {
      void this.clearOpenCommandCache(restaurantId, existing.commandNumber);
    }
    void this.invalidateCommandSummary(restaurantId);
    this.ws.emitRestaurant(restaurantId, 'client:status', {
      orderId: order.id,
      status: order.status,
      commandNumber: order.commandNumber,
    });
    return order;
  }

  async transferTable(restaurantId: string, orderId: string, dto: TransferOrderTableDto, actor?: Actor) {
    const existing = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { table: true, items: true, createdByUser: true, address: true },
    });
    if (!existing) throw new NotFoundException('Comanda nao encontrada');

    const targetTable = dto.targetTableId
      ? await this.prisma.table.findFirst({ where: { id: dto.targetTableId, restaurantId } })
      : dto.targetTableNumber
      ? await this.prisma.table.findFirst({ where: { number: dto.targetTableNumber, restaurantId } })
      : null;
    if (!targetTable) throw new NotFoundException('Mesa destino nao encontrada');

    const order = await this.prisma.order.update({
      where: { id: existing.id },
      data: {
        tableId: targetTable.id,
        commandNumber: targetTable.number,
        notes: [
          existing.notes,
          actor?.name
            ? `Transferido por ${actor.name} para mesa ${targetTable.number}`
            : `Transferido para mesa ${targetTable.number}`,
        ]
          .filter(Boolean)
          .join(' | '),
      },
      include: { table: true, address: true, items: true, createdByUser: true },
    });

    if (existing.commandNumber && existing.commandNumber !== targetTable.number) {
      void this.clearOpenCommandCache(restaurantId, existing.commandNumber);
    }
    if (targetTable.number) {
      void this.cacheOpenCommand(restaurantId, targetTable.number, {
        id: order.id,
        source: order.source,
        notes: order.notes ?? null,
        customerName: order.customerName ?? null,
        customerPhone: order.customerPhone ?? null,
        createdByUserId: order.createdByUserId ?? null,
        createdByUserName: order.createdByUserName ?? null,
        commandNumber: order.commandNumber ?? targetTable.number,
        status: order.status,
        type: order.type,
      });
    }
    void this.invalidateCommandSummary(restaurantId);
    this.ws.emitRestaurant(restaurantId, 'orders:transferred', order);
    this.broadcast(restaurantId, order);
    return order;
  }

  async updateSectorStatus(restaurantId: string, orderId: string, dto: UpdateOrderItemStatusDto) {
    await this.prisma.orderItem.updateMany({
      where: {
        restaurantId,
        orderId,
        sector: dto.sector,
        status: { in: [OrderItemStatus.NEW, OrderItemStatus.PREPARING, OrderItemStatus.READY] },
      },
      data: { status: dto.status },
    });

    const items = await this.prisma.orderItem.findMany({ where: { orderId, restaurantId } });
    const nextOrderStatus = this.computeOrderStatus(items.map((item) => item.status));

    await this.prisma.order.updateMany({
      where: { id: orderId, restaurantId },
      data: { status: nextOrderStatus },
    });
    const order = await this.prisma.order.findFirstOrThrow({
      where: { id: orderId, restaurantId },
      include: { table: true, address: true, items: true, createdByUser: true },
    });

    this.ws.emitRestaurant(restaurantId, 'orders:updated', order);
    this.ws.emitRestaurant(restaurantId, 'kitchen:ticket', this.toKitchenTicket(order, ProductSector.KITCHEN));
    this.ws.emitRestaurant(restaurantId, 'bar:ticket', this.toKitchenTicket(order, ProductSector.BAR));
    void this.invalidateCommandSummary(restaurantId);
    return order;
  }

  async cancel(restaurantId: string, orderId: string, actor?: Actor) {
    const existing = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      select: { commandNumber: true },
    });
    await this.prisma.orderItem.updateMany({
      where: { orderId, restaurantId },
      data: { status: OrderItemStatus.CANCELLED },
    });
    await this.prisma.order.updateMany({
      where: { id: orderId, restaurantId },
      data: { status: OrderStatus.CANCELLED, createdByUserName: actor?.name ?? undefined },
    });
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { items: true, table: true, createdByUser: true },
    });
    if (existing?.commandNumber) {
      void this.clearOpenCommandCache(restaurantId, existing.commandNumber);
    }
    void this.invalidateCommandSummary(restaurantId);
    this.ws.emitRestaurant(restaurantId, 'orders:cancelled', order);
    return order;
  }

  async cancelItem(restaurantId: string, orderId: string, orderItemId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { table: true, address: true, items: true, createdByUser: true },
    });
    if (!order) throw new NotFoundException('Comanda nao encontrada');
    this.assertOrderEditable(order.status);

    const targetItem = order.items.find((item) => item.id === orderItemId);
    if (!targetItem) throw new NotFoundException('Item da comanda nao encontrado');

    await this.prisma.orderItem.update({
      where: { id: orderItemId },
      data: { status: OrderItemStatus.CANCELLED },
    });

    const updatedItems = await this.prisma.orderItem.findMany({
      where: { orderId, restaurantId },
      orderBy: { createdAt: 'asc' },
    });

    const activeSubtotal = updatedItems
      .filter((item) => item.status !== OrderItemStatus.CANCELLED)
      .reduce((sum, item) => sum + Number(item.total), 0);
    const nextStatus = activeSubtotal <= 0 ? OrderStatus.CANCELLED : order.status;
    const billingConfig = await this.getBillingConfig(restaurantId);
    const nextCharges = this.computeTotals({
      type: order.type,
      subtotal: activeSubtotal,
      deliveryFee: Number(order.deliveryFee),
      serviceFeeApplied: false,
      serviceFeePercent: billingConfig.serviceFeePercent,
      couvertEnabled: false,
      couvertValue: billingConfig.couvertValue,
    });

    const updatedOrder = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        subtotal: nextCharges.subtotal,
        deliveryFee: nextCharges.deliveryFee,
        serviceFeeApplied: nextCharges.serviceFeeApplied,
        serviceFeePercent: nextCharges.serviceFeePercent,
        serviceFeeAmount: nextCharges.serviceFeeAmount,
        couvertAmount: nextCharges.couvertAmount,
        total: nextCharges.total,
        status: nextStatus,
      },
      include: { table: true, address: true, items: true, createdByUser: true },
    });

    this.ws.emitRestaurant(restaurantId, 'orders:updated', updatedOrder);
    void this.invalidateCommandSummary(restaurantId);
    this.ws.emitRestaurant(restaurantId, 'client:status', {
      orderId: updatedOrder.id,
      status: updatedOrder.status,
      commandNumber: updatedOrder.commandNumber,
    });
    return updatedOrder;
  }

  async receipt(restaurantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { items: true, table: true, createdByUser: true, address: true },
    });
    if (!order) throw new NotFoundException('Comanda nao encontrada');

    const lines = [
      '================================',
      '          TICKET / COMANDA      ',
      '================================',
      `Pedido: #${order.code}`,
      `Comanda: ${order.commandNumber ?? '-'}`,
      `Mesa: ${order.table?.number ?? '-'}`,
      `Lancado por: ${order.createdByUserName ?? '-'}`,
      `Status: ${order.status}`,
      `Pagamento: ${order.paymentMethod ?? '-'}`,
      order.billRequestedAt
        ? `Conta solicitada por ${order.billRequestedByName ?? order.billRequestedBySource ?? 'Cliente'} em ${order.billRequestedAt.toLocaleString('pt-BR')}`
        : '',
      '--------------------------------',
      ...order.items.map((item) => `${item.quantity}x ${item.productName}${item.notes ? ` | Obs: ${item.notes}` : ''}`),
      '--------------------------------',
      `Subtotal: R$ ${Number(order.subtotal).toFixed(2)}`,
      `Entrega: R$ ${Number(order.deliveryFee).toFixed(2)}`,
      Number(order.couvertAmount) > 0 ? `Couvert: R$ ${Number(order.couvertAmount).toFixed(2)}` : '',
      Number(order.serviceFeeAmount) > 0
        ? `Taxa servico (${Number(order.serviceFeePercent).toFixed(2)}%): R$ ${Number(order.serviceFeeAmount).toFixed(2)}`
        : '',
      `Total: R$ ${Number(order.total).toFixed(2)}`,
      order.paidAmount ? `Pago: R$ ${Number(order.paidAmount).toFixed(2)}` : '',
      order.changeAmount ? `Troco: R$ ${Number(order.changeAmount).toFixed(2)}` : '',
      '================================',
    ].filter(Boolean);

    await this.prisma.order.update({ where: { id: order.id }, data: { isPrinted: true } });

    return {
      orderId: order.id,
      commandNumber: order.commandNumber,
      printableText: lines.join('\n'),
      lines,
    };
  }

  private async markBillRequested(
    restaurantId: string,
    orderId: string,
    source: OrderSource,
    requesterName: string,
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      select: { id: true, status: true },
    });
    if (!order) throw new NotFoundException('Comanda nao encontrada');
    this.assertOrderEditable(order.status);

    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        billRequestedAt: new Date(),
        billRequestedBySource: source,
        billRequestedByName: requesterName,
      },
      select: this.orderLiteSelect,
    });

    this.ws.emitRestaurant(restaurantId, 'orders:updated', updated);
    this.ws.emitRestaurant(restaurantId, 'orders:bill-requested', {
      orderId: updated.id,
      commandNumber: updated.commandNumber,
      billRequestedBySource: updated.billRequestedBySource,
      billRequestedByName: updated.billRequestedByName,
      billRequestedAt: updated.billRequestedAt,
    });
    void this.invalidateCommandSummary(restaurantId);
    return updated;
  }

  private async getBillingConfig(restaurantId: string): Promise<BillingConfig> {
    const now = Date.now();
    const cached = this.billingConfigCache.get(restaurantId);
    if (cached && cached.expiresAt > now) {
      return cached.config;
    }

    const settingsSelect = {
      serviceFeePercent: true,
      serviceFeeDefaultEnabled: true,
      couvertEnabled: true,
      couvertValue: true,
      couvertLabel: true,
    } as const;

    let settings = await this.prisma.restaurantSettings.findUnique({
      where: { restaurantId },
      select: settingsSelect,
    });

    if (!settings) {
      try {
        settings = await this.prisma.restaurantSettings.create({
          data: {
            restaurantId,
            serviceFeePercent: 10,
            serviceFeeDefaultEnabled: true,
            couvertEnabled: false,
            couvertValue: 0,
            couvertLabel: 'Couvert artistico',
          },
          select: settingsSelect,
        });
      } catch {
        settings = await this.prisma.restaurantSettings.findUnique({
          where: { restaurantId },
          select: settingsSelect,
        });
      }
    }

    const config: BillingConfig = {
      serviceFeePercent: Math.max(Number(settings?.serviceFeePercent || 10), 0),
      serviceFeeDefaultEnabled: settings?.serviceFeeDefaultEnabled ?? true,
      couvertEnabled: settings?.couvertEnabled ?? false,
      couvertValue: Math.max(Number(settings?.couvertValue || 0), 0),
      couvertLabel: settings?.couvertLabel || 'Couvert artistico',
    };

    this.billingConfigCache.set(restaurantId, {
      expiresAt: now + this.billingConfigCacheTtlMs,
      config,
    });

    return config;
  }

  private toOrderLite(order: any) {
    return {
      id: order.id,
      code: order.code,
      commandNumber: order.commandNumber ?? null,
      status: order.status,
      source: order.source,
      type: order.type,
      createdByUserName: order.createdByUserName ?? null,
      customerName: order.customerName ?? null,
      billRequestedAt: order.billRequestedAt ?? null,
      total: Number(order.total ?? 0),
      subtotal: Number(order.subtotal ?? 0),
      updatedAt: order.updatedAt ?? new Date().toISOString(),
    };
  }

  private isOpenStatus(status: OrderStatus) {
    return this.openOrderStatuses.includes(status as (typeof this.openOrderStatuses)[number]);
  }

  private async getCachedOpenCommand(restaurantId: string, tableNumber: number): Promise<OpenCommandProjection | null> {
    const cached = await this.cache.getJson<OpenCommandProjection>(this.openCommandByTableCacheKey(restaurantId, tableNumber));
    if (!cached) return null;
    if (cached.type !== OrderType.DINE_IN || cached.commandNumber !== tableNumber || !this.isOpenStatus(cached.status)) {
      return null;
    }
    return cached;
  }

  private async tryAppendToOpenDineInOrder(input: {
    restaurantId: string;
    tableNumber: number;
    openCommand: OpenCommandProjection;
    dto: CreateOrderDto;
    mappedItems: Array<{
      restaurantId: string;
      productId: string;
      productName: string;
      productPrice: Prisma.Decimal;
      quantity: number;
      notes?: string;
      sector: ProductSector;
      extrasJson: Prisma.InputJsonValue;
      total: number;
    }>;
    subtotal: number;
    source: OrderSource;
    createdByUserId?: string;
    createdByName: string;
    options?: MutationOptions;
  }): Promise<{ created: false; order: any; snapshot: OpenCommandProjection } | null> {
    return this.prisma.$transaction(async (tx) => {
      const notes = input.dto.notes
        ? [input.openCommand.notes, input.dto.notes].filter(Boolean).join(' | ')
        : input.openCommand.notes;
      const updateData = {
        status: OrderStatus.RECEIVED,
        subtotal: { increment: input.subtotal },
        total: { increment: input.subtotal },
        customerName: input.dto.customerName ?? input.openCommand.customerName,
        customerPhone: input.dto.customerPhone ?? input.openCommand.customerPhone,
        notes,
        source: input.source === OrderSource.WAITER ? OrderSource.WAITER : input.openCommand.source,
        createdByUserId: input.source === OrderSource.WAITER ? input.createdByUserId : input.openCommand.createdByUserId,
        createdByUserName: input.source === OrderSource.WAITER ? input.createdByName : input.openCommand.createdByUserName,
        billRequestedAt: null,
        billRequestedBySource: null,
        billRequestedByName: null,
      };

      const touched = await tx.order.updateMany({
        where: {
          id: input.openCommand.id,
          restaurantId: input.restaurantId,
          type: OrderType.DINE_IN,
          commandNumber: input.tableNumber,
          status: { in: [...this.openOrderStatuses] },
        },
        data: updateData,
      });
      if (touched.count === 0) {
        return null;
      }

      await tx.orderItem.createMany({
        data: input.mappedItems.map((item) => ({ ...item, orderId: input.openCommand.id })),
      });

      const order = input.options?.lite
        ? await tx.order.findFirst({
            where: { id: input.openCommand.id, restaurantId: input.restaurantId },
            select: this.orderLiteSelect,
          })
        : await tx.order.findFirst({
            where: { id: input.openCommand.id, restaurantId: input.restaurantId },
            include: this.orderFullInclude,
          });
      if (!order) {
        return null;
      }

      return {
        created: false,
        order,
        snapshot: {
          id: input.openCommand.id,
          source: input.source === OrderSource.WAITER ? OrderSource.WAITER : input.openCommand.source,
          notes: notes || null,
          customerName: input.dto.customerName ?? input.openCommand.customerName,
          customerPhone: input.dto.customerPhone ?? input.openCommand.customerPhone,
          createdByUserId:
            input.source === OrderSource.WAITER ? input.createdByUserId ?? null : input.openCommand.createdByUserId,
          createdByUserName:
            input.source === OrderSource.WAITER ? input.createdByName : input.openCommand.createdByUserName,
          commandNumber: input.tableNumber,
          status: OrderStatus.RECEIVED,
          type: OrderType.DINE_IN,
        },
      };
    });
  }

  private async createDineInWithTableLock(input: {
    restaurantId: string;
    tableId: string | null;
    tableNumber: number;
    dto: CreateOrderDto;
    mappedItems: Array<{
      restaurantId: string;
      productId: string;
      productName: string;
      productPrice: Prisma.Decimal;
      quantity: number;
      notes?: string;
      sector: ProductSector;
      extrasJson: Prisma.InputJsonValue;
      total: number;
    }>;
    subtotal: number;
    source: OrderSource;
    createdByUserId?: string;
    createdByName: string;
    options?: MutationOptions;
    billingConfig: BillingConfig;
  }): Promise<{ created: boolean; order: any; snapshot: OpenCommandProjection }> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockTableCommandTx(tx, input.restaurantId, input.tableNumber);

      const openCommand = await tx.order.findFirst({
        where: {
          restaurantId: input.restaurantId,
          type: OrderType.DINE_IN,
          commandNumber: input.tableNumber,
          status: { in: [...this.openOrderStatuses] },
        },
        select: this.openCommandSelect,
        orderBy: { createdAt: 'desc' },
      });

      if (openCommand) {
        const notes = input.dto.notes ? [openCommand.notes, input.dto.notes].filter(Boolean).join(' | ') : openCommand.notes;
        const updateData = {
          status: OrderStatus.RECEIVED,
          subtotal: { increment: input.subtotal },
          total: { increment: input.subtotal },
          customerName: input.dto.customerName ?? openCommand.customerName,
          customerPhone: input.dto.customerPhone ?? openCommand.customerPhone,
          notes,
          source: input.source === OrderSource.WAITER ? OrderSource.WAITER : openCommand.source,
          createdByUserId: input.source === OrderSource.WAITER ? input.createdByUserId : openCommand.createdByUserId,
          createdByUserName: input.source === OrderSource.WAITER ? input.createdByName : openCommand.createdByUserName,
          billRequestedAt: null,
          billRequestedBySource: null,
          billRequestedByName: null,
        };

        await tx.orderItem.createMany({
          data: input.mappedItems.map((item) => ({ ...item, orderId: openCommand.id })),
        });

        const order = input.options?.lite
          ? await tx.order.update({
              where: { id: openCommand.id },
              data: updateData,
              select: this.orderLiteSelect,
            })
          : await tx.order.update({
              where: { id: openCommand.id },
              data: updateData,
              include: this.orderFullInclude,
            });

        const snapshot: OpenCommandProjection = {
          id: openCommand.id,
          source: input.source === OrderSource.WAITER ? OrderSource.WAITER : openCommand.source,
          notes: notes || null,
          customerName: input.dto.customerName ?? openCommand.customerName,
          customerPhone: input.dto.customerPhone ?? openCommand.customerPhone,
          createdByUserId:
            input.source === OrderSource.WAITER ? input.createdByUserId ?? null : openCommand.createdByUserId,
          createdByUserName: input.source === OrderSource.WAITER ? input.createdByName : openCommand.createdByUserName,
          commandNumber: input.tableNumber,
          status: OrderStatus.RECEIVED,
          type: OrderType.DINE_IN,
        };

        return { created: false, order, snapshot };
      }

      const charges = this.computeTotals({
        type: OrderType.DINE_IN,
        subtotal: input.subtotal,
        deliveryFee: 0,
        serviceFeeApplied: false,
        serviceFeePercent: input.billingConfig.serviceFeePercent,
        couvertEnabled: false,
        couvertValue: input.billingConfig.couvertValue,
      });
      const nextCode = await this.nextOrderCodeTx(tx, input.restaurantId);
      const createData = {
        restaurantId: input.restaurantId,
        code: nextCode,
        commandNumber: input.tableNumber,
        source: input.source,
        createdByUserId: input.createdByUserId,
        createdByUserName: input.createdByName,
        type: OrderType.DINE_IN,
        tableId: input.tableId,
        addressId: null,
        customerName: input.dto.customerName ?? null,
        customerPhone: input.dto.customerPhone ?? null,
        notes: input.dto.notes,
        subtotal: charges.subtotal,
        deliveryFee: 0,
        serviceFeeApplied: charges.serviceFeeApplied,
        serviceFeePercent: charges.serviceFeePercent,
        serviceFeeAmount: charges.serviceFeeAmount,
        couvertAmount: charges.couvertAmount,
        total: charges.total,
        items: { createMany: { data: input.mappedItems } },
      };

      const order = input.options?.lite
        ? await tx.order.create({
            data: createData,
            select: this.orderLiteSelect,
          })
        : await tx.order.create({
            data: createData,
            include: this.orderFullInclude,
          });

      const snapshot: OpenCommandProjection = {
        id: order.id,
        source: input.source,
        notes: input.dto.notes ?? null,
        customerName: createData.customerName,
        customerPhone: createData.customerPhone,
        createdByUserId: input.createdByUserId ?? null,
        createdByUserName: input.createdByName,
        commandNumber: input.tableNumber,
        status: OrderStatus.RECEIVED,
        type: OrderType.DINE_IN,
      };

      return { created: true, order, snapshot };
    });
  }

  private async lockTableCommandTx(tx: Prisma.TransactionClient, restaurantId: string, tableNumber: number) {
    const restaurantKey = this.advisoryKeyFromString(restaurantId);
    const tableKey = Math.trunc(tableNumber);
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(CAST(${restaurantKey} AS integer), CAST(${tableKey} AS integer))`,
    );
  }

  private advisoryKeyFromString(input: string) {
    const hash = createHash('sha1').update(input).digest();
    return hash.readInt32BE(0);
  }

  private computeTotals(input: {
    type: OrderType;
    subtotal: number;
    deliveryFee: number;
    serviceFeeApplied: boolean;
    serviceFeePercent: number;
    couvertEnabled: boolean;
    couvertValue: number;
  }) {
    const subtotal = Number(Number(input.subtotal || 0).toFixed(2));
    const deliveryFee = Number(Number(input.deliveryFee || 0).toFixed(2));

    if (input.type !== OrderType.DINE_IN) {
      return {
        subtotal,
        deliveryFee,
        serviceFeeApplied: false,
        serviceFeePercent: Number(Number(input.serviceFeePercent || 0).toFixed(2)),
        serviceFeeAmount: 0,
        couvertAmount: 0,
        total: Number((subtotal + deliveryFee).toFixed(2)),
      };
    }

    const serviceFeePercent = Number(Number(Math.max(input.serviceFeePercent || 0, 0)).toFixed(2));
    const serviceFeeApplied = Boolean(input.serviceFeeApplied && serviceFeePercent > 0);
    const serviceFeeAmount = serviceFeeApplied
      ? Number(((subtotal * serviceFeePercent) / 100).toFixed(2))
      : 0;
    const couvertAmount = input.couvertEnabled && subtotal > 0
      ? Number(Number(Math.max(input.couvertValue || 0, 0)).toFixed(2))
      : 0;

    return {
      subtotal,
      deliveryFee,
      serviceFeeApplied,
      serviceFeePercent,
      serviceFeeAmount,
      couvertAmount,
      total: Number((subtotal + deliveryFee + serviceFeeAmount + couvertAmount).toFixed(2)),
    };
  }

  private async nextOrderCodeTx(tx: Prisma.TransactionClient, restaurantId: string) {
    const counter = await tx.restaurant.update({
      where: { id: restaurantId },
      data: {
        orderCodeCounter: { increment: 1 },
      },
      select: { orderCodeCounter: true },
    });
    return counter.orderCodeCounter;
  }

  private async resolveRestaurantIdBySlug(slug: string) {
    const key = String(slug || '').trim().toLowerCase();
    if (!key) throw new NotFoundException('Restaurante nao encontrado');

    const cacheKey = `restaurant-slug:${key}:id`;
    const cached = await this.cache.getOrSetJson(cacheKey, 300, async () => {
      const restaurant = await this.prisma.restaurant.findUnique({
        where: { slug: key },
        select: { id: true },
      });
      if (!restaurant) throw new NotFoundException('Restaurante nao encontrado');
      return { restaurantId: restaurant.id };
    });

    return cached.restaurantId;
  }

  private async resolveTable(restaurantId: string, dto: CreateOrderDto) {
    if (dto.tableId) {
      const table = await this.prisma.table.findFirst({
        where: { id: dto.tableId, restaurantId },
        select: { id: true, number: true },
      });
      if (table) return table;
    }
    if (dto.qrCodeToken) {
      const normalizedToken = dto.qrCodeToken.trim();
      if (!normalizedToken) {
        throw new BadRequestException('QR Code da mesa invalido');
      }
      const cacheKey = `table-by-token:${restaurantId}:${normalizedToken}`;
      const cached = await this.cache.getJson<{ id: string; number: number }>(cacheKey);
      if (cached?.id) {
        if (dto.tableNumber && Number(dto.tableNumber) !== cached.number) {
          throw new BadRequestException('QR Code nao corresponde a mesa selecionada');
        }
        return cached;
      }
      const table = await this.prisma.table.findFirst({
        where: { qrcodeToken: normalizedToken, restaurantId },
        select: { id: true, number: true },
      });
      if (!table) {
        throw new BadRequestException('QR Code da mesa invalido');
      }
      if (dto.tableNumber && Number(dto.tableNumber) !== table.number) {
        throw new BadRequestException('QR Code nao corresponde a mesa selecionada');
      }
      await this.cache.setJson(cacheKey, table, 300);
      return table;
    }
    if (dto.tableNumber) {
      const cacheKey = `table-by-number:${restaurantId}:${dto.tableNumber}`;
      const cached = await this.cache.getJson<{ id: string; number: number }>(cacheKey);
      if (cached?.id) return cached;

      const table = await this.prisma.table.findFirst({
        where: { number: dto.tableNumber, restaurantId },
        select: { id: true, number: true },
      });
      if (table) {
        await this.cache.setJson(cacheKey, table, 300);
      }
      if (table) return table;
    }
    return null;
  }

  private async assertPublicTableQrToken(restaurantId: string, tableNumber?: number, qrCodeToken?: string) {
    const normalizedToken = String(qrCodeToken || '').trim();
    if (!normalizedToken) return;

    const parsedTableNumber = Number(tableNumber);
    if (!Number.isFinite(parsedTableNumber) || parsedTableNumber < 1) {
      const table = await this.prisma.table.findFirst({
        where: { restaurantId, qrcodeToken: normalizedToken, isActive: true },
        select: { id: true },
      });
      if (!table) {
        throw new BadRequestException('QR Code da mesa invalido ou expirado');
      }
      return;
    }

    const table = await this.prisma.table.findFirst({
      where: { restaurantId, number: parsedTableNumber, isActive: true },
      select: { qrcodeToken: true },
    });

    if (!table) {
      throw new NotFoundException('Mesa nao encontrada');
    }
    if (table.qrcodeToken !== normalizedToken) {
      throw new BadRequestException('QR Code nao corresponde a mesa informada');
    }
  }

  private requireDeliveryAddress(address?: CreateOrderDto['address'] | null) {
    if (!address) {
      throw new BadRequestException('Informe nome, whatsapp e endereco para o delivery');
    }

    const requiredFields: Array<[keyof NonNullable<CreateOrderDto['address']>, string]> = [
      ['customerName', 'nome do cliente'],
      ['phone', 'whatsapp do cliente'],
      ['zipCode', 'CEP'],
      ['street', 'rua'],
      ['number', 'numero'],
      ['district', 'bairro'],
      ['city', 'cidade'],
      ['state', 'estado'],
    ];

    for (const [field, label] of requiredFields) {
      if (!String(address[field] ?? '').trim()) {
        throw new BadRequestException(`Informe ${label} para o delivery`);
      }
    }

    return {
      customerName: String(address.customerName).trim(),
      phone: String(address.phone).trim(),
      zipCode: String(address.zipCode).trim(),
      street: String(address.street).trim(),
      number: String(address.number).trim(),
      complement: address.complement?.trim() || undefined,
      district: String(address.district).trim(),
      city: String(address.city).trim(),
      state: String(address.state).trim(),
      reference: address.reference?.trim() || undefined,
    };
  }

  private async assertDeliveryEnabled(restaurantId: string) {
    const config = await this.settingsService.getDeliveryConfig(restaurantId);
    if (!config.allowDelivery) {
      throw new BadRequestException('Delivery desativado para este restaurante');
    }
  }

  private async resolveDeliveryFeeForAddress(
    restaurantId: string,
    address?: CreateOrderDto['address'] | null,
  ) {
    const normalizedAddress = this.requireDeliveryAddress(address);
    const matched = await this.settingsService.resolveDeliveryFeeByAddress(restaurantId, {
      district: normalizedAddress.district,
      city: normalizedAddress.city,
    });

    if (!matched) {
      throw new BadRequestException(
        `Ainda nao entregamos no endereco informado (${normalizedAddress.district}/${normalizedAddress.city}).`,
      );
    }

    return Number(matched.fee || 0);
  }

  private async getProductsByIds(restaurantId: string, productIds: string[]) {
    const now = Date.now();
    const productsById = new Map<
      string,
      { id: string; name: string; price: Prisma.Decimal; sector: ProductSector }
    >();
    const missing: string[] = [];

    for (const productId of productIds) {
      const cacheKey = this.productCacheKey(restaurantId, productId);
      const cached = this.productCache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        productsById.set(productId, cached.product);
        continue;
      }
      missing.push(productId);
    }

    if (missing.length) {
      const fetched = await this.prisma.product.findMany({
        where: { restaurantId, id: { in: missing } },
        select: {
          id: true,
          name: true,
          price: true,
          sector: true,
        },
      });

      for (const product of fetched) {
        productsById.set(product.id, product);
        this.productCache.set(this.productCacheKey(restaurantId, product.id), {
          expiresAt: now + this.productCacheTtlMs,
          product,
        });
      }
      if (this.productCache.size > 20_000) {
        this.pruneProductCache();
      }
    }

    return productsById;
  }

  private productCacheKey(restaurantId: string, productId: string) {
    return `${restaurantId}:${productId}`;
  }

  private commandSummaryCacheKey(restaurantId: string, version: number) {
    return `commands-open-summary:v3:${restaurantId}:v${version}`;
  }

  private commandSummaryVersionCacheKey(restaurantId: string) {
    return `commands-open-summary-version:${restaurantId}`;
  }

  private openCommandByTableCacheKey(restaurantId: string, tableNumber: number) {
    return `open-command-by-table:${restaurantId}:${tableNumber}`;
  }

  private async cacheOpenCommand(restaurantId: string, tableNumber: number, openCommand: OpenCommandProjection) {
    if (!tableNumber || !openCommand?.id) return;
    await this.cache.setJson(
      this.openCommandByTableCacheKey(restaurantId, tableNumber),
      openCommand,
      this.openCommandCacheTtlSeconds,
    );
  }

  private async clearOpenCommandCache(restaurantId: string, tableNumber?: number | null) {
    if (!tableNumber) return;
    await this.cache.del(this.openCommandByTableCacheKey(restaurantId, tableNumber));
  }

  private async getCommandSummaryVersion(restaurantId: string) {
    const key = this.commandSummaryVersionCacheKey(restaurantId);
    const cached = await this.cache.getJson<{ version: number }>(key);
    if (cached?.version && Number.isFinite(cached.version)) {
      return cached.version;
    }
    const initial = Date.now();
    await this.cache.setJson(key, { version: initial }, this.commandSummaryVersionTtlSeconds);
    return initial;
  }

  private async bumpCommandSummaryVersion(restaurantId: string) {
    const now = Date.now();
    const lastBump = this.commandSummaryVersionBumps.get(restaurantId) ?? 0;
    if (now - lastBump < this.commandSummaryVersionThrottleMs) {
      return;
    }
    this.commandSummaryVersionBumps.set(restaurantId, now);
    await this.cache.setJson(
      this.commandSummaryVersionCacheKey(restaurantId),
      { version: now },
      this.commandSummaryVersionTtlSeconds,
    );
  }

  private async invalidateCommandSummary(restaurantId: string) {
    await this.bumpCommandSummaryVersion(restaurantId);
  }

  private pruneProductCache() {
    const now = Date.now();
    for (const [key, value] of this.productCache.entries()) {
      if (value.expiresAt <= now) {
        this.productCache.delete(key);
      }
    }
    if (this.productCache.size <= 20_000) return;
    const keep = Array.from(this.productCache.entries())
      .sort((a, b) => b[1].expiresAt - a[1].expiresAt)
      .slice(0, 12_000);
    this.productCache.clear();
    for (const [key, value] of keep) {
      this.productCache.set(key, value);
    }
  }

  private computeOrderStatus(statuses: OrderItemStatus[]) {
    if (statuses.length && statuses.every((status) => status === OrderItemStatus.CANCELLED)) {
      return OrderStatus.CANCELLED;
    }
    if (
      statuses.length &&
      statuses.every((status) => status === OrderItemStatus.DELIVERED || status === OrderItemStatus.READY)
    ) {
      return OrderStatus.READY;
    }
    if (statuses.some((status) => status === OrderItemStatus.PREPARING)) {
      return OrderStatus.PREPARING;
    }
    return OrderStatus.RECEIVED;
  }

  private assertOrderEditable(status: OrderStatus) {
    if (status === OrderStatus.DELIVERED || status === OrderStatus.CANCELLED) {
      throw new BadRequestException('Comanda fechada/cancelada nao pode ser editada');
    }
  }

  private toKitchenTicket(order: any, sector: ProductSector) {
    return {
      orderId: order.id,
      code: order.code,
      commandNumber: order.commandNumber,
      waiterName: order.createdByUserName,
      table: order.table?.number ?? null,
      type: order.type,
      status: order.status,
      items: order.items
        .filter((item: any) => item.sector === sector)
        .map((item: any) => ({
          qty: item.quantity,
          name: item.productName,
          notes: item.notes,
          status: item.status,
        })),
      createdAt: order.createdAt,
    };
  }

  private emitLaunchTicketsFromItems(restaurantId: string, order: any, launchItems: LaunchPrintItem[]) {
    const createdAt = order.createdAt ?? new Date().toISOString();
    const shared = {
      orderId: order.id,
      code: order.code,
      commandNumber: order.commandNumber,
      waiterName: order.createdByUserName ?? null,
      table: order.table?.number ?? order.commandNumber ?? null,
      type: order.type,
      status: order.status,
      createdAt,
    };

    const kitchenItems = launchItems
      .filter((item) => item.sector === ProductSector.KITCHEN)
      .map((item) => ({
        qty: item.quantity,
        name: item.productName,
        notes: item.notes,
        status: OrderItemStatus.NEW,
      }));
    if (kitchenItems.length) {
      this.ws.emitRestaurant(restaurantId, 'kitchen:new', {
        ...shared,
        items: kitchenItems,
      });
    }

    const barItems = launchItems
      .filter((item) => item.sector === ProductSector.BAR)
      .map((item) => ({
        qty: item.quantity,
        name: item.productName,
        notes: item.notes,
        status: OrderItemStatus.NEW,
      }));
    if (barItems.length) {
      this.ws.emitRestaurant(restaurantId, 'bar:new', {
        ...shared,
        items: barItems,
      });
    }
  }

  private broadcast(restaurantId: string, order: any) {
    this.ws.emitRestaurant(restaurantId, 'orders:new', order);
    this.ws.emitRestaurant(restaurantId, 'kitchen:new', this.toKitchenTicket(order, ProductSector.KITCHEN));
    this.ws.emitRestaurant(restaurantId, 'bar:new', this.toKitchenTicket(order, ProductSector.BAR));
    this.ws.emitRestaurant(restaurantId, 'client:status', {
      orderId: order.id,
      status: order.status,
      commandNumber: order.commandNumber,
    });
  }

  private async safeEnqueuePrintJobs(restaurantId: string, order: any, launchItems: LaunchPrintItem[]) {
    try {
      await this.printingService.enqueueOrderLaunch(restaurantId, order, launchItems);
    } catch (error: any) {
      const message = error?.message || 'Erro desconhecido ao enfileirar impressao';
      this.logger.error(`Falha ao enfileirar ticket de impressao: ${message}`);
    }
  }

  private resolveActorUserId(actor?: Actor) {
    return actor?.id || actor?.sub;
  }
}
