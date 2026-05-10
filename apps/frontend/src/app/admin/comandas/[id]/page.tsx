'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { PrintButton } from '@/components/print-button';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { api } from '@/lib/api';

type OrderItem = {
  id: string;
  productName: string;
  quantity: number;
  total: number | string;
  sector: 'KITCHEN' | 'BAR';
  status: string;
  notes?: string | null;
};

type OrderDetail = {
  id: string;
  code: number;
  commandNumber: number | null;
  source: string;
  type: string;
  createdByUserName: string | null;
  status: string;
  paymentMethod?: string | null;
  paidAmount?: number | string | null;
  subtotal: number | string;
  deliveryFee?: number | string;
  serviceFeeApplied: boolean;
  serviceFeePercent: number | string;
  serviceFeeAmount: number | string;
  couvertAmount: number | string;
  billRequestedAt?: string | null;
  billRequestedBySource?: string | null;
  billRequestedByName?: string | null;
  total: number | string;
  table?: { number: number } | null;
  customerName?: string | null;
  customerPhone?: string | null;
  address?: {
    zipCode?: string | null;
    street?: string | null;
    number?: string | null;
    complement?: string | null;
    district?: string | null;
    city?: string | null;
    state?: string | null;
    reference?: string | null;
  } | null;
  notes?: string | null;
  items: OrderItem[];
};

type BillingSettings = {
  serviceFeePercent: number;
  serviceFeeDefaultEnabled: boolean;
  couvertEnabled: boolean;
  couvertValue: number;
  couvertLabel: string;
};

const defaultBilling: BillingSettings = {
  serviceFeePercent: 10,
  serviceFeeDefaultEnabled: true,
  couvertEnabled: false,
  couvertValue: 0,
  couvertLabel: 'Couvert artistico',
};

function money(value: number | string | null | undefined) {
  return `R$ ${Number(value || 0).toFixed(2)}`;
}

export default function AdminCommandDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  useAuthGuard();

  const { id } = use(params);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('PIX');
  const [paidAmount, setPaidAmount] = useState('');
  const [paidAmountTouched, setPaidAmountTouched] = useState(false);
  const [closing, setClosing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [requestingBill, setRequestingBill] = useState(false);
  const [removingItemId, setRemovingItemId] = useState('');
  const [updatingItemId, setUpdatingItemId] = useState('');
  const [restaurantSlug, setRestaurantSlug] = useState('restaurante-demo');
  const [billingSettings, setBillingSettings] = useState<BillingSettings>(defaultBilling);
  const [loadingBilling, setLoadingBilling] = useState(true);
  const [includeServiceFee, setIncludeServiceFee] = useState(true);
  const [includeCouvert, setIncludeCouvert] = useState(false);

  useEffect(() => {
    const restaurantRaw = localStorage.getItem('restaurant');
    if (!restaurantRaw) return;
    try {
      const restaurant = JSON.parse(restaurantRaw);
      if (restaurant?.slug) setRestaurantSlug(restaurant.slug);
    } catch {}
  }, []);

  async function loadBillingSettings() {
    setLoadingBilling(true);
    try {
      const { data } = await api.get('/settings/billing');
      setBillingSettings({
        serviceFeePercent: Number(data?.serviceFeePercent ?? 10),
        serviceFeeDefaultEnabled: Boolean(data?.serviceFeeDefaultEnabled ?? true),
        couvertEnabled: Boolean(data?.couvertEnabled ?? false),
        couvertValue: Number(data?.couvertValue ?? 0),
        couvertLabel: String(data?.couvertLabel ?? 'Couvert artistico'),
      });
    } catch {
      setBillingSettings(defaultBilling);
    } finally {
      setLoadingBilling(false);
    }
  }

  async function load() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get(`/orders/${id}`);
      setOrder(data);
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao carregar comanda.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.all([load(), loadBillingSettings()]);
  }, [id]);

  useEffect(() => {
    if (!order || loadingBilling) return;
    const isDineIn = order.type === 'DINE_IN';
    setIncludeServiceFee(isDineIn ? billingSettings.serviceFeeDefaultEnabled : false);
    setIncludeCouvert(isDineIn ? billingSettings.couvertEnabled : false);
    setPaidAmountTouched(false);
  }, [order?.id, order?.type, billingSettings.serviceFeeDefaultEnabled, billingSettings.couvertEnabled, loadingBilling]);

  const subtotal = Number(order?.subtotal || 0);
  const deliveryFee = Number(order?.deliveryFee || 0);
  const serviceFeePercent = Number(billingSettings.serviceFeePercent || order?.serviceFeePercent || 10);
  const canApplyExtraFees = order?.type === 'DINE_IN';
  const closeServiceFeeAmount =
    canApplyExtraFees && includeServiceFee ? Number(((subtotal * serviceFeePercent) / 100).toFixed(2)) : 0;
  const closeCouvertAmount =
    canApplyExtraFees && includeCouvert && subtotal > 0 ? Number(Number(billingSettings.couvertValue || 0).toFixed(2)) : 0;
  const closeTotalPreview = Number((subtotal + deliveryFee + closeServiceFeeAmount + closeCouvertAmount).toFixed(2));
  const persistedTotal = Number(order?.total || 0);
  const totalForSettlement =
    order?.status === 'DELIVERED' || order?.status === 'CANCELLED' ? persistedTotal : closeTotalPreview;
  const paid = Number(order?.paidAmount || 0);
  const pending = Math.max(totalForSettlement - paid, 0);

  useEffect(() => {
    if (!order || paidAmountTouched) return;
    setPaidAmount(totalForSettlement.toFixed(2));
  }, [order?.id, order?.status, totalForSettlement, paidAmountTouched]);

  async function closeOrder() {
    if (!order) return;
    setClosing(true);
    setError('');
    setSuccess('');

    try {
      await api.patch(`/orders/${order.id}/close`, {
        paymentMethod,
        paidAmount: Number(paidAmount || totalForSettlement),
        includeServiceFee,
        includeCouvert,
      });
      await load();
      setSuccess('Comanda fechada com sucesso.');
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao fechar comanda.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setClosing(false);
    }
  }

  async function cancelOrder() {
    if (!order) return;
    setCancelling(true);
    setError('');
    setSuccess('');

    try {
      await api.patch(`/orders/${order.id}/cancel`, {});
      await load();
      setSuccess('Comanda cancelada com sucesso.');
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao cancelar comanda.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setCancelling(false);
    }
  }

  async function removeItem(itemId: string) {
    if (!order) return;
    setRemovingItemId(itemId);
    setError('');
    setSuccess('');
    try {
      await api.patch(`/orders/${order.id}/items/${itemId}/cancel`, {});
      await load();
      setSuccess('Item removido da comanda com sucesso.');
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao excluir item da comanda.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setRemovingItemId('');
    }
  }

  async function updateItemQuantity(itemId: string, currentQuantity: number, nextQuantity: number) {
    if (!order || nextQuantity < 1 || currentQuantity === nextQuantity) return;
    setUpdatingItemId(itemId);
    setError('');
    setSuccess('');
    try {
      await api.patch(`/orders/${order.id}/items/${itemId}`, { quantity: nextQuantity });
      await load();
      setSuccess('Quantidade do item atualizada com sucesso.');
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao editar item da comanda.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setUpdatingItemId('');
    }
  }

  async function requestBill() {
    if (!order) return;
    setRequestingBill(true);
    setError('');
    setSuccess('');
    try {
      await api.patch(`/orders/${order.id}/request-bill`, { requesterName: 'Restaurante' });
      await load();
      setSuccess('Conta solicitada com sucesso.');
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao solicitar conta.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setRequestingBill(false);
    }
  }

  const closeDisabled = !order || closing || order.status === 'DELIVERED' || order.status === 'CANCELLED';

  return (
    <main className="min-h-screen bg-[#fff8f0] p-4 text-[#2f1f14]">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm uppercase tracking-[0.25em] text-[#d9480f]">visao administrativa</p>
            <h1 className="text-3xl font-black md:text-4xl">
              {order?.type === 'DELIVERY'
                ? `Pedido Delivery #${order?.code ?? '-'}`
                : `Comanda #${order?.commandNumber ?? '-'}`}
            </h1>
            <p className="mt-2 text-[#7b5f4d]">
              {order?.type === 'DELIVERY'
                ? `Delivery #${order?.code ?? '-'} | cliente ${order?.customerName ?? '-'} | origem ${order?.source ?? '-'}`
                : `Mesa ${order?.table?.number ?? '-'} | origem ${order?.source ?? '-'} | lancado por ${order?.createdByUserName ?? 'Sistema'}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/admin/comandas" className="btn-secondary">
              Voltar
            </Link>
            {order?.table?.number ? (
              <Link href={`/menu/${restaurantSlug}/${order.table.number}?source=admin`} className="btn-primary">
                Lancar pedido
              </Link>
            ) : null}
            <PrintButton />
          </div>
        </div>

        {error ? (
          <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
        ) : null}
        {success ? (
          <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</p>
        ) : null}
        {loading ? <p className="mt-4 text-[#7b5f4d]">Carregando comanda...</p> : null}

        {order ? (
          <div className="mt-6 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
            <section className="space-y-4">
              <div className="panel p-5">
                <h2 className="text-2xl font-black">Itens lancados</h2>
                <div className="mt-4 space-y-3">
                  {order.items.map((item) => (
                    <article key={item.id} className="rounded-[24px] border border-[#f1dfd2] bg-[#fffaf5] p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-bold">
                              {item.quantity}x {item.productName}
                            </h3>
                            <span className="rounded-full bg-[#fff1e6] px-2 py-1 text-xs text-[#8a3b1a]">
                              {item.sector}
                            </span>
                          </div>
                          <p className="mt-1 text-sm text-[#7b5f4d]">Status {item.status}</p>
                          {item.notes ? <p className="mt-1 text-sm text-[#9a4e2a]">Obs: {item.notes}</p> : null}
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-black">{money(item.total)}</p>
                          {item.status !== 'CANCELLED' ? (
                            <div className="mt-3 flex items-center justify-end gap-2">
                              <button
                                className="rounded-xl border border-[#efd8c8] bg-white px-3 py-1 text-sm font-bold text-[#5f3f2f] disabled:opacity-50"
                                onClick={() => void updateItemQuantity(item.id, item.quantity, item.quantity - 1)}
                                disabled={updatingItemId === item.id || item.quantity <= 1}
                              >
                                -
                              </button>
                              <button
                                className="rounded-xl border border-[#ffd7c2] bg-[#fff1e6] px-3 py-1 text-sm font-bold text-[#b13f1f] disabled:opacity-50"
                                onClick={() => void updateItemQuantity(item.id, item.quantity, item.quantity + 1)}
                                disabled={updatingItemId === item.id}
                              >
                                +
                              </button>
                              <button
                                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
                                onClick={() => void removeItem(item.id)}
                                disabled={removingItemId === item.id}
                              >
                                {removingItemId === item.id ? 'Excluindo...' : 'Excluir item'}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>

            <aside className="space-y-4">
              <div className="panel p-5">
                <p className="text-sm uppercase tracking-[0.25em] text-[#d9480f]">resumo</p>
                <h2 className="text-2xl font-black">Auditoria da comanda</h2>
                <div className="mt-4 space-y-3 text-sm">
                  <div className="flex justify-between"><span>Status</span><span>{order.status}</span></div>
                  <div className="flex justify-between"><span>Tipo</span><span>{order.type}</span></div>
                  <div className="flex justify-between"><span>Origem</span><span>{order.source}</span></div>
                  <div className="flex justify-between"><span>Lancado por</span><span>{order.createdByUserName ?? 'Sistema'}</span></div>
                  <div className="flex justify-between"><span>Subtotal</span><span>{money(subtotal)}</span></div>
                  <div className="flex justify-between"><span>Entrega</span><span>{money(deliveryFee)}</span></div>
                  <div className="flex justify-between"><span>Taxa servico registrada</span><span>{money(order.serviceFeeAmount)}</span></div>
                  <div className="flex justify-between"><span>{billingSettings.couvertLabel} registrado</span><span>{money(order.couvertAmount)}</span></div>
                  <div className="flex justify-between"><span>Recebido</span><span>{money(paid)}</span></div>
                  <div className="flex justify-between"><span>Pendente</span><span>{money(pending)}</span></div>
                  <div className="flex justify-between text-xl font-black"><span>Total</span><span>{money(order.total)}</span></div>
                </div>
                {order.type === 'DELIVERY' ? (
                  <div className="mt-3 rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] px-3 py-2 text-xs text-[#7b5f4d]">
                    <p className="font-semibold text-[#5f3f2f]">Dados do delivery</p>
                    <p className="mt-1">Cliente: {order.customerName || '-'}</p>
                    <p>WhatsApp: {order.customerPhone || '-'}</p>
                    <p>
                      Endereco: {[order.address?.street, order.address?.number].filter(Boolean).join(', ') || '-'}
                    </p>
                    <p>
                      Bairro/Cidade: {[order.address?.district, order.address?.city].filter(Boolean).join(' - ') || '-'}
                    </p>
                    {order.address?.complement ? <p>Complemento: {order.address.complement}</p> : null}
                    {order.address?.reference ? <p>Referencia: {order.address.reference}</p> : null}
                  </div>
                ) : null}
                {order.billRequestedAt ? (
                  <p className="mt-3 rounded-2xl border border-[#ffd7c2] bg-[#fff1e6] px-3 py-2 text-xs text-[#8a3b1a]">
                    Conta solicitada por {order.billRequestedByName || order.billRequestedBySource || 'cliente'} em{' '}
                    {new Date(order.billRequestedAt).toLocaleString('pt-BR')}
                  </p>
                ) : null}
              </div>

              <div className="panel p-5">
                <p className="text-sm uppercase tracking-[0.25em] text-[#d9480f]">fechamento</p>
                <p className="mt-2 text-xs text-[#7b5f4d]">
                  Cliente e garcom apenas pedem conta. Taxa de servico e couvert sao definidos aqui no fechamento.
                </p>
                <div className="mt-4 space-y-3">
                  <button
                    className="w-full rounded-2xl border border-[#1f8a4c]/30 bg-[#1f8a4c]/10 px-4 py-3 font-semibold text-[#1f8a4c] disabled:opacity-60"
                    onClick={() => void requestBill()}
                    disabled={requestingBill || closeDisabled}
                  >
                    {requestingBill ? 'Solicitando...' : 'Pedir conta'}
                  </button>

                  {canApplyExtraFees ? (
                    <div className="rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] p-3">
                      <div className="field">
                        <span className="field-title">Taxa de servico</span>
                        <label className="flex items-center justify-between gap-3 text-sm font-semibold text-[#5f4332]">
                          <span>Aplicar taxa de servico ({serviceFeePercent.toFixed(2)}%)</span>
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-[#e4572e]"
                            checked={includeServiceFee}
                            onChange={(event) => setIncludeServiceFee(event.target.checked)}
                            disabled={closeDisabled}
                          />
                        </label>
                      </div>
                      <div className="field mt-3">
                        <span className="field-title">{billingSettings.couvertLabel}</span>
                        <label className="flex items-center justify-between gap-3 text-sm font-semibold text-[#5f4332]">
                          <span>Aplicar {billingSettings.couvertLabel}</span>
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-[#e4572e]"
                            checked={includeCouvert}
                            onChange={(event) => setIncludeCouvert(event.target.checked)}
                            disabled={closeDisabled}
                          />
                        </label>
                      </div>
                      <div className="mt-3 space-y-1 text-xs text-[#7b5f4d]">
                        <div className="flex justify-between"><span>Subtotal</span><span>{money(subtotal)}</span></div>
                        <div className="flex justify-between"><span>Entrega</span><span>{money(deliveryFee)}</span></div>
                        <div className="flex justify-between"><span>Taxa de servico</span><span>{money(closeServiceFeeAmount)}</span></div>
                        <div className="flex justify-between"><span>{billingSettings.couvertLabel}</span><span>{money(closeCouvertAmount)}</span></div>
                        <div className="flex justify-between border-t border-[#f1dfd2] pt-1 font-semibold text-[#2f1f14]">
                          <span>Total para fechar</span>
                          <span>{money(closeTotalPreview)}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] px-3 py-2 text-xs text-[#7b5f4d]">
                      Comandas nao presenciais nao aplicam taxa de servico/couvert.
                    </p>
                  )}

                  <label className="field block">
                    <span className="field-title">Forma de pagamento</span>
                    <select className="input" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                      <option value="PIX">PIX</option>
                      <option value="CREDITO">CARTAO_CREDITO</option>
                      <option value="DEBITO">CARTAO_DEBITO</option>
                      <option value="DINHEIRO">DINHEIRO</option>
                    </select>
                  </label>
                  <label className="field block">
                    <span className="field-title">Valor recebido</span>
                    <input
                      className="input"
                      type="number"
                      step="0.01"
                      value={paidAmount}
                      onChange={(event) => {
                        setPaidAmountTouched(true);
                        setPaidAmount(event.target.value);
                      }}
                    />
                  </label>
                  <button
                    className="btn-primary w-full disabled:opacity-60"
                    onClick={() => void closeOrder()}
                    disabled={closeDisabled}
                  >
                    {closing ? 'Fechando...' : 'Fechar comanda'}
                  </button>
                  <button
                    className="w-full rounded-2xl border border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-700 disabled:opacity-60"
                    onClick={() => void cancelOrder()}
                    disabled={cancelling || !order || order.status === 'DELIVERED' || order.status === 'CANCELLED'}
                  >
                    {cancelling ? 'Cancelando...' : 'Cancelar comanda'}
                  </button>
                </div>
              </div>
            </aside>
          </div>
        ) : null}
      </div>
    </main>
  );
}
