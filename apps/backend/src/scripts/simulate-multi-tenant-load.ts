/* eslint-disable no-console */

type LoginResponse = {
  accessToken: string;
  user: { sub: string; role: string; name: string };
};

type TableRow = { id: string; number: number; isActive: boolean };
type ProductRow = { id: string; sector: 'KITCHEN' | 'BAR'; isActive: boolean };
type RestaurantSeed = {
  slug: string;
  adminEmail: string;
  waiterEmail?: string;
};
type RestaurantRuntime = {
  slug: string;
  adminEmail: string;
  waiterEmail?: string;
  adminToken: string;
  waiterToken?: string;
  tables: TableRow[];
  products: ProductRow[];
  activeTableNumbers: number[];
  activeProductIds: string[];
};

type Metric = {
  count: number;
  errors: number;
  totalMs: number;
  minMs: number;
  maxMs: number;
  samples: number[];
};

const API_BASE = process.env.API_BASE || 'http://localhost:4000/api';
const PASSWORD = process.env.DEFAULT_PASSWORD || '123456';
const TARGET_RESTAURANTS = Math.max(Number(process.env.LOAD_RESTAURANTS || 6), 2);
const ROUNDS = Math.max(Number(process.env.LOAD_ROUNDS || 12), 3);

function randomPick<T>(list: T[]) {
  return list[Math.floor(Math.random() * list.length)];
}

function round2(value: number) {
  return Number(value.toFixed(2));
}

function percentile(values: number[], pct: number) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1));
  return round2(sorted[index]);
}

async function api<T>(path: string, init?: RequestInit, token?: string): Promise<T> {
  const headers = new Headers(init?.headers || {});
  headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    const raw = await response.text();
    throw new Error(`HTTP ${response.status} ${path} -> ${raw}`);
  }

  return (await response.json()) as T;
}

function registerMetric(
  metrics: Map<string, Metric>,
  key: string,
  elapsedMs: number,
  ok: boolean,
) {
  const current = metrics.get(key) ?? {
    count: 0,
    errors: 0,
    totalMs: 0,
    minMs: Number.POSITIVE_INFINITY,
    maxMs: 0,
    samples: [],
  };
  current.count += 1;
  current.totalMs += elapsedMs;
  current.minMs = Math.min(current.minMs, elapsedMs);
  current.maxMs = Math.max(current.maxMs, elapsedMs);
  current.samples.push(elapsedMs);
  if (!ok) current.errors += 1;
  metrics.set(key, current);
}

async function measured<T>(
  metrics: Map<string, Metric>,
  key: string,
  fn: () => Promise<T>,
) {
  const started = performance.now();
  try {
    const data = await fn();
    registerMetric(metrics, key, performance.now() - started, true);
    return data;
  } catch (error) {
    registerMetric(metrics, key, performance.now() - started, false);
    throw error;
  }
}

async function safeMeasured<T>(
  metrics: Map<string, Metric>,
  key: string,
  fn: () => Promise<T>,
  errors: string[],
) {
  try {
    return await measured(metrics, key, fn);
  } catch (error: any) {
    errors.push(`${key}: ${error?.message || 'erro desconhecido'}`);
    return null;
  }
}

async function login(slug: string, email: string) {
  return api<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ restaurantSlug: slug, email, password: PASSWORD }),
  });
}

async function ensureRestaurants(
  metrics: Map<string, Metric>,
  target: number,
  errors: string[],
) {
  const seeds: RestaurantSeed[] = [
    { slug: 'restaurante-demo', adminEmail: 'admin@demo.com', waiterEmail: 'garcom@demo.com' },
    { slug: 'bistro-bravo', adminEmail: 'admin@bravo.com' },
  ];

  if (target <= seeds.length) return seeds.slice(0, target);

  const stamp = Date.now();
  const missing = target - seeds.length;
  for (let i = 0; i < missing; i += 1) {
    const slug = `load-${stamp}-${i + 1}`;
    const adminEmail = `load.admin.${stamp}.${i + 1}@mail.com`;

    const payload = {
      restaurantName: `Load Test ${i + 1}`,
      slug,
      contactEmail: `contato.${stamp}.${i + 1}@mail.com`,
      contactPhone: `11999${String(10000 + i).slice(-5)}`,
      adminName: `Admin Load ${i + 1}`,
      adminEmail,
      adminPassword: PASSWORD,
      tableCount: 18,
      seedMenu: true,
    };

    await safeMeasured(
      metrics,
      'saas.onboarding',
      () =>
        api('/saas/onboarding', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      errors,
    );
    seeds.push({ slug, adminEmail });
  }

  return seeds;
}

async function bootstrapRestaurant(
  metrics: Map<string, Metric>,
  seed: RestaurantSeed,
  errors: string[],
): Promise<RestaurantRuntime | null> {
  const admin = await safeMeasured(metrics, 'auth.login.admin', () => login(seed.slug, seed.adminEmail), errors);
  if (!admin) return null;

  const waiter = seed.waiterEmail
    ? await safeMeasured(metrics, 'auth.login.waiter', () => login(seed.slug, seed.waiterEmail!), errors)
    : null;

  const [tables, products] = await Promise.all([
    safeMeasured(metrics, 'tables.list', () => api<TableRow[]>('/tables', undefined, admin.accessToken), errors),
    safeMeasured(metrics, 'products.list', () => api<ProductRow[]>('/products', undefined, admin.accessToken), errors),
  ]);
  if (!tables || !products) return null;

  const activeTables = tables.filter((table) => table.isActive !== false);
  const activeProducts = products.filter((product) => product.isActive !== false);
  if (!activeTables.length || !activeProducts.length) {
    errors.push(`bootstrap.${seed.slug}: sem mesas/produtos ativos`);
    return null;
  }

  return {
    slug: seed.slug,
    adminEmail: seed.adminEmail,
    waiterEmail: seed.waiterEmail,
    adminToken: admin.accessToken,
    waiterToken: waiter?.accessToken,
    tables: activeTables,
    products: activeProducts,
    activeTableNumbers: activeTables.map((table) => table.number),
    activeProductIds: activeProducts.map((product) => product.id),
  };
}

async function runRound(
  restaurant: RestaurantRuntime,
  metrics: Map<string, Metric>,
  month: string,
  errors: string[],
  round: number,
) {
  const tableNumber = randomPick(restaurant.activeTableNumbers);
  const productId = randomPick(restaurant.activeProductIds);
  const baseItem = {
    productId,
    quantity: (round % 3) + 1,
    notes: `load-${restaurant.slug}-${round}`,
  };

  const createPublicPromise = safeMeasured(
    metrics,
    'order.create.public',
    () =>
      api<{ commandNumber: number | null }>(`/public/restaurants/${restaurant.slug}/orders?lite=1`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'DINE_IN',
          tableNumber,
          source: 'CUSTOMER_QR',
          customerName: `Cliente ${round}`,
          items: [baseItem],
        }),
      }),
    errors,
  );

  const createAdminPromise = safeMeasured(
    metrics,
    'order.create.admin',
    () =>
      api<{ commandNumber: number | null }>(
          '/orders?lite=1',
        {
          method: 'POST',
          body: JSON.stringify({
            type: 'DINE_IN',
            tableNumber,
            source: 'ADMIN',
            items: [baseItem],
          }),
        },
        restaurant.adminToken,
      ),
    errors,
  );

  const createWaiterPromise = restaurant.waiterToken
    ? safeMeasured(
        metrics,
        'order.create.waiter',
        () =>
          api<{ commandNumber: number | null }>(
          '/orders?lite=1',
            {
              method: 'POST',
              body: JSON.stringify({
                type: 'DINE_IN',
                tableNumber,
                source: 'WAITER',
                waiterName: 'Garcom Load',
                items: [baseItem],
              }),
            },
            restaurant.waiterToken,
          ),
        errors,
      )
    : Promise.resolve(null);

  await Promise.all([
    createPublicPromise,
    createAdminPromise,
    createWaiterPromise,
    safeMeasured(metrics, 'commands.open.summary', () => api('/commands/open?summary=1', undefined, restaurant.adminToken), errors),
    safeMeasured(metrics, 'dashboard.summary', () => api('/dashboard/summary', undefined, restaurant.adminToken), errors),
    safeMeasured(
      metrics,
      'reports.overview',
      () => api(`/reports/overview?month=${month}&top=10`, undefined, restaurant.adminToken),
      errors,
    ),
    safeMeasured(metrics, 'printing.jobs', () => api('/printing/jobs?limit=20', undefined, restaurant.adminToken), errors),
  ]);

  if (round % 3 === 0) {
    await safeMeasured(
      metrics,
      'command.request-bill.public',
      () =>
        api(`/public/restaurants/${restaurant.slug}/commands/${tableNumber}/request-bill`, {
          method: 'POST',
          body: JSON.stringify({
            source: 'CUSTOMER_QR',
            customerName: `Cliente ${round}`,
            requesterName: `Cliente ${round}`,
          }),
        }),
      errors,
    );
  }
}

function summarizeMetrics(metrics: Map<string, Metric>) {
  const output: Record<string, any> = {};
  for (const [name, metric] of metrics.entries()) {
    const avgMs = metric.count ? metric.totalMs / metric.count : 0;
    output[name] = {
      requests: metric.count,
      errors: metric.errors,
      errorRate: metric.count ? round2((metric.errors / metric.count) * 100) : 0,
      avgMs: round2(avgMs),
      p50Ms: percentile(metric.samples, 50),
      p95Ms: percentile(metric.samples, 95),
      minMs: round2(metric.minMs === Number.POSITIVE_INFINITY ? 0 : metric.minMs),
      maxMs: round2(metric.maxMs),
    };
  }
  return output;
}

function detectBottlenecks(summary: Record<string, any>) {
  const bottlenecks: Array<{ endpoint: string; issue: string; value: number }> = [];

  for (const [endpoint, metric] of Object.entries(summary)) {
    if (metric.errorRate >= 1) {
      bottlenecks.push({ endpoint, issue: 'error-rate-high', value: metric.errorRate });
    }
    if (metric.p95Ms >= 900) {
      bottlenecks.push({ endpoint, issue: 'p95-latency-high', value: metric.p95Ms });
    } else if (metric.p95Ms >= 500) {
      bottlenecks.push({ endpoint, issue: 'p95-latency-warning', value: metric.p95Ms });
    }
  }

  return bottlenecks.sort((a, b) => b.value - a.value);
}

async function main() {
  const startedAt = new Date().toISOString();
  const month = new Date().toISOString().slice(0, 7);
  const metrics = new Map<string, Metric>();
  const errors: string[] = [];

  const seeds = await ensureRestaurants(metrics, TARGET_RESTAURANTS, errors);
  const runtimes = (
    await Promise.all(seeds.map((seed) => bootstrapRestaurant(metrics, seed, errors)))
  ).filter((item): item is RestaurantRuntime => Boolean(item));

  for (let round = 1; round <= ROUNDS; round += 1) {
    await Promise.all(runtimes.map((restaurant) => runRound(restaurant, metrics, month, errors, round)));
  }

  await Promise.all(
    runtimes.map((restaurant) =>
      safeMeasured(
        metrics,
        'reports.close-shift',
        () => api('/reports/close-shift', { method: 'POST', body: JSON.stringify({}) }, restaurant.adminToken),
        errors,
      ),
    ),
  );

  const summary = summarizeMetrics(metrics);
  const finishedAt = new Date().toISOString();
  const bottlenecks = detectBottlenecks(summary);
  const totalRequests = Object.values(summary).reduce((sum: number, metric: any) => sum + Number(metric.requests || 0), 0);
  const totalErrors = Object.values(summary).reduce((sum: number, metric: any) => sum + Number(metric.errors || 0), 0);

  const output = {
    status: errors.length ? 'completed-with-errors' : 'ok',
    startedAt,
    finishedAt,
    config: {
      apiBase: API_BASE,
      restaurantsTarget: TARGET_RESTAURANTS,
      restaurantsReady: runtimes.length,
      rounds: ROUNDS,
      month,
    },
    totals: {
      requests: totalRequests,
      errors: totalErrors,
      errorRate: totalRequests ? round2((totalErrors / totalRequests) * 100) : 0,
    },
    bottlenecks,
    metrics: summary,
    sampleErrors: errors.slice(0, 20),
  };

  console.log(JSON.stringify(output, null, 2));
}

main().catch((error: any) => {
  console.error(
    JSON.stringify(
      {
        status: 'failed',
        message: error?.message || 'Erro no teste multi-restaurante',
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
