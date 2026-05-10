'use client';

import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { usePlatformAuthGuard } from '@/hooks/use-platform-auth-guard';

export default function SaasRestaurantDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  usePlatformAuthGuard();

  const { id } = use(params);
  const { data } = useQuery({
    queryKey: ['saas-restaurant', id],
    queryFn: async () => {
      const [restaurant, qrcodes] = await Promise.all([
        api.get(`/saas/restaurants/${id}`),
        api.get(`/saas/restaurants/${id}/qrcodes`),
      ]);
      return { restaurant: restaurant.data, qrcodes: qrcodes.data };
    },
    initialData: { restaurant: null, qrcodes: [] },
  });

  const restaurant = data.restaurant;

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">tenant detalhado</p>
        <h1 className="mt-3 text-5xl font-black">{restaurant?.name ?? 'Restaurante'}</h1>
        <p className="mt-3 text-slate-400">
          {restaurant?.contactEmail} · {restaurant?.contactPhone}
        </p>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1fr]">
        <section className="panel p-6">
          <h2 className="text-2xl font-bold">Dados do restaurante</h2>
          <div className="mt-4 space-y-3 text-sm text-slate-300">
            <p>Slug: {restaurant?.slug ?? '-'}</p>
            <p>Subdominio: {restaurant?.subdomain ?? '-'}</p>
            <p>Criado em: {restaurant?.createdAt ? new Date(restaurant.createdAt).toLocaleDateString('pt-BR') : '-'}</p>
            <p>Mesas / Usuarios / Pedidos: {restaurant?._count?.tables ?? 0} / {restaurant?._count?.users ?? 0} / {restaurant?._count?.orders ?? 0}</p>
          </div>
        </section>

        <section className="panel p-6">
          <h2 className="text-2xl font-bold">Usuarios</h2>
          <div className="mt-4 space-y-3">
            {restaurant?.users?.map((user: any) => (
              <div key={user.id} className="panel-soft p-4">
                <p className="font-semibold">{user.name}</p>
                <p className="text-sm text-slate-400">{user.email} · {user.role}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="mt-8 panel p-6">
        <h2 className="text-2xl font-bold">QR Codes das mesas</h2>
        <p className="text-sm text-slate-400">Pronto para exportar, imprimir e colar nas mesas.</p>
        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {data.qrcodes.map((table: any) => (
            <div key={table.id} className="panel-soft p-4">
              <p className="font-semibold">Mesa {table.number}</p>
              <div className="mt-3 rounded-2xl bg-white p-3" dangerouslySetInnerHTML={{ __html: table.svg }} />
              <a href={table.url} className="mt-3 block text-xs text-emerald-300">
                {table.url}
              </a>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
