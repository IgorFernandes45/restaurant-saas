/* eslint-disable no-console */

type LoginResponse = {
  accessToken: string;
  user: { sub: string; role: string; name: string };
};

type TableRow = { number: number; isActive: boolean };
type ProductRow = { id: string; sector: 'KITCHEN' | 'BAR'; isActive: boolean };
type CreatedOrder = { id: string; commandNumber: number | null };

type ReportsSummary = {
  revenue: number;
  deliveredOrders: number;
  averageTicket: number;
  cancelledOrders: number;
};

const API_BASE = process.env.API_BASE || 'http://localhost:4000/api';
const RESTAURANT_SLUG = process.env.RESTAURANT_SLUG || 'restaurante-demo';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@demo.com';
const WAITER_EMAIL = process.env.WAITER_EMAIL || 'garcom@demo.com';
const DEFAULT_PASSWORD = process.env.DEFAULT_PASSWORD || '123456';
const LAUNCHES = Math.max(Number(process.env.LAUNCHES || 24), 6);

function round2(value: number) {
  return Number(value.toFixed(2));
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
    throw new Error(`HTTP ${response.status} on ${path}: ${raw}`);
  }

  return (await response.json()) as T;
}

function pick<T>(list: T[], index: number) {
  return list[index % list.length];
}

async function login(email: string) {
  return api<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      restaurantSlug: RESTAURANT_SLUG,
      email,
      password: DEFAULT_PASSWORD,
    }),
  });
}

function assertTrue(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

async function main() {
  const startedAt = new Date().toISOString();
  const month = new Date().toISOString().slice(0, 7);

  const admin = await login(ADMIN_EMAIL);
  const waiter = await login(WAITER_EMAIL);

  const tablesRaw = await api<TableRow[]>('/tables', undefined, admin.accessToken);
  const productsRaw = await api<ProductRow[]>('/products', undefined, admin.accessToken);

  const tables = tablesRaw.filter((table) => table.isActive !== false);
  const products = productsRaw.filter((product) => product.isActive !== false);
  const kitchenProducts = products.filter((product) => product.sector === 'KITCHEN');
  const barProducts = products.filter((product) => product.sector === 'BAR');

  assertTrue(tables.length > 0, 'Sem mesas ativas para simular fluxo.');
  assertTrue(products.length > 0, 'Sem produtos ativos para simular fluxo.');

  const created: CreatedOrder[] = [];
  let customerLaunches = 0;
  let waiterLaunches = 0;
  let adminLaunches = 0;
  let billRequests = 0;

  for (let i = 0; i < LAUNCHES; i += 1) {
    const sourceMode = i % 3;
    const table = pick(tables, i);
    const productPool =
      i % 2 === 0
        ? kitchenProducts.length
          ? kitchenProducts
          : products
        : barProducts.length
        ? barProducts
        : products;
    const product = pick(productPool, i);
    const item = {
      productId: product.id,
      quantity: i % 2 === 0 ? 1 : 2,
      notes: `sim-day-${i + 1}`,
      extras: i % 5 === 0 ? [{ name: 'Sabor: Especial', price: 1.5 }] : [],
    };

    let order: CreatedOrder;
    if (sourceMode === 0) {
      order = await api<CreatedOrder>(`/public/restaurants/${RESTAURANT_SLUG}/orders`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'DINE_IN',
          tableNumber: table.number,
          source: 'CUSTOMER_QR',
          customerName: `Cliente ${i + 1}`,
          items: [item],
        }),
      });
      customerLaunches += 1;
    } else if (sourceMode === 1) {
      order = await api<CreatedOrder>(
        '/orders',
        {
          method: 'POST',
          body: JSON.stringify({
            type: 'DINE_IN',
            tableNumber: table.number,
            source: 'WAITER',
            waiterName: 'Carlos Garcom',
            items: [item],
          }),
        },
        waiter.accessToken,
      );
      waiterLaunches += 1;
    } else {
      order = await api<CreatedOrder>(
        '/orders',
        {
          method: 'POST',
          body: JSON.stringify({
            type: 'DINE_IN',
            tableNumber: table.number,
            source: 'ADMIN',
            items: [item],
          }),
        },
        admin.accessToken,
      );
      adminLaunches += 1;
    }

    created.push(order);

    if ((i + 1) % 4 === 0) {
      if (sourceMode === 0) {
        await api(`/public/restaurants/${RESTAURANT_SLUG}/commands/${table.number}/request-bill`, {
          method: 'POST',
          body: JSON.stringify({
            source: 'CUSTOMER_QR',
            customerName: `Cliente ${i + 1}`,
            requesterName: `Cliente ${i + 1}`,
          }),
        });
      } else if (sourceMode === 1) {
        await api(
          `/orders/${order.id}/request-bill`,
          {
            method: 'PATCH',
            body: JSON.stringify({ requesterName: 'Carlos Garcom' }),
          },
          waiter.accessToken,
        );
      } else {
        await api(
          `/orders/${order.id}/request-bill`,
          {
            method: 'PATCH',
            body: JSON.stringify({ requesterName: 'Restaurante' }),
          },
          admin.accessToken,
        );
      }
      billRequests += 1;
    }
  }

  const closeShift = await api<{
    closedCommands: number;
    revenue: number;
    message: string;
  }>(
    '/reports/close-shift',
    {
      method: 'POST',
      body: JSON.stringify({}),
    },
    admin.accessToken,
  );

  const openAfter = await api<any[]>('/commands/open', undefined, admin.accessToken);
  assertTrue(openAfter.length === 0, 'Ainda existem comandas abertas depois do fechamento.');

  const reportsAll = await api<{ summary: ReportsSummary }>(
    `/reports/overview?month=${month}`,
    undefined,
    admin.accessToken,
  );
  const reportsWaiter = await api<{ summary: ReportsSummary }>(
    `/reports/overview?month=${month}&source=WAITER`,
    undefined,
    admin.accessToken,
  );
  const reportsCustomer = await api<{ summary: ReportsSummary }>(
    `/reports/overview?month=${month}&source=CUSTOMER_QR`,
    undefined,
    admin.accessToken,
  );
  const reportsAdmin = await api<{ summary: ReportsSummary }>(
    `/reports/overview?month=${month}&source=ADMIN`,
    undefined,
    admin.accessToken,
  );

  const sumSourcesRevenue = round2(
    Number(reportsWaiter.summary.revenue) +
      Number(reportsCustomer.summary.revenue) +
      Number(reportsAdmin.summary.revenue),
  );
  const allRevenue = round2(Number(reportsAll.summary.revenue));
  assertTrue(sumSourcesRevenue === allRevenue, 'Relatorio por origem nao fecha com o total geral.');

  const printJobs = await api<{
    summary?: Record<string, number>;
    health?: { level: string; pendingTotal: number; staleProcessingCount: number };
  }>('/printing/jobs?limit=20', undefined, admin.accessToken);

  const finishedAt = new Date().toISOString();
  const output = {
    startedAt,
    finishedAt,
    config: {
      apiBase: API_BASE,
      restaurantSlug: RESTAURANT_SLUG,
      launches: LAUNCHES,
      month,
    },
    flow: {
      customerLaunches,
      waiterLaunches,
      adminLaunches,
      billRequests,
      createdOrders: created.length,
    },
    closeShift,
    reports: {
      all: reportsAll.summary,
      waiter: reportsWaiter.summary,
      customer: reportsCustomer.summary,
      admin: reportsAdmin.summary,
      sumSourcesRevenue,
      allRevenue,
    },
    printing: {
      summary: printJobs.summary || {},
      health: printJobs.health || null,
    },
    status: 'ok',
  };

  console.log(JSON.stringify(output, null, 2));
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        status: 'failed',
        message: error?.message || 'Erro na simulacao',
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
