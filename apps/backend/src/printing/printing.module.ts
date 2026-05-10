import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PrintingController, PublicPrintingController } from './printing.controller';
import { PrintingRecoveryService } from './printing-recovery.service';
import { PrintingService } from './printing.service';

@Module({
  imports: [PrismaModule],
  controllers: [PrintingController, PublicPrintingController],
  providers: [PrintingService, PrintingRecoveryService],
  exports: [PrintingService],
})
export class PrintingModule {}
