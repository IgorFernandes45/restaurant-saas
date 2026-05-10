import { Module } from '@nestjs/common';
import { QrCodeModule } from '../qr-code/qr-code.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [QrCodeModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
