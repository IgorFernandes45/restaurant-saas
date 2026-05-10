'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { api } from '@/lib/api';

type TableItem = {
  id: string;
  number: number;
  qrcodeToken?: string;
  label?: string | null;
  isActive: boolean;
};

function WaiterCommandsPageContent() {
  useAuthGuard();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [waiterName, setWaiterName] = useState('');
  const [waiterId, setWaiterId] = useState('');
  const [restaurantSlug, setRestaurantSlug] = useState('');
  const [tables, setTables] = useState<TableItem[]>([]);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [tablesError, setTablesError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const queryWaiterName = searchParams.get('waiterName')?.trim() || '';
    const queryWaiterId = searchParams.get('waiterId')?.trim() || '';
    const queryRestaurantSlug = searchParams.get('restaurantSlug')?.trim() || '';

    if (queryWaiterName) setWaiterName(queryWaiterName);
    if (queryWaiterId) setWaiterId(queryWaiterId);
    if (queryRestaurantSlug) setRestaurantSlug(queryRestaurantSlug);

    const userRaw = localStorage.getItem('user');
    if (userRaw) {
      try {
        const user = JSON.parse(userRaw);
        const userId = user?.id || user?.sub || '';
        if (!queryWaiterName && user?.name) setWaiterName(String(user.name));
        if (!queryWaiterId && userId) setWaiterId(String(userId));
      } catch {}
    }

    const restaurantRaw = localStorage.getItem('restaurant');
    if (!queryRestaurantSlug && restaurantRaw) {
      try {
        const restaurant = JSON.parse(restaurantRaw);
        if (restaurant?.slug) setRestaurantSlug(restaurant.slug);
      } catch {}
    }
  }, [searchParams]);

  useEffect(() => {
    async function loadTables() {
      setTablesLoading(true);
      setTablesError('');
      try {
        const { data } = await api.get('/tables');
        const tableList = Array.isArray(data) ? data : [];
        const activeTables = tableList
          .filter((table: TableItem) => table.isActive !== false)
          .sort((a: TableItem, b: TableItem) => a.number - b.number);
        setTables(activeTables);
      } catch (err: any) {
        const message = err?.response?.data?.message || err?.message || 'Erro ao carregar mesas.';
        setTablesError(Array.isArray(message) ? message.join(', ') : String(message));
        setTables([]);
      } finally {
        setTablesLoading(false);
      }
    }

    void loadTables();
  }, []);

  const filteredTables = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) return tables;
    return tables.filter((table) => {
      return `${table.number} ${table.label || ''}`.toLowerCase().includes(normalized);
    });
  }, [tables, search]);

  function openTable(tableNumber: number, tableToken?: string) {
    if (!restaurantSlug) return;

    const params = new URLSearchParams();
    params.set('source', 'waiter');
    if (waiterName) params.set('waiterName', waiterName);
    if (waiterId) params.set('waiterId', waiterId);
    if (tableToken) params.set('tableToken', tableToken);

    router.push(`/menu/${restaurantSlug}/${tableNumber}?${params.toString()}`);
  }

  return (
    <main className="min-h-screen bg-[#fff8f0] px-3 py-4 text-[#2f1f14] sm:px-4">
      <div className="mx-auto max-w-6xl">
        <div className="rounded-[24px] border border-[#f1dfd2] bg-white p-4 shadow-[0_10px_28px_rgba(85,52,32,0.07)] backdrop-blur sm:p-6">
          <p className="text-xs uppercase tracking-[0.25em] text-emerald-400">area do garcom</p>
          <h1 className="mt-2 text-2xl font-black leading-tight sm:text-3xl">Comandas por mesa</h1>
          <p className="mt-2 text-sm text-slate-400">
            Fluxo mobile direto: toque na mesa para abrir comanda, ver itens e lancar pedidos.
          </p>

          <div className="mt-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-200">
            <p>Garcom: {waiterName || 'Nao identificado'}</p>
            <p className="mt-1">Restaurante: {restaurantSlug || 'Nao informado'}</p>
          </div>

          {!restaurantSlug ? (
            <p className="mt-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
              Restaurante nao identificado. Refaca o login do garcom para abrir as comandas.
            </p>
          ) : null}

          <section className="mt-5 rounded-3xl border border-white/10 bg-white/5 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-semibold">Mesas cadastradas</p>
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-slate-300">
                {filteredTables.length} mesas
              </span>
            </div>

            <label className="field mt-3 block">
              <span className="field-title">Buscar mesa</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                autoFocus
                placeholder="Buscar mesa ou apelido"
                className="input"
              />
            </label>

            {tablesError ? <p className="mt-3 text-sm text-rose-300">{tablesError}</p> : null}
            {tablesLoading ? <p className="mt-3 text-sm text-slate-300">Carregando mesas...</p> : null}

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {filteredTables.map((table) => (
                <button
                  key={table.id}
                  onClick={() => openTable(table.number, table.qrcodeToken)}
                  className="min-h-[118px] rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] p-4 text-left transition hover:border-[#e4572e]/50 disabled:opacity-50"
                  disabled={!restaurantSlug}
                >
                  <p className="text-[10px] uppercase tracking-[0.15em] text-emerald-300">Comanda</p>
                  <p className="mt-2 text-3xl font-black leading-none">{table.number}</p>
                  <p className="mt-2 line-clamp-1 text-xs text-slate-400">{table.label || 'Sem apelido'}</p>
                  <p className="mt-2 text-xs font-semibold text-emerald-300">Abrir</p>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

export default function WaiterScanPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#fff8f0] p-6 text-[#2f1f14]">Carregando...</main>}>
      <WaiterCommandsPageContent />
    </Suspense>
  );
}
