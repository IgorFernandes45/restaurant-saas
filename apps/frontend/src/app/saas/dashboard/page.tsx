'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { MetricCard } from '@/components/metric-card';
import { usePlatformAuthGuard } from '@/hooks/use-platform-auth-guard';

export default function SaasDashboardPage() {
  usePlatformAuthGuard();

  const { data } = useQuery({
    queryKey: ['saas-dashboard-restaurants'],
    queryFn: async () => (await api.get('/saas/restaurants')).data,
    initialData: [],
  });

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Master SaaS</p>
        <h1 className="mt-3 text-5xl font-black">Painel administrativo</h1>
        <p className="mt-3 max-w-2xl text-slate-400">
          Este painel controla apenas o cadastro e a visualizacao dos restaurantes.
        </p>
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-3">
        <MetricCard label="Restaurantes cadastrados" value={data.length} />
        <MetricCard
          label="Restaurantes ativos"
          value={data.filter((restaurant: any) => restaurant.isActive).length}
        />
        <MetricCard
          label="Criados hoje"
          value={
            data.filter((restaurant: any) => {
              const createdAt = new Date(restaurant.createdAt);
              const now = new Date();
              return createdAt.toDateString() === now.toDateString();
            }).length
          }
        />
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <Link href="/saas/restaurants" className="panel p-6 transition hover:-translate-y-1">
          <h2 className="text-xl font-bold">Ver restaurantes</h2>
          <p className="mt-2 text-sm text-slate-400">Lista completa dos restaurantes cadastrados.</p>
        </Link>
        <Link href="/get-started" className="panel p-6 transition hover:-translate-y-1">
          <h2 className="text-xl font-bold">Cadastrar restaurante</h2>
          <p className="mt-2 text-sm text-slate-400">Fluxo de onboarding para criar um novo restaurante.</p>
        </Link>
      </div>
    </main>
  );
}
