import { Injectable } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class RestaurantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async findPublicMenu(slug: string, mode?: string) {
    const waiterFastMode = String(mode || '').toLowerCase() === 'waiter';
    const normalizedSlug = String(slug || '').trim().toLowerCase();
    const cacheKey = `public-menu:${normalizedSlug}:${waiterFastMode ? 'waiter' : 'default'}`;
    const cached = await this.cache.getJson<any>(cacheKey);
    if (cached !== null) {
      return cached.data;
    }

    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: normalizedSlug },
      select: {
        id: true,
        name: true,
        slug: true,
        logoUrl: true,
        primaryColor: true,
        deliveryFee: true,
        settings: {
          select: {
            allowDineIn: true,
            allowPickup: true,
            allowDelivery: true,
            themeJson: true,
          },
        },
        categories: {
          where: { isActive: true },
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            name: true,
            description: true,
            sortOrder: true,
            isActive: true,
            meatPointsJson: true,
            sauceOptionsJson: true,
            ingredientAddonsJson: true,
            flavorOptionsJson: true,
            volumeOptionsJson: true,
            sizeOptionsJson: true,
            drinkOptionsJson: true,
            products: {
              where: { isActive: true },
              orderBy: [{ isFeatured: 'desc' }, { sortOrder: 'asc' }],
              select: {
                id: true,
                name: true,
                description: true,
                imageUrl: true,
                price: true,
                categoryId: true,
                sector: true,
                extras: {
                  where: { isActive: true },
                  select: { id: true, name: true, price: true },
                },
              },
            },
          },
        },
      },
    });

    if (!restaurant) {
      await this.cache.setJson(cacheKey, { data: null }, 5);
      return null;
    }

    const result = {
      id: restaurant.id,
      name: restaurant.name,
      slug: restaurant.slug,
      logoUrl: restaurant.logoUrl,
      primaryColor: restaurant.primaryColor,
      deliveryFee: restaurant.deliveryFee,
      settings: {
        allowDineIn: restaurant.settings?.allowDineIn ?? true,
        allowPickup: restaurant.settings?.allowPickup ?? true,
        allowDelivery: restaurant.settings?.allowDelivery ?? true,
        customerQrSessionTimeoutMinutes: this.extractCustomerQrSessionTimeoutMinutes(restaurant.settings?.themeJson),
      },
      categories: restaurant.categories.map((category) => {
        const drinkOptions =
          category.drinkOptionsJson &&
          typeof category.drinkOptionsJson === 'object' &&
          !Array.isArray(category.drinkOptionsJson)
            ? category.drinkOptionsJson
            : {};

        return {
          id: category.id,
          name: category.name,
          description: category.description,
          sortOrder: category.sortOrder,
          isActive: category.isActive,
          customizations: {
            meatPoints: Array.isArray(category.meatPointsJson) ? category.meatPointsJson : [],
            sauces: Array.isArray(category.sauceOptionsJson) ? category.sauceOptionsJson : [],
            ingredientAddons: this.toPricedOptions(category.ingredientAddonsJson),
            flavorOptions: this.toPricedOptions(category.flavorOptionsJson),
            volumeOptions: this.toPricedOptions(category.volumeOptionsJson),
            sizeOptions: this.toPricedOptions(category.sizeOptionsJson),
            drinkOptions: {
              allowIce: Boolean(drinkOptions.allowIce),
              allowLemon: Boolean(drinkOptions.allowLemon),
              allowSugar: Boolean(drinkOptions.allowSugar),
            },
          },
          products: category.products.map((product) => ({
            ...product,
            imageUrl: waiterFastMode ? null : product.imageUrl,
          })),
        };
      }),
    };

    await this.cache.setJson(cacheKey, { data: result }, 20);

    return result;
  }

  async invalidatePublicMenuCache(restaurantId: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { slug: true },
    });
    const slug = String(restaurant?.slug || '').trim().toLowerCase();
    if (!slug) return;
    await this.cache.del(`public-menu:${slug}:default`);
    await this.cache.del(`public-menu:${slug}:waiter`);
  }

  private toPricedOptions(value: unknown): Array<{ name: string; price: number }> {
    if (!Array.isArray(value)) return [];
    return value
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const name = String((item as any).name ?? '').trim();
        const price = Number((item as any).price ?? 0);
        if (!name || !Number.isFinite(price) || price < 0) return null;
        return { name, price };
      })
      .filter((item): item is { name: string; price: number } => !!item);
  }

  private extractCustomerQrSessionTimeoutMinutes(themeJson: unknown) {
    const fallback = 30;
    const min = 1;
    const max = 240;
    if (!themeJson || typeof themeJson !== 'object' || Array.isArray(themeJson)) return fallback;
    const raw = Number((themeJson as Record<string, unknown>).customerQrSessionTimeoutMinutes);
    if (!Number.isFinite(raw)) return fallback;
    const rounded = Math.round(raw);
    return Math.min(max, Math.max(min, rounded));
  }
}
