import { BadRequestException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma, PrintJobStatus, PrintTarget, ProductSector } from '@prisma/client';
import { randomBytes } from 'crypto';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ClaimPrintJobsDto,
  CreatePairingCodeDto,
  CreateTestPrintJobDto,
  ListPrintJobsQueryDto,
  PairAgentDto,
  ReportPrintJobResultDto,
  UpdatePrintingConfigDto,
} from './dto';

type ChannelConfig = {
  enabled: boolean;
  name: string;
  host: string;
  port: number;
  copies: number;
};

type PrintingConfig = {
  agentToken: string;
  pairingCode: string | null;
  pairingCodeExpiresAt: string | null;
  retryLimit: number;
  staleProcessingMinutes: number;
  kitchen: ChannelConfig;
  bar: ChannelConfig;
};

type LaunchPrintItem = {
  productName: string;
  quantity: number;
  notes?: string | null;
  sector: ProductSector;
  extras?: Array<{ name: string; price: number }>;
};

type LaunchPrintOrder = {
  id: string;
  code: number;
  commandNumber: number | null;
  source?: string | null;
  createdByUserName?: string | null;
  customerName?: string | null;
  createdAt?: Date | string;
  table?: { number: number } | null;
};

type QueueDiagnostic = {
  id: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  detail: string;
  actions: string[];
};

type LaunchQueueEntry = {
  restaurantId: string;
  order: LaunchPrintOrder;
  items: LaunchPrintItem[];
};

@Injectable()
export class PrintingService {
  private readonly logger = new Logger(PrintingService.name);
  private readonly runtimeConfigCache = new Map<string, { expiresAt: number; config: PrintingConfig }>();
  private readonly runtimeConfigCacheTtlMs = 15_000;
  private readonly launchQueue: LaunchQueueEntry[] = [];
  private readonly launchQueueBatchSize = 100;
  private readonly launchQueueFlushDelayMs = 25;
  private launchQueueTimer: NodeJS.Timeout | null = null;
  private launchQueueFlushing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async getAdminConfig(restaurantId: string) {
    const settings = await this.prisma.restaurantSettings.upsert({
      where: { restaurantId },
      create: { restaurantId },
      update: {},
      select: {
        restaurantId: true,
        printConfigJson: true,
      },
    });

    const normalized = this.normalizeConfig(settings.printConfigJson);
    await this.persistConfig(restaurantId, settings.printConfigJson, normalized);
    return {
      restaurantId,
      ...normalized,
    };
  }

  async updateAdminConfig(restaurantId: string, dto: UpdatePrintingConfigDto) {
    const current = await this.getAdminConfig(restaurantId);
    const merged: PrintingConfig = {
      agentToken: current.agentToken,
      pairingCode: current.pairingCode,
      pairingCodeExpiresAt: current.pairingCodeExpiresAt,
      retryLimit: dto.retryLimit ?? current.retryLimit,
      staleProcessingMinutes: dto.staleProcessingMinutes ?? current.staleProcessingMinutes,
      kitchen: {
        enabled: dto.kitchen?.enabled ?? current.kitchen.enabled,
        name: dto.kitchen?.name != null ? dto.kitchen.name.trim() : current.kitchen.name,
        host: dto.kitchen?.host != null ? dto.kitchen.host.trim() : current.kitchen.host,
        port: dto.kitchen?.port ?? current.kitchen.port,
        copies: dto.kitchen?.copies ?? current.kitchen.copies,
      },
      bar: {
        enabled: dto.bar?.enabled ?? current.bar.enabled,
        name: dto.bar?.name != null ? dto.bar.name.trim() : current.bar.name,
        host: dto.bar?.host != null ? dto.bar.host.trim() : current.bar.host,
        port: dto.bar?.port ?? current.bar.port,
        copies: dto.bar?.copies ?? current.bar.copies,
      },
    };

    const normalized = this.normalizeConfig(merged);
    await this.persistConfig(restaurantId, null, normalized);

    return {
      restaurantId,
      ...normalized,
    };
  }

  async rotateAgentToken(restaurantId: string) {
    const current = await this.getAdminConfig(restaurantId);
    const next: PrintingConfig = {
      agentToken: this.generateToken(),
      pairingCode: current.pairingCode,
      pairingCodeExpiresAt: current.pairingCodeExpiresAt,
      retryLimit: current.retryLimit,
      staleProcessingMinutes: current.staleProcessingMinutes,
      kitchen: current.kitchen,
      bar: current.bar,
    };

    await this.persistConfig(restaurantId, null, next);

    return {
      restaurantId,
      ...next,
    };
  }

  async listJobs(restaurantId: string, query: ListPrintJobsQueryDto) {
    const limit = query.limit ?? 40;
    const cacheKey = `printing:list-jobs:v2:${restaurantId}:${query.status ?? 'ALL'}:${query.target ?? 'ALL'}:${limit}`;
    return this.cache.getOrSetJson(cacheKey, 12, async () => {
      const runtimeConfig = await this.getRuntimeConfig(restaurantId);
      const staleAt = new Date(Date.now() - runtimeConfig.staleProcessingMinutes * 60_000);
      const where = {
        restaurantId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.target ? { target: query.target } : {}),
      };

      const [jobs, summary, total, pendingByTarget, oldestPending, staleProcessingCount] = await Promise.all([
        this.prisma.printJob.findMany({
          where,
          select: {
            id: true,
            target: true,
            status: true,
            attempts: true,
            maxAttempts: true,
            lastError: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
        }),
        this.prisma.printJob.groupBy({
          by: ['status'],
          where: { restaurantId },
          _count: { _all: true },
        }),
        this.prisma.printJob.count({ where }),
        this.prisma.printJob.groupBy({
          by: ['target'],
          where: { restaurantId, status: PrintJobStatus.PENDING },
          _count: { _all: true },
        }),
        this.prisma.printJob.findFirst({
          where: { restaurantId, status: PrintJobStatus.PENDING },
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true },
        }),
        this.prisma.printJob.count({
          where: {
            restaurantId,
            status: PrintJobStatus.PROCESSING,
            claimedAt: { lt: staleAt },
          },
        }),
      ]);

      const statusSummary = summary.reduce<Record<string, number>>((acc, item) => {
        acc[item.status] = item._count._all;
        return acc;
      }, {});

      const pendingByTargetMap = pendingByTarget.reduce<Record<string, number>>((acc, item) => {
        acc[item.target] = item._count._all;
        return acc;
      }, {});

      const health = this.buildQueueHealth({
        statusSummary,
        pendingByTargetMap,
        oldestPendingAt: oldestPending?.createdAt ?? null,
        staleProcessingCount,
      });

      return {
        total,
        jobs: jobs.map((job) => ({
          ...job,
        })),
        summary: statusSummary,
        health,
      };
    });
  }

  async recoverStaleJobs(restaurantId?: string) {
    const now = new Date();
    const restaurantIds = restaurantId
      ? [restaurantId]
      : (
          await this.prisma.printJob.findMany({
            where: { status: PrintJobStatus.PROCESSING },
            distinct: ['restaurantId'],
            select: { restaurantId: true },
          })
        ).map((item) => item.restaurantId);

    let scannedRestaurants = 0;
    let movedToPending = 0;
    let movedToFailed = 0;
    const details: Array<{
      restaurantId: string;
      staleFound: number;
      movedToPending: number;
      movedToFailed: number;
    }> = [];

    for (const currentRestaurantId of restaurantIds) {
      scannedRestaurants += 1;
      const config = await this.getRuntimeConfig(currentRestaurantId);
      const staleAt = new Date(now.getTime() - config.staleProcessingMinutes * 60_000);

      const staleJobs = await this.prisma.printJob.findMany({
        where: {
          restaurantId: currentRestaurantId,
          status: PrintJobStatus.PROCESSING,
          claimedAt: { lt: staleAt },
        },
        select: { id: true, attempts: true, maxAttempts: true },
      });

      if (!staleJobs.length) continue;

      const retryableIds = staleJobs
        .filter((job) => job.attempts < job.maxAttempts)
        .map((job) => job.id);
      const exhaustedIds = staleJobs
        .filter((job) => job.attempts >= job.maxAttempts)
        .map((job) => job.id);

      if (retryableIds.length) {
        const result = await this.prisma.printJob.updateMany({
          where: { id: { in: retryableIds } },
          data: {
            status: PrintJobStatus.PENDING,
            claimedAt: null,
            claimedBy: null,
          },
        });
        movedToPending += result.count;
      }

      if (exhaustedIds.length) {
        const result = await this.prisma.printJob.updateMany({
          where: { id: { in: exhaustedIds } },
          data: {
            status: PrintJobStatus.FAILED,
            claimedAt: null,
            claimedBy: null,
            lastError: 'Tempo limite do agente excedido sem retorno.',
          },
        });
        movedToFailed += result.count;
      }

      details.push({
        restaurantId: currentRestaurantId,
        staleFound: staleJobs.length,
        movedToPending: retryableIds.length,
        movedToFailed: exhaustedIds.length,
      });
    }

    if (movedToPending > 0 || movedToFailed > 0) {
      this.logger.warn(
        `Recuperacao da fila de impressao: ${movedToPending} jobs reenfileirados e ${movedToFailed} jobs marcados como falha.`,
      );
    }

    return {
      scannedRestaurants,
      movedToPending,
      movedToFailed,
      details,
    };
  }

  async createPairingCode(restaurantId: string, dto: CreatePairingCodeDto) {
    const current = await this.getAdminConfig(restaurantId);
    const expiresInMinutes = dto.expiresInMinutes ?? 10;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiresInMinutes * 60_000);
    const next: PrintingConfig = {
      ...current,
      pairingCode: this.generatePairingCode(),
      pairingCodeExpiresAt: expiresAt.toISOString(),
    };
    await this.persistConfig(restaurantId, null, next);

    return {
      pairingCode: next.pairingCode,
      pairingCodeExpiresAt: next.pairingCodeExpiresAt,
      expiresInMinutes,
    };
  }

  async pairAgent(dto: PairAgentDto) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: dto.restaurantSlug },
      select: { id: true, slug: true, name: true },
    });
    if (!restaurant) throw new NotFoundException('Restaurante nao encontrado');

    const config = await this.getRuntimeConfig(restaurant.id);
    const typedCode = (dto.pairingCode || '').trim();
    const expectedCode = config.pairingCode || '';
    if (!typedCode || !expectedCode || typedCode !== expectedCode) {
      throw new UnauthorizedException('Codigo de pareamento invalido');
    }

    if (!config.pairingCodeExpiresAt || new Date(config.pairingCodeExpiresAt).getTime() < Date.now()) {
      throw new UnauthorizedException('Codigo de pareamento expirado');
    }

    const nextConfig: PrintingConfig = {
      ...config,
      pairingCode: null,
      pairingCodeExpiresAt: null,
    };
    await this.persistConfig(restaurant.id, null, nextConfig);

    return {
      restaurant: {
        id: restaurant.id,
        slug: restaurant.slug,
        name: restaurant.name,
      },
      agentName: dto.agentName?.trim() || 'PrintAgent',
      token: config.agentToken,
      pollIntervalMs: 2500,
      claimLimit: 8,
      claimedAt: new Date().toISOString(),
    };
  }

  async createTestJob(restaurantId: string, dto: CreateTestPrintJobDto) {
    const config = await this.getRuntimeConfig(restaurantId);
    const channel = dto.target === PrintTarget.KITCHEN ? config.kitchen : config.bar;

    if (!channel.enabled || !channel.host) {
      throw new BadRequestException('Configure IP e ative a impressora antes de enviar teste.');
    }

    const now = new Date();
    const payload = {
      kind: 'TEST_PRINT',
      createdAt: now.toISOString(),
      textLines: [
        '*** TESTE IMPRESSAO ***',
        `Setor: ${dto.target === PrintTarget.KITCHEN ? 'COZINHA' : 'BAR'}`,
        `Data: ${this.formatDate(now)}`,
        'Se voce leu isso, a conexao esta ok.',
      ],
    };

    const job = await this.prisma.printJob.create({
      data: {
        restaurantId,
        target: dto.target,
        status: PrintJobStatus.PENDING,
        payloadJson: payload as any,
        maxAttempts: config.retryLimit,
      },
    });

    return job;
  }

  async claimJobs(dto: ClaimPrintJobsDto) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: dto.restaurantSlug },
      select: { id: true, slug: true, name: true },
    });
    if (!restaurant) throw new NotFoundException('Restaurante nao encontrado');

    const config = await this.getRuntimeConfig(restaurant.id);
    if (!config.agentToken || config.agentToken !== dto.token) {
      throw new UnauthorizedException('Token do agente invalido');
    }

    const now = new Date();
    const staleAt = new Date(now.getTime() - config.staleProcessingMinutes * 60_000);
    const take = dto.limit ?? 8;
    const agentName = dto.agentName?.trim() || 'PrintAgent';

    await this.prisma.printJob.updateMany({
      where: {
        restaurantId: restaurant.id,
        status: PrintJobStatus.PROCESSING,
        claimedAt: { lt: staleAt },
        attempts: { lt: config.retryLimit },
      },
      data: {
        status: PrintJobStatus.PENDING,
        claimedAt: null,
        claimedBy: null,
      },
    });

    const claimed = await this.prisma.$transaction(async (tx) => {
      const candidates = await tx.printJob.findMany({
        where: {
          restaurantId: restaurant.id,
          status: PrintJobStatus.PENDING,
          attempts: { lt: config.retryLimit },
        },
        orderBy: { createdAt: 'asc' },
        take,
      });

      const confirmed: typeof candidates = [];
      for (const candidate of candidates) {
        const lock = await tx.printJob.updateMany({
          where: {
            id: candidate.id,
            status: PrintJobStatus.PENDING,
          },
          data: {
            status: PrintJobStatus.PROCESSING,
            claimedAt: now,
            claimedBy: agentName,
            attempts: { increment: 1 },
          },
        });
        if (lock.count > 0) {
          confirmed.push(candidate);
        }
      }
      return confirmed;
    });

    return {
      restaurant: {
        id: restaurant.id,
        slug: restaurant.slug,
        name: restaurant.name,
      },
      claimedAt: now.toISOString(),
      jobs: claimed.map((job) => {
        const channel = job.target === PrintTarget.KITCHEN ? config.kitchen : config.bar;
        return {
          id: job.id,
          target: job.target,
          attempts: job.attempts + 1,
          maxAttempts: job.maxAttempts,
          payload: job.payloadJson,
          printer: {
            host: channel.host,
            port: channel.port,
            copies: channel.copies,
            name: channel.name,
          },
        };
      }),
    };
  }

  async reportJobResult(jobId: string, dto: ReportPrintJobResultDto) {
    if (dto.status !== PrintJobStatus.PRINTED && dto.status !== PrintJobStatus.FAILED) {
      throw new BadRequestException('Status invalido para retorno do agente');
    }

    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: dto.restaurantSlug },
      select: { id: true },
    });
    if (!restaurant) throw new NotFoundException('Restaurante nao encontrado');

    const config = await this.getRuntimeConfig(restaurant.id);
    if (!config.agentToken || config.agentToken !== dto.token) {
      throw new UnauthorizedException('Token do agente invalido');
    }

    const job = await this.prisma.printJob.findFirst({
      where: { id: jobId, restaurantId: restaurant.id },
    });
    if (!job) throw new NotFoundException('Job de impressao nao encontrado');

    if (dto.status === PrintJobStatus.PRINTED) {
      const updated = await this.prisma.printJob.update({
        where: { id: job.id },
        data: {
          status: PrintJobStatus.PRINTED,
          printedAt: new Date(),
          lastError: null,
        },
      });
      return updated;
    }

    const shouldRetry = job.attempts < job.maxAttempts;
    const updated = await this.prisma.printJob.update({
      where: { id: job.id },
      data: {
        status: shouldRetry ? PrintJobStatus.PENDING : PrintJobStatus.FAILED,
        claimedAt: null,
        claimedBy: null,
        lastError: dto.errorMessage?.slice(0, 500) || 'Falha sem detalhe',
      },
    });
    return updated;
  }

  async retryJob(restaurantId: string, jobId: string) {
    const job = await this.prisma.printJob.findFirst({
      where: { id: jobId, restaurantId },
    });
    if (!job) throw new NotFoundException('Job de impressao nao encontrado');

    return this.prisma.printJob.update({
      where: { id: job.id },
      data: {
        status: PrintJobStatus.PENDING,
        attempts: 0,
        claimedAt: null,
        claimedBy: null,
        printedAt: null,
        lastError: null,
      },
    });
  }

  async enqueueOrderLaunch(restaurantId: string, order: LaunchPrintOrder, items: LaunchPrintItem[]) {
    if (!items.length) return;
    this.launchQueue.push({ restaurantId, order, items });

    if (this.launchQueue.length >= this.launchQueueBatchSize) {
      void this.flushLaunchQueue();
      return;
    }
    this.scheduleLaunchQueueFlush();
  }

  private async getRuntimeConfig(restaurantId: string, options?: { force?: boolean }) {
    const now = Date.now();
    const cached = this.runtimeConfigCache.get(restaurantId);
    if (!options?.force && cached && cached.expiresAt > now) {
      return cached.config;
    }

    const settings = await this.prisma.restaurantSettings.findUnique({
      where: { restaurantId },
      select: { printConfigJson: true },
    });
    const config = this.normalizeConfig(settings?.printConfigJson);
    this.runtimeConfigCache.set(restaurantId, {
      expiresAt: now + this.runtimeConfigCacheTtlMs,
      config,
    });
    return config;
  }

  private scheduleLaunchQueueFlush() {
    if (this.launchQueueTimer) return;
    this.launchQueueTimer = setTimeout(() => {
      this.launchQueueTimer = null;
      void this.flushLaunchQueue();
    }, this.launchQueueFlushDelayMs);
    this.launchQueueTimer.unref?.();
  }

  private async flushLaunchQueue() {
    if (this.launchQueueFlushing) return;
    this.launchQueueFlushing = true;

    try {
      while (this.launchQueue.length > 0) {
        const batch = this.launchQueue.splice(0, this.launchQueueBatchSize);
        const configs = new Map<string, PrintingConfig>();
        const jobs: Prisma.PrintJobCreateManyInput[] = [];

        for (const entry of batch) {
          try {
            const config =
              configs.get(entry.restaurantId) ||
              (await this.getRuntimeConfig(entry.restaurantId));
            if (!configs.has(entry.restaurantId)) {
              configs.set(entry.restaurantId, config);
            }
            jobs.push(...this.buildLaunchJobs(entry.restaurantId, entry.order, entry.items, config));
          } catch (error: any) {
            const message = error?.message || 'erro ao montar job de impressao';
            this.logger.warn(`Falha ao preparar job de impressao: ${message}`);
          }
        }

        if (jobs.length) {
          await this.prisma.printJob.createMany({ data: jobs });
        }
      }
    } catch (error: any) {
      const message = error?.message || 'erro ao gravar fila de impressao';
      this.logger.error(`Falha ao descarregar fila de impressao: ${message}`);
    } finally {
      this.launchQueueFlushing = false;
      if (this.launchQueue.length > 0) {
        this.scheduleLaunchQueueFlush();
      }
    }
  }

  private buildLaunchJobs(
    restaurantId: string,
    order: LaunchPrintOrder,
    items: LaunchPrintItem[],
    config: PrintingConfig,
  ): Prisma.PrintJobCreateManyInput[] {
    const kitchenItems = items.filter((item) => item.sector === ProductSector.KITCHEN);
    const barItems = items.filter((item) => item.sector === ProductSector.BAR);
    const jobs: Prisma.PrintJobCreateManyInput[] = [];

    if (kitchenItems.length > 0 && config.kitchen.enabled && config.kitchen.host) {
      jobs.push({
        restaurantId,
        target: PrintTarget.KITCHEN,
        status: PrintJobStatus.PENDING,
        orderId: order.id,
        orderCode: order.code,
        commandNumber: order.commandNumber,
        tableNumber: order.table?.number ?? order.commandNumber ?? null,
        source: order.source as any,
        waiterName: order.createdByUserName ?? null,
        customerName: order.customerName ?? null,
        payloadJson: this.buildOrderLaunchPayload(PrintTarget.KITCHEN, order, kitchenItems),
        maxAttempts: config.retryLimit,
      });
    }

    if (barItems.length > 0 && config.bar.enabled && config.bar.host) {
      jobs.push({
        restaurantId,
        target: PrintTarget.BAR,
        status: PrintJobStatus.PENDING,
        orderId: order.id,
        orderCode: order.code,
        commandNumber: order.commandNumber,
        tableNumber: order.table?.number ?? order.commandNumber ?? null,
        source: order.source as any,
        waiterName: order.createdByUserName ?? null,
        customerName: order.customerName ?? null,
        payloadJson: this.buildOrderLaunchPayload(PrintTarget.BAR, order, barItems),
        maxAttempts: config.retryLimit,
      });
    }

    return jobs;
  }

  private normalizeConfig(raw: unknown): PrintingConfig {
    const source = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
    const kitchen = source.kitchen && typeof source.kitchen === 'object' ? source.kitchen : {};
    const bar = source.bar && typeof source.bar === 'object' ? source.bar : {};

    return {
      agentToken: this.asString(source.agentToken) || this.generateToken(),
      pairingCode: this.asString(source.pairingCode) || null,
      pairingCodeExpiresAt: this.toIsoDateOrNull(source.pairingCodeExpiresAt),
      retryLimit: this.toInt(source.retryLimit, 3, 1, 10),
      staleProcessingMinutes: this.toInt(source.staleProcessingMinutes, 2, 1, 30),
      kitchen: {
        enabled: Boolean(kitchen.enabled),
        name: this.asString(kitchen.name) || 'Impressora cozinha',
        host: this.asString(kitchen.host),
        port: this.toInt(kitchen.port, 9100, 1, 65535),
        copies: this.toInt(kitchen.copies, 1, 1, 5),
      },
      bar: {
        enabled: Boolean(bar.enabled),
        name: this.asString(bar.name) || 'Impressora bar',
        host: this.asString(bar.host),
        port: this.toInt(bar.port, 9100, 1, 65535),
        copies: this.toInt(bar.copies, 1, 1, 5),
      },
    };
  }

  private buildQueueHealth(input: {
    statusSummary: Record<string, number>;
    pendingByTargetMap: Record<string, number>;
    oldestPendingAt: Date | null;
    staleProcessingCount: number;
  }) {
    const pendingTotal = Number(input.statusSummary.PENDING || 0);
    const failedTotal = Number(input.statusSummary.FAILED || 0);
    const processingTotal = Number(input.statusSummary.PROCESSING || 0);
    const printedTotal = Number(input.statusSummary.PRINTED || 0);
    const pendingKitchen = Number(input.pendingByTargetMap.KITCHEN || 0);
    const pendingBar = Number(input.pendingByTargetMap.BAR || 0);
    const oldestPendingMinutes = input.oldestPendingAt
      ? Math.max(0, Math.floor((Date.now() - input.oldestPendingAt.getTime()) / 60_000))
      : 0;

    let level: 'OK' | 'WARNING' | 'CRITICAL' = 'OK';
    if (pendingTotal >= 30 || failedTotal > 0 || oldestPendingMinutes >= 10) level = 'WARNING';
    if (pendingTotal >= 80 || input.staleProcessingCount > 0 || oldestPendingMinutes >= 30) level = 'CRITICAL';

    const message =
      level === 'CRITICAL'
        ? 'Fila com risco alto. Verifique o agente de impressao e a conexao da impressora.'
        : level === 'WARNING'
        ? 'Fila crescendo. Monitorar agente e rede para evitar atrasos.'
        : 'Fila de impressao saudavel.';
    const diagnostics: QueueDiagnostic[] = [];

    if (input.staleProcessingCount > 0) {
      diagnostics.push({
        id: 'stale-processing',
        severity: 'CRITICAL',
        title: 'Jobs travados em processamento',
        detail: `Existem ${input.staleProcessingCount} job(s) sem retorno do agente no tempo esperado.`,
        actions: ['recover-stale', 'check-agent'],
      });
    }

    if (pendingTotal > 0 && processingTotal === 0 && oldestPendingMinutes >= 5) {
      diagnostics.push({
        id: 'agent-offline-suspected',
        severity: oldestPendingMinutes >= 15 ? 'CRITICAL' : 'WARNING',
        title: 'Agente possivelmente offline',
        detail:
          'A fila esta acumulando sem jobs em processamento. Valide o conector no PC e se o token esta sincronizado.',
        actions: ['generate-pairing-code', 'rotate-token', 'check-agent'],
      });
    }

    if (failedTotal > 0) {
      diagnostics.push({
        id: 'failed-jobs',
        severity: failedTotal >= 10 ? 'CRITICAL' : 'WARNING',
        title: 'Falhas recentes de impressao',
        detail: `${failedTotal} job(s) com falha. Reenfileire e revise rede/IP/porta das impressoras.`,
        actions: ['retry-failed', 'send-test-ticket'],
      });
    }

    if (pendingTotal === 0 && failedTotal === 0 && input.staleProcessingCount === 0) {
      diagnostics.push({
        id: 'queue-healthy',
        severity: 'INFO',
        title: 'Fila estabilizada',
        detail: 'Sem pendencias criticas no momento.',
        actions: [],
      });
    }

    return {
      level,
      message,
      diagnostics,
      pendingTotal,
      processingTotal,
      failedTotal,
      printedTotal,
      pendingByTarget: {
        KITCHEN: pendingKitchen,
        BAR: pendingBar,
      },
      staleProcessingCount: input.staleProcessingCount,
      oldestPendingAt: input.oldestPendingAt?.toISOString() ?? null,
      oldestPendingMinutes,
    };
  }

  private async persistConfig(
    restaurantId: string,
    currentRaw: unknown,
    nextConfig: PrintingConfig,
  ) {
    const current = currentRaw ? JSON.stringify(currentRaw) : '';
    const next = JSON.stringify(nextConfig);
    if (current === next) return;

    await this.prisma.restaurantSettings.upsert({
      where: { restaurantId },
      create: {
        restaurantId,
        printConfigJson: nextConfig as any,
      },
      update: {
        printConfigJson: nextConfig as any,
      },
    });
    this.runtimeConfigCache.delete(restaurantId);
  }

  private buildOrderLaunchPayload(target: PrintTarget, order: LaunchPrintOrder, items: LaunchPrintItem[]) {
    const sectorLabel = target === PrintTarget.KITCHEN ? 'COZINHA' : 'BAR';
    const createdAt = order.createdAt ? new Date(order.createdAt) : new Date();
    const lines: string[] = [
      `*** NOVO PEDIDO ${sectorLabel} ***`,
      `Pedido: #${order.code}`,
      `Comanda: ${order.commandNumber ?? '-'}`,
      `Mesa: ${order.table?.number ?? order.commandNumber ?? '-'}`,
      `Origem: ${this.toPlain(order.source || '-')}`,
      `Operador: ${this.toPlain(order.createdByUserName || 'Sistema')}`,
      `Cliente: ${this.toPlain(order.customerName || '-')}`,
      `Horario: ${this.formatDate(createdAt)}`,
      '------------------------------',
    ];

    for (const item of items) {
      lines.push(`${item.quantity}x ${this.toPlain(item.productName)}`);
      if (item.extras?.length) {
        lines.push(`+ ${item.extras.map((extra) => this.toPlain(extra.name)).join(', ')}`);
      }
      if (item.notes?.trim()) {
        lines.push(`Obs: ${this.toPlain(item.notes)}`);
      }
      lines.push('------------------------------');
    }

    return {
      kind: 'ORDER_LAUNCH',
      target,
      orderId: order.id,
      orderCode: order.code,
      commandNumber: order.commandNumber,
      tableNumber: order.table?.number ?? order.commandNumber ?? null,
      source: order.source ?? null,
      waiterName: order.createdByUserName ?? null,
      customerName: order.customerName ?? null,
      createdAt: createdAt.toISOString(),
      items: items.map((item) => ({
        quantity: item.quantity,
        name: item.productName,
        notes: item.notes ?? null,
        extras: item.extras ?? [],
      })),
      textLines: lines,
    };
  }

  private toInt(value: unknown, fallback: number, min: number, max: number) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(min, Math.min(max, Math.round(parsed)));
  }

  private asString(value: unknown) {
    if (typeof value !== 'string') return '';
    return value.trim();
  }

  private generateToken() {
    return randomBytes(24).toString('hex');
  }

  private generatePairingCode() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  private toIsoDateOrNull(value: unknown) {
    const raw = this.asString(value);
    if (!raw) return null;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString();
  }

  private formatDate(date: Date) {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }

  private toPlain(value: string) {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, '');
  }
}
