import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ReportsService } from './reports.service';

@Injectable()
export class ReportsAutoCloseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReportsAutoCloseService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly reportsService: ReportsService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.tick();
    }, 30_000);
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
      const configs = await this.prisma.restaurantSettings.findMany({
        where: { autoCloseEnabled: true },
        select: {
          restaurantId: true,
          timezone: true,
          autoCloseTime: true,
          lastAutoCloseAt: true,
        },
      });

      const now = new Date();
      for (const config of configs) {
        const timezone = config.timezone || 'America/Sao_Paulo';
        const nowLocal = this.getLocalDateTime(now, timezone);
        if (!nowLocal) continue;
        if (nowLocal.time !== config.autoCloseTime) continue;

        const lastRunLocal = config.lastAutoCloseAt
          ? this.getLocalDateTime(config.lastAutoCloseAt, timezone)
          : null;
        if (lastRunLocal?.date === nowLocal.date) continue;

        try {
          const result = await this.reportsService.closeShiftSystem(config.restaurantId);
          this.logger.log(
            `Auto fechamento executado para restaurante ${config.restaurantId}: ${result.closedCommands} comandas`,
          );
        } catch (error) {
          this.logger.error(
            `Erro no auto fechamento do restaurante ${config.restaurantId}`,
            (error as Error)?.stack,
          );
        }
      }
    } finally {
      this.running = false;
    }
  }

  private getLocalDateTime(date: Date, timezone: string) {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });

      const parts = formatter.formatToParts(date);
      const get = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((part) => part.type === type)?.value ?? '';
      const year = get('year');
      const month = get('month');
      const day = get('day');
      const hour = get('hour');
      const minute = get('minute');

      if (!year || !month || !day || !hour || !minute) return null;
      return {
        date: `${year}-${month}-${day}`,
        time: `${hour}:${minute}`,
      };
    } catch {
      return null;
    }
  }
}
