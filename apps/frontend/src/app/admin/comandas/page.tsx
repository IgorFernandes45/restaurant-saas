'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import type { Order } from '@/types';

type TableItem = {
  id: string;
  number: number;
  label?: string | null;
  isActive: boolean;
};

type TableCommandRow = {
  table: TableItem;
  command: Order | null;
};

type DeliveryOrder = Order & {
  customerName?: string | null;
  customerPhone?: string | null;
  updatedAt?: string | null;
  address?: {
    street?: string | null;
    number?: string | null;
    complement?: string | null;
    district?: string | null;
    city?: string | null;
    reference?: string | null;
  } | null;
};

function toMoney(value: number | string | null | undefined) {
  return `R$ ${Number(value || 0).toFixed(2)}`;
}

function summarizeAddress(order: DeliveryOrder) {
  const address = order.address;
  if (!address) return 'Endereco nao informado.';
  const line1 = [address.street, address.number].filter(Boolean).join(', ');
  const line2 = [address.district, address.city].filter(Boolean).join(' - ');
  return [line1, line2, address.complement, address.reference ? `Ref: ${address.reference}` : '']
    .filter(Boolean)
    .join(' | ');
}

export default function AdminCommandsPage() {
  useAuthGuard();

  const [rows, setRows] = useState<TableCommandRow[]>([]);
  const [deliveryOrders, setDeliveryOrders] = useState<DeliveryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [restaurantSlug, setRestaurantSlug] = useState('');

  useEffect(() => {
    const restaurantRaw = localStorage.getItem('restaurant');
    if (!restaurantRaw) return;
    try {
      const restaurant = JSON.parse(restaurantRaw);
      if (restaurant?.slug) setRestaurantSlug(restaurant.slug);
    } catch {}
  }, []);

  async function load(showSuccessMessage = false) {
    setLoading(true);
    setError('');
    if (showSuccessMessage) setSuccess('');
    try {
      const [tablesRes, commandsRes, ordersRes] = await Promise.all([
        api.get('/tables'),
        api.get('/commands/open', { params: { summary: 1 } }),
        api.get('/orders'),
      ]);
      const tables: TableItem[] = Array.isArray(tablesRes.data)
        ? tablesRes.data.filter((table: TableItem) => table.isActive !== false)
        : [];
      const commands: Order[] = Array.isArray(commandsRes.data) ? commandsRes.data : [];
      const allOrders: DeliveryOrder[] = Array.isArray(ordersRes.data) ? ordersRes.data : [];

      const commandsByNumber = new Map<number, Order>();
      for (const command of commands) {
        const commandNumber = Number(command.commandNumber || 0);
        if (!commandNumber || commandsByNumber.has(commandNumber)) continue;
        commandsByNumber.set(commandNumber, command);
      }

      const nextRows = tables
        .sort((a, b) => a.number - b.number)
        .map((table) => ({
          table,
          command: commandsByNumber.get(table.number) || null,
        }));

      const nextDeliveryOrders = allOrders
        .filter(
          (order) => order.type === 'DELIVERY' && order.status !== 'DELIVERED' && order.status !== 'CANCELLED',
        )
        .sort((a, b) => {
          const aTime = new Date(a.updatedAt || 0).getTime();
          const bTime = new Date(b.updatedAt || 0).getTime();
          return bTime - aTime;
        });

      setRows(nextRows);
      setDeliveryOrders(nextDeliveryOrders);
      if (showSuccessMessage) {
        setSuccess('Comandas atualizadas com sucesso.');
      }
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao carregar comandas por mesa.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
      setRows([]);
      setDeliveryOrders([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) return rows;
    return rows.filter((row) => {
      const text = [
        String(row.table.number),
        String(row.table.label || ''),
        String(row.command?.status || ''),
        String(row.command?.createdByUserName || ''),
      ]
        .join(' ')
        .toLowerCase();
      return text.includes(normalized);
    });
  }, [rows, search]);

  const requestedRows = useMemo(() => {
    return rows
      .filter((row) => Boolean(row.command?.billRequestedAt))
      .sort((a, b) => {
        const aTime = a.command?.billRequestedAt ? new Date(a.command.billRequestedAt).getTime() : 0;
        const bTime = b.command?.billRequestedAt ? new Date(b.command.billRequestedAt).getTime() : 0;
        return bTime - aTime;
      });
  }, [rows]);

  const metrics = useMemo(() => {
    const withCommand = rows.filter((row) => !!row.command);
    const pendingDineIn = withCommand.reduce((sum, row) => sum + Number(row.command?.total || 0), 0);
    const pendingDelivery = deliveryOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
    return {
      totalTables: rows.length,
      openCommands: withCommand.length,
      openDelivery: deliveryOrders.length,
      billRequested: requestedRows.length,
      pending: pendingDineIn + pendingDelivery,
    };
  }, [rows, requestedRows.length, deliveryOrders]);

  return (
    <main className="min-h-screen bg-[#fff8f0] p-4 text-[#2f1f14]">
      <div className="mx-auto max-w-7xl">
        <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">comandas por mesa</p>
        <h1 className="text-3xl font-black md:text-4xl">Comandas do restaurante</h1>
        <p className="mt-2 max-w-3xl text-slate-400">
          Cada mesa representa uma comanda. Clique para ver, editar, lancar pedidos ou excluir itens.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/kitchen" className="btn-secondary">
            Abrir cozinha ao vivo
          </Link>
          <Link href="/bar" className="btn-secondary">
            Abrir bar ao vivo
          </Link>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-5">
          <div className="metric-tile"><p className="text-sm text-slate-400">Mesas</p><p className="mt-2 text-2xl font-black">{metrics.totalTables}</p></div>
          <div className="metric-tile"><p className="text-sm text-slate-400">Comandas abertas</p><p className="mt-2 text-2xl font-black">{metrics.openCommands}</p></div>
          <div className="metric-tile"><p className="text-sm text-slate-400">Delivery em aberto</p><p className="mt-2 text-2xl font-black">{metrics.openDelivery}</p></div>
          <div className="metric-tile"><p className="text-sm text-slate-400">Mesas pedindo conta</p><p className="mt-2 text-2xl font-black">{metrics.billRequested}</p></div>
          <div className="metric-tile"><p className="text-sm text-slate-400">Total em aberto</p><p className="mt-2 text-2xl font-black">{toMoney(metrics.pending)}</p></div>
        </div>

        <div className="mt-5 panel p-4">
          <div className="grid gap-3 md:grid-cols-[1fr_auto]">
            <label className="field block">
              <span className="field-title">Buscar comanda</span>
              <input
                className="input"
                placeholder="Buscar por mesa, apelido, status ou operador"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <button className="btn-secondary" onClick={() => void load(true)}>Atualizar</button>
          </div>
        </div>

        {success ? <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</p> : null}
        {error ? <p className="mt-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</p> : null}
        {loading ? <p className="mt-4 text-slate-300">Carregando comandas...</p> : null}

        <section className="mt-5">
          <div className="panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-[#d9480f]">prioridade</p>
                <h2 className="text-xl font-black">Mesas solicitando fechamento</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Acompanhe as solicitacoes de conta e abra o fechamento direto da comanda.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {requestedRows.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-[#f1d9c8] bg-[#fffaf5] px-4 py-3 text-sm text-[#8b6b56]">
                  Nenhuma mesa solicitando fechamento no momento.
                </p>
              ) : null}

              {requestedRows.map((row) => (
                <article key={`requested-${row.table.id}`} className="rounded-2xl border border-[#ffd7c2] bg-[#fff1e6] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-lg font-black text-[#2f1f14]">Mesa {row.table.number}</p>
                      <p className="mt-1 text-sm text-[#8a3b1a]">
                        Solicitada por {row.command?.billRequestedByName || row.command?.billRequestedBySource || 'cliente'} em{' '}
                        {row.command?.billRequestedAt
                          ? new Date(row.command.billRequestedAt).toLocaleString('pt-BR')
                          : '-'}
                      </p>
                      <p className="mt-1 text-sm text-[#7b5f4d]">
                        Total em aberto: {toMoney(row.command?.total || 0)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link href={`/admin/comandas/${row.command!.id}`} className="btn-primary">
                        Fechar comanda
                      </Link>
                      <Link
                        href={`/menu/${restaurantSlug || 'restaurante-demo'}/${row.table.number}?source=admin`}
                        className="btn-secondary"
                      >
                        Ver pedidos
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mt-5">
          <div className="panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-[#d9480f]">delivery</p>
                <h2 className="text-xl font-black">Pedidos delivery em aberto</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Pedidos feitos pelo link de delivery aparecem aqui para acompanhamento e fechamento.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {!deliveryOrders.length ? (
                <p className="rounded-2xl border border-dashed border-[#f1d9c8] bg-[#fffaf5] px-4 py-3 text-sm text-[#8b6b56]">
                  Nenhum pedido delivery em aberto no momento.
                </p>
              ) : null}

              {deliveryOrders.map((order) => (
                <article key={order.id} className="rounded-2xl border border-[#f1dfd2] bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-lg font-black text-[#2f1f14]">
                        Delivery #{order.code} | {order.customerName || 'Cliente sem nome'}
                      </p>
                      <p className="mt-1 text-sm text-[#7b5f4d]">
                        {order.customerPhone || '-'} | Origem {order.source || '-'} | Lancado por{' '}
                        {order.createdByUserName || 'Sistema'}
                      </p>
                      <p className="mt-1 text-sm text-[#7b5f4d]">{summarizeAddress(order)}</p>
                      <p className="mt-1 text-sm text-[#7b5f4d]">Total: {toMoney(order.total || 0)}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <span className="rounded-full bg-[#fff1e6] px-3 py-1 text-xs font-semibold text-[#a84a24]">
                        {order.status}
                      </span>
                      <Link href={`/admin/comandas/${order.id}`} className="btn-primary">
                        Ver e fechar
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <div className="mt-5 grid gap-3">
          {!loading && filtered.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-slate-300">
              Nenhuma mesa encontrada com os filtros atuais.
            </div>
          ) : null}

          {filtered.map((row) => (
            <article key={row.table.id} className="panel p-4">
              <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr_auto] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-2xl font-black">Mesa {row.table.number}</h2>
                    <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-slate-300">
                      {row.table.label || 'Sem apelido'}
                    </span>
                    <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">
                      {row.command ? row.command.status : 'SEM PEDIDOS'}
                    </span>
                    {row.command?.billRequestedAt ? (
                      <span className="rounded-full bg-[#fff1e6] px-3 py-1 text-xs text-[#b13f1f]">
                        Conta solicitada
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-2 text-sm text-slate-400">
                    {row.command
                      ? `Origem ${row.command.source ?? '-'} · Lancado por ${row.command.createdByUserName ?? 'Sistema'}`
                      : 'Comanda vazia. Use "Lancar pedido" para iniciar pedidos nessa mesa.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-2xl bg-white/5 p-3">
                    <p className="text-slate-400">Comanda</p>
                    <p className="mt-1 font-bold">{row.command?.commandNumber ?? row.table.number}</p>
                  </div>
                  <div className="rounded-2xl bg-white/5 p-3">
                    <p className="text-slate-400">Total</p>
                    <p className="mt-1 font-bold">{row.command ? toMoney(row.command.total) : 'R$ 0,00'}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Link
                    href={`/menu/${restaurantSlug || 'restaurante-demo'}/${row.table.number}?source=admin`}
                    className="btn-primary"
                  >
                    Lancar pedido
                  </Link>
                  {row.command ? (
                    <Link href={`/admin/comandas/${row.command.id}`} className="btn-secondary">
                      Ver comanda
                    </Link>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
