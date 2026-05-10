'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuthGuard } from '@/hooks/use-auth-guard';

type BillingSettings = {
  serviceFeePercent: number;
  serviceFeeDefaultEnabled: boolean;
  couvertEnabled: boolean;
  couvertValue: number;
  couvertLabel: string;
  customerQrSessionTimeoutMinutes: number;
};

const defaultBilling: BillingSettings = {
  serviceFeePercent: 10,
  serviceFeeDefaultEnabled: true,
  couvertEnabled: false,
  couvertValue: 0,
  couvertLabel: 'Couvert artistico',
  customerQrSessionTimeoutMinutes: 30,
};

export default function AdminSettingsPage() {
  useAuthGuard();

  const [billing, setBilling] = useState<BillingSettings>(defaultBilling);
  const [loadingBilling, setLoadingBilling] = useState(true);
  const [savingBilling, setSavingBilling] = useState(false);
  const [billingMessage, setBillingMessage] = useState('');
  const [billingError, setBillingError] = useState('');
  const [restaurantSlug, setRestaurantSlug] = useState('restaurante-demo');

  const { data: tables } = useQuery({
    queryKey: ['tables'],
    queryFn: async () => (await api.get('/tables')).data,
    initialData: [],
  });

  useEffect(() => {
    const restaurantRaw = localStorage.getItem('restaurant');
    if (!restaurantRaw) return;
    try {
      const restaurant = JSON.parse(restaurantRaw);
      if (restaurant?.slug) setRestaurantSlug(restaurant.slug);
    } catch {}
  }, []);

  useEffect(() => {
    async function loadBilling() {
      setLoadingBilling(true);
      setBillingError('');
      try {
        const { data } = await api.get('/settings/billing');
        setBilling({
          serviceFeePercent: Number(data?.serviceFeePercent ?? 10),
          serviceFeeDefaultEnabled: Boolean(data?.serviceFeeDefaultEnabled ?? true),
          couvertEnabled: Boolean(data?.couvertEnabled ?? false),
          couvertValue: Number(data?.couvertValue ?? 0),
          couvertLabel: String(data?.couvertLabel ?? 'Couvert artistico'),
          customerQrSessionTimeoutMinutes: Number(data?.customerQrSessionTimeoutMinutes ?? 30),
        });
      } catch (err: any) {
        const message = err?.response?.data?.message || err?.message || 'Erro ao carregar configuracoes de cobranca.';
        setBillingError(Array.isArray(message) ? message.join(', ') : String(message));
      } finally {
        setLoadingBilling(false);
      }
    }

    void loadBilling();
  }, []);

  async function saveBilling() {
    setSavingBilling(true);
    setBillingMessage('');
    setBillingError('');
    try {
      await api.patch('/settings/billing', {
        serviceFeePercent: Number(billing.serviceFeePercent || 0),
        serviceFeeDefaultEnabled: billing.serviceFeeDefaultEnabled,
        couvertEnabled: billing.couvertEnabled,
        couvertValue: Number(billing.couvertValue || 0),
        couvertLabel: billing.couvertLabel,
        customerQrSessionTimeoutMinutes: Number(billing.customerQrSessionTimeoutMinutes || 30),
      });
      setBillingMessage('Configuracoes salvas com sucesso.');
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao salvar configuracoes.';
      setBillingError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setSavingBilling(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Admin</p>
        <h1 className="mt-3 text-5xl font-black">Configuracoes e QR Codes</h1>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <section className="panel p-6">
          <h2 className="text-2xl font-bold">Cobranca da comanda</h2>
          <p className="mt-2 text-sm text-slate-400">
              Configure taxa de servico e couvert artistico para uso no fechamento da comanda pelo restaurante.
          </p>

          <div className="mt-4 space-y-3">
            <label className="field">
                <span className="field-title">Taxa de servico (%)</span>
              <input
                className="input"
                type="number"
                step="0.01"
                min={0}
                max={30}
                value={billing.serviceFeePercent}
                onChange={(event) =>
                  setBilling((prev) => ({ ...prev, serviceFeePercent: Number(event.target.value || 0) }))
                }
                disabled={loadingBilling || savingBilling}
              />
            </label>

            <div className="field">
              <span className="field-title">Aplicar taxa por padrao</span>
              <label className="flex items-center gap-2 rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] px-4 py-3 text-sm text-[#6a4631]">
                <input
                  type="checkbox"
                  checked={billing.serviceFeeDefaultEnabled}
                  onChange={(event) =>
                    setBilling((prev) => ({ ...prev, serviceFeeDefaultEnabled: event.target.checked }))
                  }
                  disabled={loadingBilling || savingBilling}
                />
                Aplicar taxa em novas comandas
              </label>
            </div>

            <div className="field">
              <span className="field-title">Ativar couvert artistico</span>
              <label className="flex items-center gap-2 rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] px-4 py-3 text-sm text-[#6a4631]">
                <input
                  type="checkbox"
                  checked={billing.couvertEnabled}
                  onChange={(event) =>
                    setBilling((prev) => ({ ...prev, couvertEnabled: event.target.checked }))
                  }
                  disabled={loadingBilling || savingBilling}
                />
                Couvert habilitado
              </label>
            </div>

            <label className="field">
              <span className="field-title">Nome do couvert</span>
              <input
                className="input"
                value={billing.couvertLabel}
                onChange={(event) => setBilling((prev) => ({ ...prev, couvertLabel: event.target.value }))}
                disabled={loadingBilling || savingBilling}
              />
            </label>

            <label className="field">
              <span className="field-title">Valor do couvert (R$)</span>
              <input
                className="input"
                type="number"
                step="0.01"
                min={0}
                value={billing.couvertValue}
                onChange={(event) =>
                  setBilling((prev) => ({ ...prev, couvertValue: Number(event.target.value || 0) }))
                }
                disabled={loadingBilling || savingBilling}
              />
            </label>

            <label className="field">
              <span className="field-title">Sessao cliente QR (minutos)</span>
              <input
                className="input"
                type="number"
                step="1"
                min={1}
                max={240}
                value={billing.customerQrSessionTimeoutMinutes}
                onChange={(event) =>
                  setBilling((prev) => ({
                    ...prev,
                    customerQrSessionTimeoutMinutes: Number(event.target.value || 30),
                  }))
                }
                disabled={loadingBilling || savingBilling}
              />
              <p className="text-xs text-[#8b6b56]">
                Depois desse tempo, o cliente no QR precisa acessar o cardapio novamente para pedir.
              </p>
            </label>
          </div>

          <div className="mt-4">
            <button className="btn-primary" onClick={() => void saveBilling()} disabled={loadingBilling || savingBilling}>
              {savingBilling ? 'Salvando...' : 'Salvar cobranca'}
            </button>
          </div>
          {billingMessage ? <p className="mt-3 text-sm text-emerald-600">{billingMessage}</p> : null}
          {billingError ? <p className="mt-3 text-sm text-rose-600">{billingError}</p> : null}
        </section>

        <section className="panel p-6">
          <h2 className="text-2xl font-bold">Modulos principais</h2>
          <div className="mt-4 grid gap-3">
            {[
              ['Categorias', '/admin/categories'],
              ['Produtos', '/admin/products'],
              ['Garcons', '/admin/waiters'],
              ['Comandas', '/admin/comandas'],
              ['Delivery', '/admin/delivery'],
              ['Impressoras', '/admin/printing'],
              ['Cozinha ao vivo', '/kitchen'],
              ['Bar ao vivo', '/bar'],
              ['Relatorios', '/admin/reports'],
              ['Usuarios', '/admin/users'],
              ['QR por mesa', '/admin/tables'],
            ].map(([label, href]) => (
              <Link key={href} href={href} className="panel-soft p-4">
                <p className="font-semibold">{label}</p>
                <p className="text-sm text-slate-400">Abrir modulo</p>
              </Link>
            ))}
          </div>
        </section>
      </div>

      <section className="panel mt-6 p-6">
        <h2 className="text-2xl font-bold">Links das mesas</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {tables.map((table: any) => (
            <div key={table.id} className="panel-soft p-4">
              <p className="font-semibold">Mesa {table.number}</p>
              <a href={`/menu/${restaurantSlug}/${table.number}`} className="mt-2 block text-sm text-emerald-600">
                /menu/{restaurantSlug}/{table.number}
              </a>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] p-4">
          <p className="text-sm font-semibold text-[#5f3f2f]">Link publico de delivery</p>
          <a href={`/delivery/${restaurantSlug}`} className="mt-1 block text-sm text-emerald-600">
            /delivery/{restaurantSlug}
          </a>
        </div>
      </section>
    </main>
  );
}
