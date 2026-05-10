import { INestApplication, Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    const optimizedUrl = buildOptimizedDatabaseUrl(process.env.DATABASE_URL);
    super(
      optimizedUrl
        ? {
            datasources: {
              db: { url: optimizedUrl },
            },
          }
        : {},
    );
  }

  async onModuleInit() {
    await this.$connect();
  }

  async enableShutdownHooks(app: INestApplication) {
    process.on('beforeExit', async () => {
      await app.close();
    });
  }
}

function buildOptimizedDatabaseUrl(raw?: string) {
  const input = String(raw || '').trim();
  if (!input) return '';

  try {
    const url = new URL(input);
    if (!url.searchParams.has('connection_limit')) {
      url.searchParams.set('connection_limit', process.env.DB_CONNECTION_LIMIT || '15');
    }
    if (!url.searchParams.has('pool_timeout')) {
      url.searchParams.set('pool_timeout', process.env.DB_POOL_TIMEOUT || '20');
    }
    if (!url.searchParams.has('connect_timeout')) {
      url.searchParams.set('connect_timeout', process.env.DB_CONNECT_TIMEOUT || '10');
    }
    return url.toString();
  } catch {
    return input;
  }
}
