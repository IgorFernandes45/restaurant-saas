'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { useAuthGuard } from '@/hooks/use-auth-guard';

const commands = [
  { id: '1', mesa: 4, lancadoPor: 'Carlos Garcom', total: 48.9, status: 'RECEIVED', itens: 3, pendente: 48.9, tempo: '2 min' },
  { id: '2', mesa: 8, lancadoPor: 'Carlos Garcom', total: 92.5, status: 'PREPARING', itens: 5, pendente: 41.2, tempo: '8 min' },
  { id: '3', mesa: 11, lancadoPor: 'Ana Garconete', total: 144.2, status: 'READY', itens: 7, pendente: 0, tempo: '12 min' },
];

export default function WaiterPage() {
  useAuthGuard();

  const [restaurantSlug, setRestaurantSlug] = useState('restaurante-demo');
  const [waiterName, setWaiterName] = useState('');
  const [waiterId, setWaiterId] = useState('');
  const [tableNumber, setTableNumber] = useState(1);
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    const restaurantRaw = localStorage.getItem('restaurant');
    const userRaw = localStorage.getItem('user');

    if (restaurantRaw) {
      try {
        const restaurant = JSON.parse(restaurantRaw);
        if (restaurant?.slug) setRestaurantSlug(restaurant.slug);
      } catch {}
    }

    if (userRaw) {
      try {
        const user = JSON.parse(userRaw);
        if (user?.name) setWaiterName(user.name);
        if (user?.id || user?.sub) setWaiterId(String(user.id || user.sub));
      } catch {}
    }
  }, []);

  const waiterQrUrl = useMemo(() => {
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const name = encodeURIComponent(waiterName.trim() || 'Garcom');
    const id = encodeURIComponent(waiterId.trim());
    const waiterIdPart = waiterId ? `&waiterId=${id}` : '';
    return `${baseUrl}/menu/${restaurantSlug}/${tableNumber}?source=waiter&waiterName=${name}${waiterIdPart}`;
  }, [restaurantSlug, tableNumber, waiterName, waiterId]);

  useEffect(() => {
    QRCode.toDataURL(waiterQrUrl, { width: 280, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [waiterQrUrl]);

  return (
    <main className="min-h-screen bg-[#fff8f0] p-4 text-[#2f1f14]">
      <section className="mx-auto max-w-7xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">painel do garcom</p>
            <h1 className="text-3xl font-black md:text-4xl">Atendimento e QR do garcom</h1>
            <p className="mt-2 max-w-3xl text-slate-400">
              Gere QR personalizado com nome do garcom. Quando usado no pedido, a comanda registra origem e responsavel.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/waiter/scan" className="btn-primary">Ler QR da mesa</Link>
            <Link href="/admin/comandas" className="btn-secondary">Abrir comandas</Link>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <section className="panel p-5">
            <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">gerador QR garcom</p>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <label className="field">
                <span className="field-title">Slug do restaurante</span>
                <input
                  className="input"
                  placeholder="Slug restaurante"
                  value={restaurantSlug}
                  onChange={(event) => setRestaurantSlug(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-title">Nome do garcom</span>
                <input
                  className="input"
                  placeholder="Nome do garcom"
                  value={waiterName}
                  onChange={(event) => setWaiterName(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-title">Numero da mesa</span>
                <input
                  className="input"
                  type="number"
                  min={1}
                  placeholder="Mesa"
                  value={tableNumber}
                  onChange={(event) => setTableNumber(Number(event.target.value || 1))}
                />
              </label>
            </div>

            <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-400">link do QR</p>
              <p className="mt-2 break-all text-sm text-emerald-300">{waiterQrUrl}</p>
            </div>
          </section>

          <section className="panel p-5">
            <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">preview do QR</p>
            <div className="mt-4 flex justify-center rounded-3xl border border-white/10 bg-white p-4">
              {qrDataUrl ? <img src={qrDataUrl} alt="QR do garcom" className="h-64 w-64 object-contain" /> : <p className="text-slate-500">Gerando QR...</p>}
            </div>
          </section>
        </div>

        <section className="panel p-5">
          <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">comandas em andamento</p>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {commands.map((command) => (
              <article key={command.id} className="rounded-[24px] border border-white/10 bg-white/5 p-4">
                <h3 className="text-xl font-black">Mesa {command.mesa}</h3>
                <p className="mt-1 text-sm text-slate-400">{command.lancadoPor} • {command.itens} itens • {command.tempo}</p>
                <p className="mt-3 font-semibold">{command.status}</p>
                <p className="text-sm text-slate-400">Total R$ {command.total.toFixed(2)} • Pendente R$ {command.pendente.toFixed(2)}</p>
                <Link href={`/waiter/command/${command.id}`} className="btn-primary mt-4 inline-block">Abrir comanda</Link>
              </article>
            ))}
          </div>
        </section>
      </section>
    </main>
  );
}
