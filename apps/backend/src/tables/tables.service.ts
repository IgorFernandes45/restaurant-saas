import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { QrCodeService } from '../qr-code/qr-code.service';
import { UpsertTableDto } from './dto';

@Injectable()
export class TablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly qrCodeService: QrCodeService,
  ) {}

  async findAll(restaurantId: string) {
    const cacheKey = this.listCacheKey(restaurantId);
    return this.cache.getOrSetJson(cacheKey, 8, async () => {
      return this.prisma.table.findMany({
        where: { restaurantId },
        select: { id: true, number: true, label: true, isActive: true, qrcodeToken: true },
        orderBy: [{ isActive: 'desc' }, { number: 'asc' }],
      });
    });
  }

  async create(restaurantId: string, dto: UpsertTableDto) {
    const created = await this.prisma.table.create({
      data: { restaurantId, ...dto, qrcodeToken: `${dto.number}-${randomUUID()}` },
    });
    await this.cache.del(this.listCacheKey(restaurantId));
    return created;
  }

  async update(restaurantId: string, id: string, dto: UpsertTableDto) {
    await this.prisma.table.updateMany({ where: { id, restaurantId }, data: dto });
    await this.cache.del(this.listCacheKey(restaurantId));
    return this.prisma.table.findFirst({ where: { id, restaurantId } });
  }

  async remove(restaurantId: string, id: string) {
    await this.prisma.table.updateMany({
      where: { id, restaurantId },
      data: { isActive: false },
    });

    await this.cache.del(this.listCacheKey(restaurantId));
    return { success: true };
  }

  async getQrCode(restaurantId: string, id: string) {
    const table = await this.prisma.table.findFirst({
      where: { id, restaurantId },
      include: { restaurant: true },
    });

    if (!table) {
      return null;
    }

    const baseUrl = process.env.FRONTEND_PUBLIC_URL ?? 'http://localhost:3000';
    const encodedTableToken = encodeURIComponent(table.qrcodeToken);
    const url = `${baseUrl}/menu/${table.restaurant.slug}/${table.number}?tableToken=${encodedTableToken}`;
    return {
      tableId: table.id,
      number: table.number,
      url,
      svg: await this.qrCodeService.svg(url),
      dataUrl: await this.qrCodeService.dataUrl(url),
    };
  }

  async history(restaurantId: string, id: string) {
    const table = await this.prisma.table.findFirst({ where: { id, restaurantId } });
    if (!table) {
      return null;
    }

    return {
      table,
      orders: await this.prisma.order.findMany({
        where: { restaurantId, tableId: table.id },
        include: { items: true, createdByUser: true },
        orderBy: { createdAt: 'desc' },
      }),
    };
  }

  private listCacheKey(restaurantId: string) {
    return `tables:list:v2:${restaurantId}`;
  }
}
