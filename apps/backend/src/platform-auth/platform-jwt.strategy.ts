import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class PlatformJwtStrategy extends PassportStrategy(Strategy, 'platform-jwt') {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_PLATFORM_SECRET', 'platform-secret'),
    });
  }

  validate(payload: Record<string, unknown>) {
    if (payload.scope !== 'platform') {
      throw new UnauthorizedException('Token da plataforma inválido');
    }

    return payload;
  }
}
