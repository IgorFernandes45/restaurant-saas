import { PrismaClient } from '@prisma/client';

function round(value: number) {
  return Number(value.toFixed(2));
}

function percentile(samples: number[], p: number) {
  if (!samples.length) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return round(sorted[idx]);
}

async function measure(name: string, iterations: number, fn: () => Promise<void>) {
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const started = performance.now();
    await fn();
    samples.push(performance.now() - started);
  }
  const avg = samples.reduce((acc, cur) => acc + cur, 0) / samples.length;
  return {
    name,
    iterations,
    avgMs: round(avg),
    p50Ms: percentile(samples, 50),
    p95Ms: percentile(samples, 95),
    minMs: round(Math.min(...samples)),
    maxMs: round(Math.max(...samples)),
  };
}

async function main() {
  const prisma = new PrismaClient();
  try {
    for (let i = 0; i < 5; i++) {
      await prisma.$queryRaw`SELECT 1`;
    }

    const [ping, countOrders, countOpenDineIn, listOpenSummary] = await Promise.all([
      measure('db.ping.select1', 80, async () => {
        await prisma.$queryRaw`SELECT 1`;
      }),
      measure('db.order.count', 60, async () => {
        await prisma.order.count();
      }),
      measure('db.order.count.open_dinein', 60, async () => {
        await prisma.order.count({
          where: {
            type: 'DINE_IN',
            status: { in: ['RECEIVED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'] },
          },
        });
      }),
      measure('db.order.find_open_summary', 40, async () => {
        await prisma.order.findMany({
          where: {
            type: 'DINE_IN',
            status: { in: ['RECEIVED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'] },
          },
          distinct: ['commandNumber'],
          select: {
            id: true,
            commandNumber: true,
            status: true,
            total: true,
            createdAt: true,
          },
          orderBy: [{ commandNumber: 'asc' }, { createdAt: 'desc' }],
          take: 120,
        });
      }),
    ]);

    const host = (() => {
      const raw = String(process.env.DATABASE_URL || '').trim();
      if (!raw) return 'unknown';
      try {
        return new URL(raw).hostname;
      } catch {
        return 'unknown';
      }
    })();

    console.log(
      JSON.stringify(
        {
          status: 'ok',
          measuredAt: new Date().toISOString(),
          databaseHost: host,
          metrics: [ping, countOrders, countOpenDineIn, listOpenSummary],
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
