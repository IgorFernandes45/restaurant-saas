import { Injectable } from '@nestjs/common';
import { OrderItemStatus, OrderSource, OrderStatus, OrderType, Prisma, ProductSector, UserRole } from '@prisma/client';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReportsOverviewQueryDto, UpdateAutoCloseConfigDto } from './dto';

type WaiterAgg = {
  waiterId: string | null;
  waiterName: string;
  orders: number;
  revenue: number;
  averageTicket: number;
  lastOrderAt: string | null;
};

type DateRevenueAgg = {
  date: string;
  label: string;
  orders: number;
  revenue: number;
  averageTicket: number;
};

type RevenueRow = {
  orderId: string;
  amount: number;
  closedAt: Date;
  waiterId: string | null;
  waiterName: string | null;
};

@Injectable()
export class ReportsService {
  private readonly overviewVersionTtlSeconds = 60 * 60 * 24 * 30;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async overview(restaurantId: string, query: ReportsOverviewQueryDto) {
    const month = query.month ?? this.currentMonth();
    const source = query.source ?? 'ALL';
    const sector = query.sector ?? 'ALL';
    const waiterId = query.waiterId || null;
    const top = query.top ?? 10;
    const overviewVersion = await this.getOverviewVersion(restaurantId);
    const cacheKey = this.buildOverviewCacheKey({
      restaurantId,
      month,
      source,
      sector,
      waiterId,
      top,
      version: overviewVersion,
    });
    return this.cache.getOrSetJson(cacheKey, 90, async () => {
      const { startOfMonth, startOfNextMonth } = this.getMonthRange(month);
      const trendStart = this.addMonths(startOfMonth, -5);
      const orderFilterMonth = {
        restaurantId,
        status: OrderStatus.DELIVERED,
        closedAt: { gte: startOfMonth, lt: startOfNextMonth },
        ...(source !== 'ALL' ? { source: source as OrderSource } : {}),
        ...(waiterId ? { createdByUserId: waiterId } : {}),
      };
      const orderFilterTrend = {
        restaurantId,
        status: OrderStatus.DELIVERED,
        closedAt: { gte: trendStart, lt: startOfNextMonth },
        ...(source !== 'ALL' ? { source: source as OrderSource } : {}),
        ...(waiterId ? { createdByUserId: waiterId } : {}),
      };

      const [activeWaiters, cancelledOrders, productRanking, trendRows] = await Promise.all([
        this.prisma.user.findMany({
          where: {
            restaurantId,
            role: UserRole.WAITER,
            isActive: true,
          },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        }),
        this.prisma.order.count({
          where: {
            restaurantId,
            status: OrderStatus.CANCELLED,
            createdAt: { gte: startOfMonth, lt: startOfNextMonth },
            ...(source !== 'ALL' ? { source: source as OrderSource } : {}),
            ...(waiterId ? { createdByUserId: waiterId } : {}),
            ...(sector !== 'ALL' ? { items: { some: { sector: sector as ProductSector } } } : {}),
          },
        }),
        this.prisma.orderItem.groupBy({
          by: ['productId', 'productName', 'sector'],
          where: {
            restaurantId,
            status: { not: OrderItemStatus.CANCELLED },
            ...(sector !== 'ALL' ? { sector: sector as ProductSector } : {}),
            order: orderFilterMonth,
          },
          _sum: { quantity: true, total: true },
          _count: { _all: true },
          orderBy: { _sum: { total: 'desc' } },
          take: top,
        }),
        this.getRevenueRows(orderFilterTrend, sector),
      ]);
      const monthRows = trendRows.filter((row) => row.closedAt >= startOfMonth && row.closedAt < startOfNextMonth);

      const revenue = monthRows.reduce((sum, row) => sum + row.amount, 0);
      const ordersCount = this.countDistinctOrders(monthRows);
      const averageTicket = ordersCount > 0 ? revenue / ordersCount : 0;

      const dailyRevenue = this.buildDailyRevenue(startOfMonth, startOfNextMonth, monthRows);
      const monthlyRevenue = this.buildMonthlyRevenue(trendStart, startOfNextMonth, trendRows);
      const dateRevenueSummary = this.buildDateRevenueSummary(monthRows);
      const waiterRanking = this.buildWaiterRanking(monthRows, top);
      const bestDay = dateRevenueSummary[0] ?? null;
      const topWaiter = waiterRanking[0] ?? null;
      const topProductRaw = productRanking[0];
      const topProduct = topProductRaw
        ? {
            productId: topProductRaw.productId,
            productName: topProductRaw.productName,
            sector: topProductRaw.sector,
            quantity: Number(topProductRaw._sum.quantity ?? 0),
            revenue: Number(Number(topProductRaw._sum.total ?? 0).toFixed(2)),
          }
        : null;

      return {
        period: {
          month,
          from: startOfMonth.toISOString(),
          to: startOfNextMonth.toISOString(),
        },
        filters: {
          source,
          sector,
          waiterId,
          top,
        },
        summary: {
          revenue: Number(revenue.toFixed(2)),
          deliveredOrders: ordersCount,
          averageTicket: Number(averageTicket.toFixed(2)),
          cancelledOrders,
        },
        monthlyRevenue,
        dailyRevenue,
        dateRevenueSummary,
        waiterRanking,
        productRanking: productRanking.map((item) => {
          const total = Number(item._sum.total ?? 0);
          const quantity = Number(item._sum.quantity ?? 0);
          return {
            productId: item.productId,
            productName: item.productName,
            sector: item.sector,
            quantity,
            orders: Number(item._count._all ?? 0),
            revenue: Number(total.toFixed(2)),
            averagePrice: quantity > 0 ? Number((total / quantity).toFixed(2)) : 0,
          };
        }),
        filterOptions: {
          waiters: activeWaiters,
          sources: ['ALL', ...Object.values(OrderSource)],
          sectors: ['ALL', ...Object.values(ProductSector)],
        },
        insights: {
          bestDay,
          topWaiter,
          topProduct,
          averageDailyRevenue:
            dateRevenueSummary.length > 0
              ? Number((revenue / dateRevenueSummary.length).toFixed(2))
              : 0,
        },
      };
    });
  }

  async closeShift(restaurantId: string, actor?: { id?: string; name?: string }) {
    const now = new Date();
    const openStatuses = [
      OrderStatus.RECEIVED,
      OrderStatus.PREPARING,
      OrderStatus.READY,
      OrderStatus.OUT_FOR_DELIVERY,
    ];

    const openCommands = await this.prisma.order.findMany({
      where: {
        restaurantId,
        type: OrderType.DINE_IN,
        status: { in: openStatuses },
      },
      select: {
        id: true,
        code: true,
        commandNumber: true,
        total: true,
      },
      orderBy: [{ commandNumber: 'asc' }, { createdAt: 'asc' }],
    });

    if (!openCommands.length) {
      return {
        closedAt: now.toISOString(),
        closedCommands: 0,
        revenue: 0,
        orders: [],
        message: 'Nenhuma comanda aberta para fechar no expediente.',
      };
    }

    const openOrderIds = openCommands.map((order) => order.id);

    await this.prisma.$transaction(async (tx) => {
      await tx.orderItem.updateMany({
        where: {
          restaurantId,
          orderId: { in: openOrderIds },
          status: { not: OrderItemStatus.CANCELLED },
        },
        data: { status: OrderItemStatus.DELIVERED },
      });
      await tx.$executeRaw(
        Prisma.sql`
          UPDATE "Order"
          SET "status" = 'DELIVERED'::"OrderStatus",
              "closedAt" = ${now},
              "closedByUserId" = ${actor?.id ?? null},
              "closedByUserName" = ${actor?.name ?? 'Fechamento diario'},
              "paymentMethod" = 'FECHAMENTO_DIARIO',
              "changeAmount" = 0,
              "paidAmount" = "total"
          WHERE "restaurantId" = ${restaurantId}
            AND "id" IN (${Prisma.join(openOrderIds)})
        `,
      );
    });

    const revenue = openCommands.reduce((sum, item) => sum + Number(item.total), 0);
    const result = {
      closedAt: now.toISOString(),
      closedCommands: openCommands.length,
      revenue: Number(revenue.toFixed(2)),
      orders: openCommands.map((item) => ({
        orderId: item.id,
        code: item.code,
        commandNumber: item.commandNumber,
        total: Number(item.total),
      })),
      message: 'Expediente fechado com sucesso.',
    };
    void this.bumpOverviewVersion(restaurantId);
    return result;
  }

  async closeShiftSystem(restaurantId: string) {
    const result = await this.closeShift(restaurantId, { name: 'Fechamento automatico' });
    await this.prisma.restaurantSettings.upsert({
      where: { restaurantId },
      create: {
        restaurantId,
        lastAutoCloseAt: new Date(),
      },
      update: {
        lastAutoCloseAt: new Date(),
      },
    });
    return result;
  }

  async getAutoCloseConfig(restaurantId: string) {
    const settings = await this.prisma.restaurantSettings.upsert({
      where: { restaurantId },
      create: { restaurantId },
      update: {},
      select: {
        restaurantId: true,
        timezone: true,
        autoCloseEnabled: true,
        autoCloseTime: true,
        lastAutoCloseAt: true,
      },
    });

    return settings;
  }

  async updateAutoCloseConfig(restaurantId: string, dto: UpdateAutoCloseConfigDto) {
    const settings = await this.prisma.restaurantSettings.upsert({
      where: { restaurantId },
      create: {
        restaurantId,
        autoCloseEnabled: dto.autoCloseEnabled,
        autoCloseTime: dto.autoCloseTime,
      },
      update: {
        autoCloseEnabled: dto.autoCloseEnabled,
        autoCloseTime: dto.autoCloseTime,
      },
      select: {
        restaurantId: true,
        timezone: true,
        autoCloseEnabled: true,
        autoCloseTime: true,
        lastAutoCloseAt: true,
      },
    });

    return settings;
  }

  private async getRevenueRows(orderWhere: Record<string, unknown>, sector: string): Promise<RevenueRow[]> {
    if (sector === 'ALL') {
      const orders = await this.prisma.order.findMany({
        where: orderWhere,
        select: {
          id: true,
          total: true,
          closedAt: true,
          createdByUserId: true,
          createdByUserName: true,
        },
      });
      return orders
        .filter((order) => !!order.closedAt)
        .map((order) => ({
          orderId: order.id,
          amount: Number(order.total),
          closedAt: order.closedAt as Date,
          waiterId: order.createdByUserId,
          waiterName: order.createdByUserName,
        }));
    }

    const items = await this.prisma.orderItem.findMany({
      where: {
        sector: sector as ProductSector,
        status: { not: OrderItemStatus.CANCELLED },
        order: orderWhere,
      },
      select: {
        orderId: true,
        total: true,
        order: {
          select: {
            closedAt: true,
            createdByUserId: true,
            createdByUserName: true,
          },
        },
      },
    });

    return items
      .filter((item) => !!item.order.closedAt)
      .map((item) => ({
        orderId: item.orderId,
        amount: Number(item.total),
        closedAt: item.order.closedAt as Date,
        waiterId: item.order.createdByUserId,
        waiterName: item.order.createdByUserName,
      }));
  }

  private countDistinctOrders(rows: RevenueRow[]) {
    return new Set(rows.map((row) => row.orderId)).size;
  }

  private buildDailyRevenue(start: Date, end: Date, rows: RevenueRow[]) {
    const map = new Map<string, { date: string; label: string; orders: number; revenue: number }>();
    const orderSets = new Map<string, Set<string>>();
    const cursor = new Date(start);

    while (cursor < end) {
      const dateKey = cursor.toISOString().slice(0, 10);
      map.set(dateKey, {
        date: dateKey,
        label: this.toPtBrDateLabel(dateKey),
        orders: 0,
        revenue: 0,
      });
      orderSets.set(dateKey, new Set<string>());
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    for (const row of rows) {
      const key = row.closedAt.toISOString().slice(0, 10);
      const entry = map.get(key);
      const dayOrderSet = orderSets.get(key);
      if (!entry) continue;
      if (dayOrderSet) {
        dayOrderSet.add(row.orderId);
        entry.orders = dayOrderSet.size;
      }
      entry.revenue = Number((entry.revenue + row.amount).toFixed(2));
    }

    return Array.from(map.values());
  }

  private buildMonthlyRevenue(start: Date, end: Date, rows: RevenueRow[]) {
    const map = new Map<string, { month: string; label: string; orders: number; revenue: number }>();
    const orderSets = new Map<string, Set<string>>();
    const cursor = new Date(start);

    while (cursor < end) {
      const key = cursor.toISOString().slice(0, 7);
      map.set(key, {
        month: key,
        label: this.toPtBrMonthYearLabel(key),
        orders: 0,
        revenue: 0,
      });
      orderSets.set(key, new Set<string>());
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }

    for (const row of rows) {
      const key = row.closedAt.toISOString().slice(0, 7);
      const entry = map.get(key);
      const monthOrderSet = orderSets.get(key);
      if (!entry) continue;
      if (monthOrderSet) {
        monthOrderSet.add(row.orderId);
        entry.orders = monthOrderSet.size;
      }
      entry.revenue = Number((entry.revenue + row.amount).toFixed(2));
    }

    return Array.from(map.values());
  }

  private buildDateRevenueSummary(rows: RevenueRow[]) {
    const map = new Map<string, DateRevenueAgg>();
    const orderSets = new Map<string, Set<string>>();

    for (const row of rows) {
      const date = row.closedAt.toISOString().slice(0, 10);
      const current = map.get(date) ?? {
        date,
        label: this.toPtBrDateLabel(date),
        orders: 0,
        revenue: 0,
        averageTicket: 0,
      };

      const daySet = orderSets.get(date) ?? new Set<string>();
      daySet.add(row.orderId);
      orderSets.set(date, daySet);

      current.orders = daySet.size;
      current.revenue += row.amount;
      current.averageTicket = current.orders > 0 ? current.revenue / current.orders : 0;
      map.set(date, current);
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        revenue: Number(item.revenue.toFixed(2)),
        averageTicket: Number(item.averageTicket.toFixed(2)),
      }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }

  private buildWaiterRanking(rows: RevenueRow[], top: number) {
    const map = new Map<string, WaiterAgg>();
    const waiterOrderSets = new Map<string, Set<string>>();

    for (const row of rows) {
      const key = row.waiterId ?? `name:${row.waiterName ?? 'Sem operador'}`;
      const current = map.get(key) ?? {
        waiterId: row.waiterId,
        waiterName: row.waiterName ?? 'Sem operador',
        orders: 0,
        revenue: 0,
        averageTicket: 0,
        lastOrderAt: null,
      };

      const waiterOrders = waiterOrderSets.get(key) ?? new Set<string>();
      waiterOrders.add(row.orderId);
      waiterOrderSets.set(key, waiterOrders);

      current.orders = waiterOrders.size;
      current.revenue += row.amount;
      current.averageTicket = current.orders > 0 ? current.revenue / current.orders : 0;

      const iso = row.closedAt.toISOString();
      if (!current.lastOrderAt || iso > current.lastOrderAt) {
        current.lastOrderAt = iso;
      }
      map.set(key, current);
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        revenue: Number(item.revenue.toFixed(2)),
        averageTicket: Number(item.averageTicket.toFixed(2)),
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, top);
  }

  private buildOverviewCacheKey(input: {
    restaurantId: string;
    month: string;
    source: string;
    sector: string;
    waiterId: string | null;
    top: number;
    version: number;
  }) {
    return [
      'reports-overview-v2',
      input.restaurantId,
      input.month,
      input.source,
      input.sector,
      input.waiterId ?? 'ALL',
      String(input.top),
      `v${input.version}`,
    ].join(':');
  }

  private overviewVersionCacheKey(restaurantId: string) {
    return `reports-overview-version:${restaurantId}`;
  }

  private async getOverviewVersion(restaurantId: string) {
    const cacheKey = this.overviewVersionCacheKey(restaurantId);
    const cached = await this.cache.getJson<{ value: number }>(cacheKey);
    if (cached?.value && Number.isFinite(cached.value) && cached.value > 0) {
      return Math.floor(cached.value);
    }

    await this.cache.setJson(cacheKey, { value: 1 }, this.overviewVersionTtlSeconds);
    return 1;
  }

  private async bumpOverviewVersion(restaurantId: string) {
    const cacheKey = this.overviewVersionCacheKey(restaurantId);
    const currentVersion = await this.getOverviewVersion(restaurantId);
    await this.cache.setJson(cacheKey, { value: currentVersion + 1 }, this.overviewVersionTtlSeconds);
  }

  private getMonthRange(month: string) {
    const [yearStr, monthStr] = month.split('-');
    const year = Number(yearStr);
    const monthIndex = Number(monthStr) - 1;

    const startOfMonth = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
    const startOfNextMonth = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));
    return { startOfMonth, startOfNextMonth };
  }

  private addMonths(date: Date, amount: number) {
    const clone = new Date(date);
    clone.setUTCMonth(clone.getUTCMonth() + amount);
    return clone;
  }

  private currentMonth() {
    return new Date().toISOString().slice(0, 7);
  }

  private toPtBrDateLabel(dateIso: string) {
    const [year, month, day] = dateIso.split('-');
    return `${day}/${month}/${year}`;
  }

  private toPtBrMonthYearLabel(monthIso: string) {
    const [yearRaw, monthRaw] = monthIso.split('-');
    const year = Number(yearRaw);
    const month = Number(monthRaw);
    const middleOfMonthUtc = new Date(Date.UTC(year, month - 1, 15, 12, 0, 0, 0));
    return new Intl.DateTimeFormat('pt-BR', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(middleOfMonthUtc);
  }
}
