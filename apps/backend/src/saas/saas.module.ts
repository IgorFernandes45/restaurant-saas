import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PlatformAuthModule } from '../platform-auth/platform-auth.module';
import { QrCodeModule } from '../qr-code/qr-code.module';
import { SaasController } from './saas.controller';
import { SaasService } from './saas.service';

@Module({
  imports: [PrismaModule, PlatformAuthModule, QrCodeModule],
  controllers: [SaasController],
  providers: [SaasService],
  exports: [SaasService],
})
export class SaasModule {}
