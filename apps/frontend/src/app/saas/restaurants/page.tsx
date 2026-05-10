'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { usePlatformAuthGuard } from '@/hooks/use-platform-auth-guard';

export default function SaasRestaurantsPage() {
  usePlatformAuthGuard();

  const { data } = useQuery({
    queryKey: ['saas-restaurants'],
    queryFn: async () => (await api.get('/saas/restaurants')).data,
    initialData: [],
  });

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Tenants</p>
          <h1 className="mt-3 text-5xl font-black">Restaurantes cadastrados</h1>
        </div>
        <Link href="/get-started" className="btn-primary">
          Novo restaurante
        </Link>
      </div>

      <div className="mt-8 grid gap-5">
        {data.map((restaurant: any) => (
          <Link
            key={restaurant.id}
            href={`/saas/restaurants/${restaurant.id}`}
            className="panel p-6 transition hover:-translate-y-1"
          >
            <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr_1fr_1fr] lg:items-center">
              <div>
                <p className="text-2xl font-black">{restaurant.name}</p>
                <p className="mt-2 text-sm text-slate-400">
                  {restaurant.slug} · {restaurant.contactEmail}
                </p>
              </div>
              <div>
                <p className="text-sm text-slate-400">Contato</p>
                <p className="mt-1 font-semibold">{restaurant.contactPhone ?? '-'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-400">Criado em</p>
                <p className="mt-1 font-semibold">
                  {new Date(restaurant.createdAt).toLocaleDateString('pt-BR')}
                </p>
              </div>
              <div>
                <p className="text-sm text-slate-400">Mesas / Usuarios / Pedidos</p>
                <p className="mt-1 font-semibold">
                  {restaurant._count.tables} / {restaurant._count.users} / {restaurant._count.orders}
                </p>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}
