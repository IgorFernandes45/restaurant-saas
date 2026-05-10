import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto';
import { AuthUser } from '../common/types/auth-user.type';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(dto: LoginDto) {
    const normalizedEmail = String(dto.email || '').trim().toLowerCase();
    const normalizedSlug = String(dto.restaurantSlug || '').trim().toLowerCase();

    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: normalizedSlug },
      select: {
        id: true,
        name: true,
        slug: true,
        subdomain: true,
        primaryColor: true,
        isActive: true,
      },
    });

    if (!restaurant?.isActive) {
      throw new UnauthorizedException('Credenciais invalidas');
    }

    const user = await this.prisma.user.findUnique({
      where: {
        restaurantId_email: {
          restaurantId: restaurant.id,
          email: normalizedEmail,
        },
      },
      select: {
        id: true,
        restaurantId: true,
        email: true,
        role: true,
        name: true,
        passwordHash: true,
        isActive: true,
      },
    });

    if (!user?.isActive) {
      throw new UnauthorizedException('Credenciais invalidas');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Credenciais invalidas');
    }

    const payload: AuthUser = {
      sub: user.id,
      restaurantId: user.restaurantId,
      email: user.email,
      role: user.role,
      name: user.name,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.config.get<string>('JWT_ACCESS_SECRET', 'access-secret'),
      expiresIn: '15m',
    });

    const refreshToken = await this.jwtService.signAsync(payload, {
      secret: this.config.get<string>('JWT_REFRESH_SECRET', 'refresh-secret'),
      expiresIn: '7d',
    });

    await this.prisma.$transaction([
      this.prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
      this.prisma.refreshToken.create({
        data: {
          token: refreshToken,
          userId: user.id,
          restaurantId: user.restaurantId,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      }),
    ]);

    return {
      accessToken,
      refreshToken,
      user: payload,
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        slug: restaurant.slug,
        subdomain: restaurant.subdomain,
        primaryColor: restaurant.primaryColor,
        settings: null,
        subscription: null,
      },
    };
  }

  async refresh(refreshToken: string) {
    const persisted = await this.prisma.refreshToken.findUnique({ where: { token: refreshToken } });
    if (!persisted || persisted.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token invalido');
    }

    const payload = await this.jwtService.verifyAsync<AuthUser>(refreshToken, {
      secret: this.config.get<string>('JWT_REFRESH_SECRET', 'refresh-secret'),
    });

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.config.get<string>('JWT_ACCESS_SECRET', 'access-secret'),
      expiresIn: '15m',
    });

    return { accessToken };
  }
}
