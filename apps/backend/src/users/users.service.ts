import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { QrCodeService } from '../qr-code/qr-code.service';
import { CreateUserDto, UpdateUserDto } from './dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly qrCodeService: QrCodeService,
  ) {}

  findAll(restaurantId: string) {
    return this.prisma.user.findMany({ where: { restaurantId }, orderBy: { createdAt: 'desc' } });
  }

  async create(restaurantId: string, dto: CreateUserDto) {
    const exists = await this.prisma.user.findFirst({ where: { restaurantId, email: dto.email } });
    if (exists) throw new ConflictException('E-mail já cadastrado');

    return this.prisma.user.create({
      data: {
        restaurantId,
        name: dto.name,
        email: dto.email,
        passwordHash: await bcrypt.hash(dto.password, 10),
        role: dto.role,
      },
    });
  }

  async update(restaurantId: string, id: string, dto: UpdateUserDto) {
    const { password, ...rest } = dto as UpdateUserDto & { password?: string };
    const data: Record<string, unknown> = { ...rest };
    if (password) {
      data.passwordHash = await bcrypt.hash(password, 10);
    }

    await this.prisma.user.updateMany({ where: { id, restaurantId }, data });
    return this.prisma.user.findFirst({ where: { id, restaurantId } });
  }

  async remove(restaurantId: string, id: string) {
    await this.prisma.user.updateMany({
      where: { id, restaurantId },
      data: { isActive: false },
    });

    return { success: true };
  }

  async waiterQrCode(restaurantId: string, userId: string) {
    const waiter = await this.prisma.user.findFirst({
      where: {
        id: userId,
        restaurantId,
        role: UserRole.WAITER,
        isActive: true,
      },
      include: {
        restaurant: {
          select: { slug: true },
        },
      },
    });

    if (!waiter) {
      throw new NotFoundException('Garcom nao encontrado');
    }

    const baseUrl = process.env.FRONTEND_PUBLIC_URL ?? 'http://localhost:3000';
    const waiterName = encodeURIComponent(waiter.name);
    const restaurantSlug = encodeURIComponent(waiter.restaurant.slug);
    const waiterId = encodeURIComponent(waiter.id);
    const url = `${baseUrl}/waiter/scan?restaurantSlug=${restaurantSlug}&waiterName=${waiterName}&waiterId=${waiterId}`;

    return {
      waiterId: waiter.id,
      waiterName: waiter.name,
      restaurantSlug: waiter.restaurant.slug,
      url,
      svg: await this.qrCodeService.svg(url),
      dataUrl: await this.qrCodeService.dataUrl(url),
    };
  }
}
