import { Injectable } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { RestaurantsService } from '../restaurants/restaurants.service';
import { UpsertProductDto } from './dto';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly restaurantsService: RestaurantsService,
  ) {}

  async findAll(restaurantId: string) {
    const cacheKey = this.listCacheKey(restaurantId);
    return this.cache.getOrSetJson(cacheKey, 10, async () => {
      return this.prisma.product.findMany({
        where: { restaurantId },
        select: {
          id: true,
          categoryId: true,
          name: true,
          description: true,
          imageUrl: true,
          price: true,
          sector: true,
          isActive: true,
          isFeatured: true,
          category: {
            select: {
              id: true,
              name: true,
              isActive: true,
            },
          },
        },
        orderBy: [{ isFeatured: 'desc' }, { isActive: 'desc' }, { sortOrder: 'asc' }],
      });
    });
  }

  async create(restaurantId: string, dto: UpsertProductDto) {
    const { extras = [], ...data } = dto;
    const created = await this.prisma.product.create({
      data: {
        restaurantId,
        ...data,
        extras: {
          create: extras.map((extra) => ({ restaurantId, name: extra.name, price: extra.price })),
        },
      },
      include: { extras: true, category: true },
    });
    void this.invalidateCaches(restaurantId);
    void this.restaurantsService.invalidatePublicMenuCache(restaurantId);
    return created;
  }

  async update(restaurantId: string, id: string, dto: UpsertProductDto) {
    const { extras = [], ...data } = dto;

    await this.prisma.product.updateMany({ where: { id, restaurantId }, data });
    await this.prisma.productExtra.deleteMany({ where: { productId: id, restaurantId } });
    if (extras.length) {
      await this.prisma.productExtra.createMany({
        data: extras.map((extra) => ({ restaurantId, productId: id, name: extra.name, price: extra.price })),
      });
    }

    const updated = await this.prisma.product.findFirst({ where: { id, restaurantId }, include: { extras: true, category: true } });
    void this.invalidateCaches(restaurantId);
    void this.restaurantsService.invalidatePublicMenuCache(restaurantId);
    return updated;
  }

  async remove(restaurantId: string, id: string) {
    await this.prisma.product.updateMany({
      where: { id, restaurantId },
      data: { isActive: false },
    });

    void this.invalidateCaches(restaurantId);
    void this.restaurantsService.invalidatePublicMenuCache(restaurantId);
    return { success: true };
  }

  private listCacheKey(restaurantId: string) {
    return `products:list:v2:${restaurantId}`;
  }

  private async invalidateCaches(restaurantId: string) {
    await this.cache.del(this.listCacheKey(restaurantId));
  }
}
