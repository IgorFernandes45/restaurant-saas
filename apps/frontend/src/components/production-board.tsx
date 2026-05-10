'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PrintButton } from '@/components/print-button';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { api } from '@/lib/api';
import { socket } from '@/lib/socket';

type Sector = 'KITCHEN' | 'BAR';

type TicketItem = {
  id: string;
  quantity: number;
  productName: string;
  notes?: string | null;
  sector: Sector;
  status: 'NEW' | 'PREPARING' | 'READY' | 'DELIVERED' | 'CANCELLED' | string;
};

type Ticket = {
  id: string;
  code: number;
  commandNumber: number | null;
  createdByUserName: string | null;
  createdAt: string;
  table?: { number: number } | null;
  items: TicketItem[];
};

type ProductionBoardProps = {
  sector: Sector;
  endpoint: '/production/kitchen' | '/production/bar';
  title: string;
  subtitle: string;
  accentClassName: string;
  readyButtonClassName: string;
  cardLabel: string;
};

const statusLabel: Record<string, string> = {
  NEW: 'Novo',
  PREPARING: 'Preparando',
  READY: 'Pronto',
  DELIVERED: 'Entregue',
  CANCELLED: 'Cancelado',
};

function statusPillClass(status: string) {
  if (status === 'READY' || status === 'DELIVERED') return 'bg-emerald-100 text-emerald-800';
  if (status === 'PREPARING') return 'bg-amber-100 text-amber-800';
  if (status === 'CANCELLED') return 'bg-rose-100 text-rose-800';
  return 'bg-orange-100 text-orange-800';
}

function toDateTime(value?: string) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ProductionBoard({
  sector,
  endpoint,
  title,
  subtitle,
  accentClassName,
  readyButtonClassName,
  cardLabel,
}: ProductionBoardProps) {
  useAuthGuard();

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string>('-');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  async function load(silent = false) {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const { data } = await api.get(endpoint);
      const normalized: Ticket[] = Array.isArray(data)
        ? data
            .map((ticket) => ({
              ...ticket,
              items: Array.isArray(ticket.items)
                ? ticket.items.filter((item: TicketItem) => item.sector === sector && item.status !== 'CANCELLED')
                : [],
            }))
            .filter((ticket) => ticket.items.length > 0)
        : [];
      setTickets(normalized);
      setLastSyncAt(
        new Date().toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
      setError('');
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao carregar fila de producao.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
      setTickets([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let intervalRef: ReturnType<typeof setInterval> | null = null;

    void load();

    let restaurantId = '';
    try {
      const userRaw = localStorage.getItem('user');
      const user = userRaw ? JSON.parse(userRaw) : null;
      restaurantId = user?.restaurantId ?? '';
    } catch {
      restaurantId = '';
    }

    const socketEvents = [
      'orders:new',
      'orders:updated',
      'orders:closed',
      'orders:cancelled',
      sector === 'KITCHEN' ? 'kitchen:new' : 'bar:new',
      sector === 'KITCHEN' ? 'kitchen:ticket' : 'bar:ticket',
    ];

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    const onRealtimeUpdate = () => {
      void load(true);
    };

    if (restaurantId) {
      if (!socket.connected) {
        socket.connect();
      }
      setConnected(socket.connected);
      socket.on('connect', onConnect);
      socket.on('disconnect', onDisconnect);

      socketEvents.forEach((event) => {
        socket.on(`restaurant:${restaurantId}:${event}`, onRealtimeUpdate);
      });
    } else {
      setConnected(false);
    }

    intervalRef = setInterval(() => {
      void load(true);
    }, 15000);

    return () => {
      if (intervalRef) clearInterval(intervalRef);
      if (restaurantId) {
        socketEvents.forEach((event) => {
          socket.off(`restaurant:${restaurantId}:${event}`, onRealtimeUpdate);
        });
      }
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.disconnect();
    };
  }, [endpoint, sector]);

  async function updateStatus(orderId: string, status: 'PREPARING' | 'READY') {
    try {
      setUpdatingOrderId(orderId);
      await api.patch(`/orders/${orderId}/sector-status`, { sector, status });
      await load(true);
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao atualizar status da fila.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setUpdatingOrderId(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#fff8f0] p-4 text-[#2f1f14] md:p-6">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className={`text-xs uppercase tracking-[0.3em] md:text-sm ${accentClassName}`}>fila em tempo real</p>
            <h1 className="text-3xl font-black md:text-4xl">{title}</h1>
            <p className="mt-2 max-w-3xl text-sm text-[#866650] md:text-base">{subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => void load(true)}>
              {refreshing ? 'Atualizando...' : 'Atualizar'}
            </button>
            <Link href="/admin/comandas" className="btn-secondary">
              Ver comandas
            </Link>
            <PrintButton />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span
            className={`rounded-full px-3 py-1 font-semibold ${
              connected ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
            }`}
          >
            {connected ? 'Ao vivo conectado' : 'Reconectando'}
          </span>
          <span className="rounded-full bg-white px-3 py-1 text-[#6a4631] shadow-sm">Ultima sync: {lastSyncAt}</span>
          <span className="rounded-full bg-white px-3 py-1 text-[#6a4631] shadow-sm">{tickets.length} comandas</span>
        </div>

        {error ? (
          <p className="mt-4 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
        ) : null}

        {loading ? <p className="mt-4 text-[#6a4631]">Carregando fila...</p> : null}

        <div className="mt-5 grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {!loading && tickets.length === 0 ? (
            <div className="panel p-5 text-[#6a4631]">Nenhum pedido aguardando neste setor.</div>
          ) : null}

          {tickets.map((ticket) => (
            <article key={ticket.id} className="panel p-5">
              <p className="text-xs font-bold uppercase tracking-[0.28em] text-[#8b644b]">{cardLabel}</p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <h2 className="text-2xl font-black">Comanda {ticket.commandNumber ?? '-'}</h2>
                <span className="rounded-full bg-[#fff2e8] px-3 py-1 text-xs font-semibold text-[#8b644b]">
                  Pedido #{ticket.code}
                </span>
              </div>

              <p className="mt-2 text-sm text-[#7a5945]">
                Mesa {ticket.table?.number ?? '-'} | Origem: {ticket.createdByUserName ?? 'Sistema'}
              </p>
              <p className="text-xs text-[#9b7863]">Lancado em {toDateTime(ticket.createdAt)}</p>

              <div className="my-4 border-t border-dashed border-[#efc7b1]" />

              <div className="space-y-3">
                {ticket.items.map((item) => (
                  <div key={item.id} className="ticket-card">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-base font-bold">
                        {item.quantity}x {item.productName}
                      </p>
                      <span className={`rounded-full px-2 py-1 text-xs font-semibold ${statusPillClass(item.status)}`}>
                        {statusLabel[item.status] ?? item.status}
                      </span>
                    </div>
                    {item.notes ? <p className="mt-2 text-sm text-[#7a5945]">Obs: {item.notes}</p> : null}
                  </div>
                ))}
              </div>

              <div className="my-4 border-t border-dashed border-[#efc7b1]" />

              <div className="grid grid-cols-2 gap-2">
                <button
                  className="rounded-2xl border border-[#efc7b1] bg-white px-3 py-2 font-semibold text-[#6a4631] transition hover:bg-[#fff4ec]"
                  onClick={() => void updateStatus(ticket.id, 'PREPARING')}
                  disabled={updatingOrderId === ticket.id}
                >
                  Preparando
                </button>
                <button
                  className={`rounded-2xl px-3 py-2 font-semibold text-white transition hover:brightness-95 ${readyButtonClassName}`}
                  onClick={() => void updateStatus(ticket.id, 'READY')}
                  disabled={updatingOrderId === ticket.id}
                >
                  Pronto
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
