'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { StatCard } from '@/components/stat-card';
import { useAuthGuard } from '@/hooks/use-auth-guard';

export default function AdminDashboardPage() {
  useAuthGuard();

  const { data } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: async () => {
      const response = await api.get('/dashboard/summary');
      return response.data;
    },
    initialData: { ordersToday: 0, openOrders: 0, revenueToday: 0, topProducts: [] },
  });

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Admin</p>
          <h1 className="text-4xl font-black">Dashboard do restaurante</h1>
          <p className="mt-2 text-slate-400">Operacao do restaurante em um unico painel.</p>
        </div>
        <Link href="/admin/tables" className="btn-secondary">
          QR de mesas
        </Link>
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-3">
        <StatCard label="Pedidos do dia" value={data.ordersToday} />
        <StatCard label="Comandas em aberto" value={data.openOrders} />
        <StatCard label="Faturamento" value={`R$ ${Number(data.revenueToday).toFixed(2)}`} />
      </div>

      <div className="mt-8 panel p-6">
        <h2 className="text-2xl font-bold">Top produtos do dia</h2>
        <div className="mt-4 space-y-3">
          {(data.topProducts ?? []).map((item: any) => (
            <div key={item.name} className="panel-soft flex items-center justify-between p-4">
              <div>
                <p className="font-semibold">{item.name}</p>
                <p className="text-sm text-slate-400">{item.quantity} unidades</p>
              </div>
              <p className="font-bold">R$ {Number(item.revenue).toFixed(2)}</p>
            </div>
          ))}
          {!data.topProducts?.length && (
            <p className="text-sm text-slate-400">Os dados aparecem assim que o restaurante comeca a vender.</p>
          )}
        </div>
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {[
          ['Categorias', '/admin/categories'],
          ['Produtos', '/admin/products'],
          ['Garcons', '/admin/waiters'],
          ['QR por mesa', '/admin/tables'],
          ['Comandas', '/admin/comandas'],
          ['Delivery', '/admin/delivery'],
          ['Impressoras', '/admin/printing'],
          ['Cozinha ao vivo', '/kitchen'],
          ['Bar ao vivo', '/bar'],
          ['Relatorios', '/admin/reports'],
          ['Usuarios', '/admin/users'],
        ].map(([label, href]) => (
          <Link key={href} href={href} className="panel p-6 transition hover:-translate-y-1">
            <h2 className="text-xl font-bold">{label}</h2>
            <p className="mt-2 text-sm text-slate-400">Abrir modulo</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
