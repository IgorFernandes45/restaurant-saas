import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RestaurantsService } from '../restaurants/restaurants.service';
import { UpsertCategoryDto } from './dto';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly restaurantsService: RestaurantsService,
  ) {}

  async findAll(restaurantId: string) {
    const categories = await this.prisma.category.findMany({
      where: { restaurantId },
      include: {
        _count: {
          select: {
            products: true,
          },
        },
      },
      orderBy: [{ isActive: 'desc' }, { sortOrder: 'asc' }],
    });
    return categories.map((category) => this.toOutput(category));
  }

  async create(restaurantId: string, dto: UpsertCategoryDto) {
    const category = await this.prisma.category.create({
      data: {
        restaurantId,
        name: dto.name,
        description: dto.description,
        sortOrder: dto.sortOrder,
        isActive: dto.isActive,
        meatPointsJson: (dto.customizations?.meatPoints ?? []) as unknown as Prisma.InputJsonValue,
        sauceOptionsJson: (dto.customizations?.sauces ?? []) as unknown as Prisma.InputJsonValue,
        ingredientAddonsJson: (dto.customizations?.ingredientAddons ?? []) as unknown as Prisma.InputJsonValue,
        flavorOptionsJson: (dto.customizations?.flavorOptions ?? []) as unknown as Prisma.InputJsonValue,
        volumeOptionsJson: (dto.customizations?.volumeOptions ?? []) as unknown as Prisma.InputJsonValue,
        sizeOptionsJson: (dto.customizations?.sizeOptions ?? []) as unknown as Prisma.InputJsonValue,
        drinkOptionsJson: (dto.customizations?.drinkOptions ?? {}) as unknown as Prisma.InputJsonValue,
      },
      include: { _count: { select: { products: true } } },
    });
    void this.restaurantsService.invalidatePublicMenuCache(restaurantId);
    return this.toOutput(category);
  }

  async update(restaurantId: string, id: string, dto: UpsertCategoryDto) {
    await this.prisma.category.updateMany({
      where: { id, restaurantId },
      data: {
        name: dto.name,
        description: dto.description,
        sortOrder: dto.sortOrder,
        isActive: dto.isActive,
        meatPointsJson: (dto.customizations?.meatPoints ?? []) as unknown as Prisma.InputJsonValue,
        sauceOptionsJson: (dto.customizations?.sauces ?? []) as unknown as Prisma.InputJsonValue,
        ingredientAddonsJson: (dto.customizations?.ingredientAddons ?? []) as unknown as Prisma.InputJsonValue,
        flavorOptionsJson: (dto.customizations?.flavorOptions ?? []) as unknown as Prisma.InputJsonValue,
        volumeOptionsJson: (dto.customizations?.volumeOptions ?? []) as unknown as Prisma.InputJsonValue,
        sizeOptionsJson: (dto.customizations?.sizeOptions ?? []) as unknown as Prisma.InputJsonValue,
        drinkOptionsJson: (dto.customizations?.drinkOptions ?? {}) as unknown as Prisma.InputJsonValue,
      },
    });
    const category = await this.prisma.category.findFirst({
      where: { id, restaurantId },
      include: { _count: { select: { products: true } } },
    });
    void this.restaurantsService.invalidatePublicMenuCache(restaurantId);
    return category ? this.toOutput(category) : null;
  }

  async remove(restaurantId: string, id: string) {
    await this.prisma.category.updateMany({
      where: { id, restaurantId },
      data: { isActive: false },
    });

    void this.restaurantsService.invalidatePublicMenuCache(restaurantId);
    return { success: true };
  }

  private toOutput(category: any) {
    const drinkOptions =
      category.drinkOptionsJson && typeof category.drinkOptionsJson === 'object' && !Array.isArray(category.drinkOptionsJson)
        ? category.drinkOptionsJson
        : {};

    return {
      ...category,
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
    };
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
}
