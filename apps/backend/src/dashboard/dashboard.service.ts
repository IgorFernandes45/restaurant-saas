import { Injectable } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async summary(restaurantId: string) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const dayKey = startOfDay.toISOString().slice(0, 10);
    const cacheKey = `dashboard-summary:v2:${restaurantId}:${dayKey}`;
    return this.cache.getOrSetJson(cacheKey, 45, async () => {
      const [ordersToday, openOrders, revenue, topProducts] = await Promise.all([
        this.prisma.order.count({ where: { restaurantId, createdAt: { gte: startOfDay } } }),
        this.prisma.order.count({
          where: {
            restaurantId,
            status: { in: [OrderStatus.RECEIVED, OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.OUT_FOR_DELIVERY] },
          },
        }),
        this.prisma.order.aggregate({
          where: {
            restaurantId,
            createdAt: { gte: startOfDay },
            status: { not: OrderStatus.CANCELLED },
          },
          _sum: { total: true },
        }),
        this.prisma.orderItem.groupBy({
          by: ['productName'],
          where: { restaurantId, createdAt: { gte: startOfDay } },
          _sum: { quantity: true, total: true },
          orderBy: { _sum: { quantity: 'desc' } },
          take: 5,
        }),
      ]);

      return {
        ordersToday,
        openOrders,
        revenueToday: Number(revenue._sum.total ?? 0),
        topProducts: topProducts.map((item) => ({
          name: item.productName,
          quantity: Number(item._sum.quantity ?? 0),
          revenue: Number(item._sum.total ?? 0),
        })),
      };
    });
  }
}
