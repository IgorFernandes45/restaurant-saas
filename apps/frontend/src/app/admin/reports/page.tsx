'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuthGuard } from '@/hooks/use-auth-guard';

type WaiterOption = { id: string; name: string };
type Summary = {
  revenue: number;
  deliveredOrders: number;
  averageTicket: number;
  cancelledOrders: number;
};
type MonthlyRevenueItem = { month: string; label: string; orders: number; revenue: number };
type DateRevenueSummaryItem = {
  date: string;
  label: string;
  orders: number;
  revenue: number;
  averageTicket: number;
};
type WaiterRankingItem = {
  waiterId: string | null;
  waiterName: string;
  orders: number;
  revenue: number;
  averageTicket: number;
  lastOrderAt: string | null;
};
type ProductRankingItem = {
  productId: string;
  productName: string;
  sector: 'KITCHEN' | 'BAR';
  quantity: number;
  orders: number;
  revenue: number;
  averagePrice: number;
};

type ReportsResponse = {
  period: { month: string; from: string; to: string };
  filters: { source: string; sector: string; waiterId: string | null; top: number };
  summary: Summary;
  monthlyRevenue: MonthlyRevenueItem[];
  dateRevenueSummary: DateRevenueSummaryItem[];
  waiterRanking: WaiterRankingItem[];
  productRanking: ProductRankingItem[];
  filterOptions: { waiters: WaiterOption[]; sources: string[]; sectors: string[] };
  insights?: {
    bestDay?: DateRevenueSummaryItem | null;
    topWaiter?: WaiterRankingItem | null;
    topProduct?: {
      productId: string;
      productName: string;
      sector: 'KITCHEN' | 'BAR';
      quantity: number;
      revenue: number;
    } | null;
    averageDailyRevenue?: number;
  };
};

type CloseShiftResponse = {
  closedAt: string;
  closedCommands: number;
  revenue: number;
  message: string;
};

type AutoCloseConfig = {
  restaurantId: string;
  timezone: string;
  autoCloseEnabled: boolean;
  autoCloseTime: string;
  lastAutoCloseAt: string | null;
};

const initialData: ReportsResponse = {
  period: { month: '', from: '', to: '' },
  filters: { source: 'ALL', sector: 'ALL', waiterId: null, top: 10 },
  summary: { revenue: 0, deliveredOrders: 0, averageTicket: 0, cancelledOrders: 0 },
  monthlyRevenue: [],
  dateRevenueSummary: [],
  waiterRanking: [],
  productRanking: [],
  filterOptions: { waiters: [], sources: ['ALL', 'CUSTOMER_QR', 'WAITER', 'ADMIN'], sectors: ['ALL', 'KITCHEN', 'BAR'] },
};

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function toMoney(value: number) {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function sourceLabel(value: string) {
  switch (value) {
    case 'CUSTOMER_QR':
      return 'Cliente QR';
    case 'WAITER':
      return 'Garcom';
    case 'ADMIN':
      return 'Restaurante';
    default:
      return 'Todas';
  }
}

function sectorLabel(value: string) {
  switch (value) {
    case 'KITCHEN':
      return 'Cozinha';
    case 'BAR':
      return 'Bar';
    default:
      return 'Todos';
  }
}

export default function AdminReportsPage() {
  useAuthGuard();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<ReportsResponse>(initialData);
  const [month, setMonth] = useState(currentMonth());
  const [source, setSource] = useState('ALL');
  const [waiterId, setWaiterId] = useState('ALL');
  const [sector, setSector] = useState('ALL');
  const [top, setTop] = useState(10);
  const [closingShift, setClosingShift] = useState(false);
  const [closeResult, setCloseResult] = useState<CloseShiftResponse | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configSaving, setConfigSaving] = useState(false);
  const [autoCloseEnabled, setAutoCloseEnabled] = useState(false);
  const [autoCloseTime, setAutoCloseTime] = useState('23:59');
  const [autoCloseTimezone, setAutoCloseTimezone] = useState('America/Sao_Paulo');
  const [autoCloseLastRunAt, setAutoCloseLastRunAt] = useState<string | null>(null);
  const [configMessage, setConfigMessage] = useState('');

  async function load(nextFilters?: {
    month?: string;
    source?: string;
    waiterId?: string;
    sector?: string;
    top?: number;
  }) {
    setLoading(true);
    setError('');
    const nextMonth = nextFilters?.month ?? month;
    const nextSource = nextFilters?.source ?? source;
    const nextWaiterId = nextFilters?.waiterId ?? waiterId;
    const nextSector = nextFilters?.sector ?? sector;
    const nextTop = nextFilters?.top ?? top;
    try {
      const response = await api.get('/reports/overview', {
        params: {
          month: nextMonth,
          source: nextSource,
          waiterId: nextWaiterId === 'ALL' ? undefined : nextWaiterId,
          sector: nextSector,
          top: nextTop,
        },
      });
      setData(response.data as ReportsResponse);
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao carregar relatorios';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
      setData(initialData);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.all([load(), loadAutoCloseConfig()]);
  }, []);

  async function closeShift() {
    setClosingShift(true);
    setError('');
    try {
      const response = await api.post('/reports/close-shift');
      setCloseResult(response.data as CloseShiftResponse);
      await load();
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao fechar expediente';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setClosingShift(false);
    }
  }

  async function loadAutoCloseConfig() {
    setConfigLoading(true);
    try {
      const response = await api.get('/reports/auto-close-config');
      const config = response.data as AutoCloseConfig;
      setAutoCloseEnabled(Boolean(config.autoCloseEnabled));
      setAutoCloseTime(config.autoCloseTime || '23:59');
      setAutoCloseTimezone(config.timezone || 'America/Sao_Paulo');
      setAutoCloseLastRunAt(config.lastAutoCloseAt || null);
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao carregar config de fechamento automatico';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setConfigLoading(false);
    }
  }

  async function saveAutoCloseConfig() {
    setConfigSaving(true);
    setConfigMessage('');
    setError('');
    try {
      await api.patch('/reports/auto-close-config', {
        autoCloseEnabled,
        autoCloseTime,
      });
      setConfigMessage('Configuracao de fechamento automatico salva.');
      await loadAutoCloseConfig();
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao salvar config de fechamento automatico';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setConfigSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Admin · Relatorios</p>
          <h1 className="mt-2 text-4xl font-black">Faturamento, garcons e produtos</h1>
          <p className="mt-2 text-slate-400">Acompanhe desempenho mensal com filtros por origem, setor e garcom.</p>
        </div>
      </div>

      <section className="panel mt-6 p-6">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <label className="field">
            <span className="field-title">Mes</span>
            <input className="input" type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
          </label>

          <label className="field">
            <span className="field-title">Origem</span>
            <select className="input" value={source} onChange={(event) => setSource(event.target.value)}>
              {(data.filterOptions.sources ?? []).map((item) => (
                <option key={item} value={item}>
                  {sourceLabel(item)}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-title">Garcom</span>
            <select className="input" value={waiterId} onChange={(event) => setWaiterId(event.target.value)}>
              <option value="ALL">Todos</option>
              {(data.filterOptions.waiters ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-title">Setor</span>
            <select className="input" value={sector} onChange={(event) => setSector(event.target.value)}>
              {(data.filterOptions.sectors ?? []).map((item) => (
                <option key={item} value={item}>
                  {sectorLabel(item)}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-title">Top</span>
            <select className="input" value={top} onChange={(event) => setTop(Number(event.target.value))}>
              <option value={5}>Top 5</option>
              <option value={10}>Top 10</option>
              <option value={20}>Top 20</option>
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button className="btn-primary" onClick={() => void load()} disabled={loading}>
            {loading ? 'Atualizando...' : 'Aplicar filtros'}
          </button>
          <button className="rounded-2xl bg-[#1f8a4c] px-4 py-3 font-semibold text-white disabled:opacity-60" onClick={() => void closeShift()} disabled={closingShift}>
            {closingShift ? 'Fechando expediente...' : 'Fechar expediente de hoje'}
          </button>
          <button
            className="btn-secondary"
            onClick={() => {
              const defaultMonth = currentMonth();
              setMonth(defaultMonth);
              setSource('ALL');
              setWaiterId('ALL');
              setSector('ALL');
              setTop(10);
              void load({
                month: defaultMonth,
                source: 'ALL',
                waiterId: 'ALL',
                sector: 'ALL',
                top: 10,
              });
            }}
          >
            Limpar
          </button>
        </div>

        {error ? (
          <p className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
        ) : null}
        {closeResult ? (
          <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {closeResult.message} {closeResult.closedCommands} comandas fechadas · R$ {toMoney(closeResult.revenue)}
          </p>
        ) : null}
        {configMessage ? (
          <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{configMessage}</p>
        ) : null}
      </section>

      <section className="panel mt-6 p-6">
        <h2 className="text-xl font-black">Filtros aplicados</h2>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="rounded-full bg-[#fff2e8] px-3 py-1 text-[#8a3b1a]">Mes: {data.period.month || month}</span>
          <span className="rounded-full bg-[#fff2e8] px-3 py-1 text-[#8a3b1a]">Origem: {sourceLabel(data.filters.source || source)}</span>
          <span className="rounded-full bg-[#fff2e8] px-3 py-1 text-[#8a3b1a]">Setor: {sectorLabel(data.filters.sector || sector)}</span>
          <span className="rounded-full bg-[#fff2e8] px-3 py-1 text-[#8a3b1a]">Top: {data.filters.top || top}</span>
          <span className="rounded-full bg-[#fff2e8] px-3 py-1 text-[#8a3b1a]">
            Garcom:{' '}
            {data.filters.waiterId
              ? data.filterOptions.waiters.find((item) => item.id === data.filters.waiterId)?.name || 'Selecionado'
              : 'Todos'}
          </span>
        </div>
        <p className="mt-3 rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] px-4 py-3 text-sm text-[#7b5f4d]">
          Observacao: os totais por setor (cozinha/bar) podem nao bater exatamente com o total geral por incluir
          apenas itens, sem considerar frete, taxa de servico e couvert da comanda.
        </p>
      </section>

      <section className="panel mt-6 p-6">
        <h2 className="text-2xl font-black">Fechamento automatico diario</h2>
        <p className="mt-2 text-sm text-[#7b5f4d]">
          Defina um horario fixo para o sistema fechar automaticamente as comandas abertas do dia.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-[auto_180px_auto] md:items-end">
          <div className="field">
            <span className="field-title">Fechamento automatico</span>
            <label className="flex items-center gap-2 rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] px-4 py-3 text-sm text-[#6a4631]">
              <input
                type="checkbox"
                checked={autoCloseEnabled}
                onChange={(event) => setAutoCloseEnabled(event.target.checked)}
                disabled={configLoading || configSaving}
              />
              Ativar fechamento automatico
            </label>
          </div>
          <label className="field">
            <span className="field-title">Horario</span>
            <input
              className="input"
              type="time"
              step={60}
              value={autoCloseTime}
              onChange={(event) => setAutoCloseTime(event.target.value)}
              disabled={configLoading || configSaving}
            />
          </label>
          <button className="btn-primary" onClick={() => void saveAutoCloseConfig()} disabled={configLoading || configSaving}>
            {configSaving ? 'Salvando...' : 'Salvar horario'}
          </button>
        </div>
        <p className="mt-3 text-sm text-[#7b5f4d]">Fuso do restaurante: {autoCloseTimezone}</p>
        <p className="mt-1 text-sm text-[#7b5f4d]">
          Ultimo fechamento automatico:{' '}
          {autoCloseLastRunAt ? new Date(autoCloseLastRunAt).toLocaleString('pt-BR') : 'Ainda nao executado'}
        </p>
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <article className="metric-tile">
          <p className="text-sm text-[#7b5f4d]">Faturamento do mes</p>
          <p className="mt-2 text-2xl font-black">R$ {toMoney(data.summary.revenue)}</p>
        </article>
        <article className="metric-tile">
          <p className="text-sm text-[#7b5f4d]">Comandas entregues no filtro</p>
          <p className="mt-2 text-2xl font-black">{data.summary.deliveredOrders}</p>
        </article>
        <article className="metric-tile">
          <p className="text-sm text-[#7b5f4d]">Ticket medio</p>
          <p className="mt-2 text-2xl font-black">R$ {toMoney(data.summary.averageTicket)}</p>
        </article>
        <article className="metric-tile">
          <p className="text-sm text-[#7b5f4d]">Pedidos cancelados</p>
          <p className="mt-2 text-2xl font-black">{data.summary.cancelledOrders}</p>
        </article>
      </section>

      <section className="panel mt-6 p-6">
        <h2 className="text-2xl font-black">Insights principais</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <article className="panel-soft p-4">
            <p className="text-xs uppercase tracking-[0.15em] text-[#7b5f4d]">Melhor dia</p>
            <p className="mt-2 font-bold">{data.insights?.bestDay?.label || '-'}</p>
            <p className="text-sm text-[#7b5f4d]">R$ {toMoney(data.insights?.bestDay?.revenue || 0)}</p>
          </article>
          <article className="panel-soft p-4">
            <p className="text-xs uppercase tracking-[0.15em] text-[#7b5f4d]">Melhor garcom</p>
            <p className="mt-2 font-bold">{data.insights?.topWaiter?.waiterName || '-'}</p>
            <p className="text-sm text-[#7b5f4d]">R$ {toMoney(data.insights?.topWaiter?.revenue || 0)}</p>
          </article>
          <article className="panel-soft p-4">
            <p className="text-xs uppercase tracking-[0.15em] text-[#7b5f4d]">Produto lider</p>
            <p className="mt-2 font-bold">{data.insights?.topProduct?.productName || '-'}</p>
            <p className="text-sm text-[#7b5f4d]">
              {data.insights?.topProduct?.quantity ?? 0} un · R$ {toMoney(data.insights?.topProduct?.revenue || 0)}
            </p>
          </article>
          <article className="panel-soft p-4">
            <p className="text-xs uppercase tracking-[0.15em] text-[#7b5f4d]">Media diaria</p>
            <p className="mt-2 font-bold">R$ {toMoney(data.insights?.averageDailyRevenue || 0)}</p>
            <p className="text-sm text-[#7b5f4d]">Dias com faturamento: {data.dateRevenueSummary.length}</p>
          </article>
        </div>
      </section>

      <section className="panel mt-6 p-6">
        <h2 className="text-2xl font-black">Faturamento mensal (ultimos 6 meses)</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.monthlyRevenue.map((item) => (
            <article key={item.month} className="panel-soft p-4">
              <p className="text-sm uppercase tracking-[0.15em] text-[#7b5f4d]">{item.label}</p>
              <p className="mt-2 text-xl font-black">R$ {toMoney(item.revenue)}</p>
              <p className="mt-1 text-sm text-[#7b5f4d]">{item.orders} pedidos</p>
            </article>
          ))}
          {!data.monthlyRevenue.length && <p className="text-sm text-[#7b5f4d]">Sem dados para o periodo.</p>}
        </div>
      </section>

      <section className="mt-6 grid gap-6 xl:grid-cols-2">
        <article className="panel p-6">
          <h2 className="text-2xl font-black">Relatorio de garcons</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-[#f1dfd2] text-left text-[#7b5f4d]">
                  <th className="px-2 py-2 font-semibold">Garcom</th>
                  <th className="px-2 py-2 font-semibold">Pedidos</th>
                  <th className="px-2 py-2 font-semibold">Faturamento</th>
                  <th className="px-2 py-2 font-semibold">Ticket medio</th>
                </tr>
              </thead>
              <tbody>
                {data.waiterRanking.map((item) => (
                  <tr key={`${item.waiterId ?? 'none'}-${item.waiterName}`} className="border-b border-[#f6ede5]">
                    <td className="px-2 py-2 font-medium">{item.waiterName}</td>
                    <td className="px-2 py-2">{item.orders}</td>
                    <td className="px-2 py-2">R$ {toMoney(item.revenue)}</td>
                    <td className="px-2 py-2">R$ {toMoney(item.averageTicket)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.waiterRanking.length && <p className="pt-3 text-sm text-[#7b5f4d]">Nenhum lancamento encontrado.</p>}
          </div>
        </article>

        <article className="panel p-6">
          <h2 className="text-2xl font-black">Relatorio de produtos</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-[#f1dfd2] text-left text-[#7b5f4d]">
                  <th className="px-2 py-2 font-semibold">Produto</th>
                  <th className="px-2 py-2 font-semibold">Setor</th>
                  <th className="px-2 py-2 font-semibold">Qtd</th>
                  <th className="px-2 py-2 font-semibold">Faturamento</th>
                </tr>
              </thead>
              <tbody>
                {data.productRanking.map((item) => (
                  <tr key={`${item.productId}-${item.sector}`} className="border-b border-[#f6ede5]">
                    <td className="px-2 py-2 font-medium">{item.productName}</td>
                    <td className="px-2 py-2">{sectorLabel(item.sector)}</td>
                    <td className="px-2 py-2">{item.quantity}</td>
                    <td className="px-2 py-2">R$ {toMoney(item.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.productRanking.length && <p className="pt-3 text-sm text-[#7b5f4d]">Nenhum produto vendido no filtro.</p>}
          </div>
        </article>
      </section>

      <section className="panel mt-6 p-6">
        <h2 className="text-2xl font-black">Faturamento por data (resumido)</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-[#f1dfd2] text-left text-[#7b5f4d]">
                <th className="px-2 py-2 font-semibold">Dia</th>
                <th className="px-2 py-2 font-semibold">Comandas fechadas</th>
                <th className="px-2 py-2 font-semibold">Faturamento</th>
                <th className="px-2 py-2 font-semibold">Ticket medio</th>
              </tr>
            </thead>
            <tbody>
              {data.dateRevenueSummary.map((item) => (
                <tr key={item.date} className="border-b border-[#f6ede5]">
                  <td className="px-2 py-2 font-medium">{item.label}</td>
                  <td className="px-2 py-2">{item.orders}</td>
                  <td className="px-2 py-2">R$ {toMoney(item.revenue)}</td>
                  <td className="px-2 py-2">R$ {toMoney(item.averageTicket)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.dateRevenueSummary.length && <p className="pt-3 text-sm text-[#7b5f4d]">Sem fechamento de comandas para esse mes.</p>}
        </div>
      </section>
    </main>
  );
}
