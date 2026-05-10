import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrintingService } from './printing.service';

@Injectable()
export class PrintingRecoveryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrintingRecoveryService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly printingService: PrintingService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.tick();
    }, 60_000);
    this.timer.unref?.();
    void this.tick();
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick() {
    if (this.running) return;
    this.running = true;

    try {
      await this.printingService.recoverStaleJobs();
    } catch (error: any) {
      this.logger.error(`Falha na recuperacao automatica da fila: ${error?.message || 'erro desconhecido'}`);
    } finally {
      this.running = false;
    }
  }
}
