import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformLoginDto } from './dto';
import { PlatformAuthUser } from '../common/types/platform-auth-user.type';

@Injectable()
export class PlatformAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(dto: PlatformLoginDto) {
    const user = await this.prisma.platformUser.findUnique({ where: { email: dto.email } });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Credenciais da plataforma inválidas');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Credenciais da plataforma inválidas');
    }

    const payload: PlatformAuthUser = {
      sub: user.id,
      email: user.email,
      role: user.role,
      scope: 'platform',
      name: user.name,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.config.get<string>('JWT_PLATFORM_SECRET', 'platform-secret'),
      expiresIn: '12h',
    });

    return { accessToken, user: payload };
  }
}
