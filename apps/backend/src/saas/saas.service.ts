import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PlatformUserRole, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { QrCodeService } from '../qr-code/qr-code.service';
import { OnboardRestaurantDto } from './dto';

@Injectable()
export class SaasService {
  private readonly passwordHashCache = new Map<string, { hash: string; expiresAt: number }>();
  private readonly passwordHashCacheTtlMs = 5 * 60 * 1000;
  private readonly bcryptRounds = Math.max(Number(process.env.BCRYPT_ROUNDS || 10), 8);

  constructor(
    private readonly prisma: PrismaService,
    private readonly qrCodeService: QrCodeService,
  ) {}

  async listRestaurants() {
    return this.prisma.restaurant.findMany({
      include: {
        settings: true,
        users: { select: { id: true, role: true, isActive: true } },
        _count: { select: { orders: true, tables: true, users: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getRestaurant(id: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id },
      include: {
        settings: true,
        users: { select: { id: true, name: true, email: true, role: true, isActive: true } },
        tables: { orderBy: { number: 'asc' } },
        _count: { select: { orders: true, tables: true, users: true } },
      },
    });

    if (!restaurant) throw new NotFoundException('Tenant nao encontrado');
    return restaurant;
  }

  async getRestaurantQRCodes(id: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id },
      include: { tables: true },
    });

    if (!restaurant) throw new NotFoundException('Tenant nao encontrado');

    return Promise.all(
      restaurant.tables.sort((a, b) => a.number - b.number).map(async (table) => {
        const url = this.buildMenuUrl(restaurant.slug, table.number);
        return {
          id: table.id,
          number: table.number,
          label: table.label,
          url,
          svg: await this.qrCodeService.svg(url),
        };
      }),
    );
  }

  async onboardRestaurant(dto: OnboardRestaurantDto, actor?: { sub: string; role: PlatformUserRole }) {
    const normalizedBaseSlug = dto.slug ?? this.slugify(dto.restaurantName);
    const [slug, existingPlatformEmail] = await Promise.all([
      this.ensureUniqueSlug(normalizedBaseSlug),
      this.prisma.platformUser.findUnique({
        where: { email: dto.adminEmail },
        select: { id: true },
      }),
    ]);
    if (existingPlatformEmail) {
      throw new BadRequestException('O email do admin conflita com um usuario da plataforma');
    }

    const [subdomain, passwordHash] = await Promise.all([
      this.ensureUniqueSubdomain(dto.subdomain ?? slug),
      this.hashPassword(dto.adminPassword),
    ]);
    const tableCount = dto.tableCount ?? 12;

    const created = await this.prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({
        data: {
          name: dto.restaurantName,
          slug,
          subdomain,
          contactEmail: dto.contactEmail,
          contactPhone: dto.contactPhone,
          primaryColor: dto.primaryColor ?? '#16a34a',
          settings: {
            create: {
              whatsappPhone: dto.whatsappPhone ?? dto.contactPhone,
              themeJson: {
                heroVariant: 'premium-dark',
                accentColor: dto.primaryColor ?? '#16a34a',
              },
            },
          },
        },
      });

      const adminUser = await tx.user.create({
        data: {
          restaurantId: restaurant.id,
          name: dto.adminName,
          email: dto.adminEmail,
          passwordHash,
          role: UserRole.ADMIN,
        },
      });

      await tx.table.createMany({
        data: Array.from({ length: tableCount }).map((_, index) => ({
          restaurantId: restaurant.id,
          number: index + 1,
          label: `Mesa ${index + 1}`,
          qrcodeToken: `${restaurant.slug}-${index + 1}-${randomUUID()}`,
        })),
      });

      if (dto.seedMenu ?? true) {
        const food = await tx.category.create({
          data: { restaurantId: restaurant.id, name: 'Mais vendidos', sortOrder: 1 },
        });
        const drinks = await tx.category.create({
          data: { restaurantId: restaurant.id, name: 'Bebidas', sortOrder: 2 },
        });

        await tx.product.createMany({
          data: [
            {
              restaurantId: restaurant.id,
              categoryId: food.id,
              name: 'Smash Burger Premium',
              description: 'Blend 160g, cheddar e maionese da casa',
              price: 34.9,
              sector: 'KITCHEN',
              isFeatured: true,
              sortOrder: 1,
            },
            {
              restaurantId: restaurant.id,
              categoryId: food.id,
              name: 'Batata Trufada',
              description: 'Batata crocante com parmesao',
              price: 21.9,
              sector: 'KITCHEN',
              isFeatured: true,
              sortOrder: 2,
            },
            {
              restaurantId: restaurant.id,
              categoryId: drinks.id,
              name: 'Gin Tonica Signature',
              description: 'Gin, citricos e especiarias',
              price: 29.9,
              sector: 'BAR',
              isFeatured: true,
              sortOrder: 1,
            },
            {
              restaurantId: restaurant.id,
              categoryId: drinks.id,
              name: 'Limonada Siciliana',
              description: 'Refrescante, natural e gelada',
              price: 12.9,
              sector: 'BAR',
              isFeatured: true,
              sortOrder: 2,
            },
          ],
        });
      }

      return { restaurant, adminUser };
    });

    void this.prisma.saasAuditLog.create({
      data: {
        restaurantId: created.restaurant.id,
        platformUserId: actor?.sub,
        actorType: actor ? 'platform' : 'public-onboarding',
        action: 'restaurant.onboarded',
        entityType: 'restaurant',
        entityId: created.restaurant.id,
        metadata: {
          slug,
          subdomain,
          adminEmail: dto.adminEmail,
          tableCount,
        },
      },
    });

    return {
      ...created,
      loginUrl: '/login',
      saasAdminUrl: `/saas/restaurants/${created.restaurant.id}`,
      menuPreviewUrl: this.buildMenuUrl(created.restaurant.slug, 1),
    };
  }

  private async ensureUniqueSlug(candidate: string) {
    const baseSlug = this.slugify(candidate) || 'restaurante';
    let slug = baseSlug;
    let counter = 1;

    while (await this.prisma.restaurant.findUnique({ where: { slug } })) {
      counter += 1;
      slug = `${baseSlug}-${counter}`;
    }

    return slug;
  }

  private async ensureUniqueSubdomain(candidate: string) {
    const baseSubdomain = this.slugify(candidate) || 'restaurante';
    let subdomain = baseSubdomain;
    let counter = 1;

    while (await this.prisma.restaurant.findFirst({ where: { subdomain } })) {
      counter += 1;
      subdomain = `${baseSubdomain}-${counter}`;
    }

    return subdomain;
  }

  private slugify(value: string) {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 45);
  }

  private buildMenuUrl(slug: string, tableNumber: number) {
    const baseUrl = process.env.FRONTEND_PUBLIC_URL ?? 'http://localhost:3000';
    return `${baseUrl}/menu/${slug}/${tableNumber}`;
  }

  private async hashPassword(password: string) {
    const now = Date.now();
    const cacheKey = this.passwordCacheKey(password);
    const cached = this.passwordHashCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.hash;
    }

    const hash = await bcrypt.hash(password, this.bcryptRounds);
    this.passwordHashCache.set(cacheKey, { hash, expiresAt: now + this.passwordHashCacheTtlMs });
    if (this.passwordHashCache.size > 256) {
      this.prunePasswordHashCache(now);
    }
    return hash;
  }

  private prunePasswordHashCache(now = Date.now()) {
    for (const [key, entry] of this.passwordHashCache.entries()) {
      if (entry.expiresAt <= now) {
        this.passwordHashCache.delete(key);
      }
    }
    if (this.passwordHashCache.size <= 256) return;
    const keep = Array.from(this.passwordHashCache.entries())
      .sort((a, b) => b[1].expiresAt - a[1].expiresAt)
      .slice(0, 128);
    this.passwordHashCache.clear();
    for (const [password, entry] of keep) {
      this.passwordHashCache.set(password, entry);
    }
  }

  private passwordCacheKey(password: string) {
    return createHash('sha256').update(password).digest('hex');
  }
}
