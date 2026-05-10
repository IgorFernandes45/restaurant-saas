'use client';

import { use, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { api, fetchPublicMenu, type PublicMenuCategory, type PublicMenuProduct } from '@/lib/api';

type DeliveryZone = {
  id: string;
  label: string;
  district: string;
  city?: string | null;
  fee: number | string;
};

type DeliveryConfig = {
  restaurantName: string;
  allowDelivery: boolean;
  whatsappPhone: string;
  zones: DeliveryZone[];
};

type CartState = Record<string, number>;
type CartNotesState = Record<string, string>;

function money(value: number | string | null | undefined) {
  return `R$ ${Number(value || 0).toFixed(2)}`;
}

function normalizePhone(value: string) {
  return value.replace(/\D/g, '').slice(0, 15);
}

export default function DeliveryMenuPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  const [loading, setLoading] = useState(true);
  const [menuError, setMenuError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  const [categories, setCategories] = useState<PublicMenuCategory[]>([]);
  const [restaurantName, setRestaurantName] = useState('Restaurante');
  const [deliveryConfig, setDeliveryConfig] = useState<DeliveryConfig | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState('');

  const [cart, setCart] = useState<CartState>({});
  const [cartNotes, setCartNotes] = useState<CartNotesState>({});

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [zipCode, setZipCode] = useState('');
  const [street, setStreet] = useState('');
  const [number, setNumber] = useState('');
  const [complement, setComplement] = useState('');
  const [reference, setReference] = useState('');
  const [cityName, setCityName] = useState('');
  const [stateCode, setStateCode] = useState('');

  useEffect(() => {
    setLoading(true);
    setMenuError('');
    setSubmitSuccess('');
    setSubmitError('');

    Promise.all([
      fetchPublicMenu(slug),
      api.get(`/public/restaurants/${slug}/delivery-config`),
    ])
      .then(([menu, configRes]) => {
        if (!menu) {
          setMenuError(`Cardapio nao encontrado para o restaurante "${slug}".`);
          setCategories([]);
          setDeliveryConfig(null);
          return;
        }

        setRestaurantName(menu.name || 'Restaurante');
        setCategories(Array.isArray(menu.categories) ? menu.categories : []);

        const config = configRes.data as DeliveryConfig | null;
        if (!config) {
          setDeliveryConfig(null);
          setMenuError('Configuracao de delivery nao encontrada.');
          return;
        }

        setDeliveryConfig(config);
        if (config.zones?.length) {
          setSelectedZoneId(config.zones[0].id);
        }
      })
      .catch((err: any) => {
        const message = err?.response?.data?.message || err?.message || 'Erro ao carregar delivery.';
        setMenuError(Array.isArray(message) ? message.join(', ') : String(message));
      })
      .finally(() => setLoading(false));
  }, [slug]);

  const selectedZone = useMemo(
    () => deliveryConfig?.zones?.find((zone) => zone.id === selectedZoneId) ?? null,
    [deliveryConfig?.zones, selectedZoneId],
  );

  const filteredCategories = useMemo(() => {
    const normalized = deferredSearch.trim().toLowerCase();
    if (!normalized) return categories;

    return categories
      .map((category) => ({
        ...category,
        products: category.products.filter((product) => {
          return (
            product.name.toLowerCase().includes(normalized) ||
            category.name.toLowerCase().includes(normalized) ||
            (product.description || '').toLowerCase().includes(normalized)
          );
        }),
      }))
      .filter((category) => category.products.length > 0);
  }, [categories, deferredSearch]);

  const allProducts = useMemo(() => categories.flatMap((category) => category.products), [categories]);
  const cartItems = useMemo(() => allProducts.filter((product) => Number(cart[product.id] || 0) > 0), [allProducts, cart]);
  const cartUnits = useMemo(
    () => cartItems.reduce((sum, product) => sum + Number(cart[product.id] || 0), 0),
    [cartItems, cart],
  );
  const subtotal = useMemo(
    () => cartItems.reduce((sum, product) => sum + Number(product.price) * Number(cart[product.id] || 0), 0),
    [cartItems, cart],
  );
  const deliveryFee = Number(selectedZone?.fee || 0);
  const total = Number((subtotal + deliveryFee).toFixed(2));
  const effectiveCity = selectedZone?.city?.trim() || cityName.trim();

  function increment(productId: string) {
    setCart((prev) => ({ ...prev, [productId]: Number(prev[productId] || 0) + 1 }));
  }

  function decrement(productId: string) {
    setCart((prev) => {
      const current = Number(prev[productId] || 0);
      if (current <= 1) {
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return { ...prev, [productId]: current - 1 };
    });
  }

  function validateBeforeSubmit() {
    if (!deliveryConfig?.allowDelivery) {
      return 'Delivery desativado neste restaurante.';
    }
    if (!cartItems.length) {
      return 'Adicione pelo menos 1 produto no pedido.';
    }
    if (!customerName.trim()) {
      return 'Informe seu nome para o pedido.';
    }
    if (!normalizePhone(customerPhone)) {
      return 'Informe seu WhatsApp.';
    }
    if (!zipCode.trim()) {
      return 'Informe o CEP.';
    }
    if (!street.trim()) {
      return 'Informe a rua.';
    }
    if (!number.trim()) {
      return 'Informe o numero.';
    }
    if (!stateCode.trim()) {
      return 'Informe a UF (estado).';
    }
    if (!effectiveCity) {
      return 'Informe a cidade para entrega.';
    }
    if (!selectedZone) {
      return 'Selecione o endereco/zona de entrega.';
    }
    return '';
  }

  async function submitOrder() {
    const validationError = validateBeforeSubmit();
    if (validationError) {
      setSubmitError(validationError);
      setSubmitSuccess('');
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    setSubmitSuccess('');

    try {
      const items = cartItems.map((product) => ({
        productId: product.id,
        quantity: Number(cart[product.id] || 0),
        notes: cartNotes[product.id]?.trim() || undefined,
      }));

      await api.post(
        `/public/restaurants/${slug}/orders`,
        {
          type: 'DELIVERY',
          source: 'CUSTOMER_QR',
          customerName: customerName.trim(),
          customerPhone: normalizePhone(customerPhone),
          address: {
            customerName: customerName.trim(),
            phone: normalizePhone(customerPhone),
            zipCode: zipCode.trim(),
            street: street.trim(),
            number: number.trim(),
            complement: complement.trim() || undefined,
            district: selectedZone?.district || '',
            city: effectiveCity,
            state: stateCode.trim().toUpperCase(),
            reference: reference.trim() || undefined,
          },
          items,
        },
        { params: { lite: 1 } },
      );

      setSubmitSuccess(
        deliveryConfig?.whatsappPhone
          ? `Obrigado pelo pedido. Em caso de duvidas, fale com o restaurante no numero ${deliveryConfig.whatsappPhone}.`
          : 'Obrigado pelo pedido. O restaurante ja recebeu sua solicitacao de delivery.',
      );
      setCart({});
      setCartNotes({});
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao enviar pedido de delivery.';
      setSubmitError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8">
        <p className="text-sm text-[#7b5f4d]">Carregando cardapio de delivery...</p>
      </main>
    );
  }

  if (menuError) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {menuError}
        </div>
      </main>
    );
  }

  if (!deliveryConfig?.allowDelivery) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="rounded-2xl border border-[#f1dfd2] bg-white p-5">
          <p className="text-xs uppercase tracking-[0.2em] text-[#d9480f]">delivery</p>
          <h1 className="mt-2 text-2xl font-black">Delivery desativado</h1>
          <p className="mt-2 text-sm text-[#7b5f4d]">
            O restaurante desativou o delivery no momento. Se precisar, entre em contato diretamente.
          </p>
          {deliveryConfig?.whatsappPhone ? (
            <p className="mt-2 text-sm font-semibold text-[#5f3f2f]">Contato: {deliveryConfig.whatsappPhone}</p>
          ) : null}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#fff8f0] px-3 pb-28 pt-4 text-[#2f1f14] md:px-5">
      <div className="mx-auto max-w-6xl">
        <section className="panel p-4 md:p-5">
          <p className="text-xs uppercase tracking-[0.2em] text-[#d9480f]">delivery online</p>
          <h1 className="mt-1 text-2xl font-black md:text-3xl">{restaurantName}</h1>
          <p className="mt-1 text-sm text-[#7b5f4d]">Escolha os produtos e finalize seu pedido com endereco.</p>
          <label className="field mt-3 block">
            <span className="field-title">Buscar no cardapio</span>
            <input
              className="input"
              placeholder="Buscar produto ou categoria"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        </section>

        <section className="mt-4 rounded-2xl border border-[#f1dfd2] bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8b6b56]">Endereco de entrega</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <label className="field">
              <span className="field-title">Nome do cliente</span>
              <input
                className="input"
                placeholder="Seu nome"
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-title">WhatsApp</span>
              <input
                className="input"
                placeholder="WhatsApp (somente numeros)"
                value={customerPhone}
                onChange={(event) => setCustomerPhone(normalizePhone(event.target.value))}
              />
            </label>
            <label className="field md:col-span-2">
              <span className="field-title">Bairro/regiao de entrega</span>
              <select
                className="input"
                value={selectedZoneId}
                onChange={(event) => setSelectedZoneId(event.target.value)}
              >
                <option value="">Selecione o bairro/regiao de entrega</option>
                {(deliveryConfig?.zones || []).map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.label} - {zone.district}
                    {zone.city ? ` (${zone.city})` : ''} | Taxa {money(zone.fee)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-title">CEP</span>
              <input
                className="input"
                placeholder="CEP"
                value={zipCode}
                onChange={(event) => setZipCode(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-title">Rua</span>
              <input
                className="input"
                placeholder="Rua"
                value={street}
                onChange={(event) => setStreet(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-title">Numero</span>
              <input
                className="input"
                placeholder="Numero"
                value={number}
                onChange={(event) => setNumber(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-title">Complemento (opcional)</span>
              <input
                className="input"
                placeholder="Complemento (opcional)"
                value={complement}
                onChange={(event) => setComplement(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-title">Referencia (opcional)</span>
              <input
                className="input"
                placeholder="Referencia (opcional)"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-title">Cidade</span>
              <input
                className="input"
                placeholder={selectedZone?.city ? `Cidade: ${selectedZone.city}` : 'Cidade'}
                value={selectedZone?.city || cityName}
                onChange={(event) => setCityName(event.target.value)}
                disabled={Boolean(selectedZone?.city)}
              />
            </label>
            <label className="field">
              <span className="field-title">UF</span>
              <input
                className="input"
                placeholder="UF (ex: CE)"
                value={stateCode}
                onChange={(event) => setStateCode(event.target.value.toUpperCase().slice(0, 2))}
              />
            </label>
          </div>
          {selectedZone ? (
            <p className="mt-3 text-sm text-[#7b5f4d]">
              Taxa aplicada para {selectedZone.district}
              {selectedZone.city ? ` / ${selectedZone.city}` : ''}: <span className="font-bold">{money(selectedZone.fee)}</span>
            </p>
          ) : null}
        </section>

        <section className="mt-4 space-y-4">
          {filteredCategories.map((category) => (
            <div key={category.id} className="rounded-2xl border border-[#f1dfd2] bg-white p-4">
              <h2 className="text-lg font-black">{category.name}</h2>
              {category.description ? <p className="mt-1 text-sm text-[#7b5f4d]">{category.description}</p> : null}

              <div className="mt-3 space-y-3">
                {category.products.map((product: PublicMenuProduct) => {
                  const qty = Number(cart[product.id] || 0);
                  return (
                    <article key={product.id} className="rounded-2xl border border-[#f3e4d8] bg-[#fffaf5] p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold">{product.name}</p>
                          <p className="mt-1 text-sm text-[#7b5f4d]">{product.description || 'Sem descricao.'}</p>
                          <p className="mt-1 font-bold text-[#e4572e]">{money(product.price)}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            className="h-9 w-9 rounded-xl border border-[#efd8c8] bg-white text-base font-bold text-[#6a4631]"
                            onClick={() => decrement(product.id)}
                          >
                            -
                          </button>
                          <span className="min-w-6 text-center text-base font-bold">{qty}</span>
                          <button
                            className="h-9 w-9 rounded-xl bg-[#e4572e] text-base font-bold text-white"
                            onClick={() => increment(product.id)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                      {qty > 0 ? (
                        <label className="field mt-3 block">
                          <span className="field-title">Observacao do item (opcional)</span>
                          <textarea
                            className="input min-h-20"
                            placeholder="Observacao desse item (opcional)"
                            value={cartNotes[product.id] || ''}
                            onChange={(event) =>
                              setCartNotes((prev) => ({
                                ...prev,
                                [product.id]: event.target.value,
                              }))
                            }
                          />
                        </label>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#f1d9c8] bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto max-w-6xl">
          {submitError ? (
            <p className="mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {submitError}
            </p>
          ) : null}
          {submitSuccess ? (
            <p className="mb-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              {submitSuccess}
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm">
              <p className="font-semibold">{cartUnits} itens</p>
              <p className="text-[#7b5f4d]">
                Subtotal {money(subtotal)} + Entrega {money(deliveryFee)} ={' '}
                <span className="font-bold text-[#2f1f14]">{money(total)}</span>
              </p>
            </div>
            <button
              className="btn-primary min-w-44"
              onClick={() => void submitOrder()}
              disabled={submitting}
            >
              {submitting ? 'Enviando...' : 'Finalizar pedido'}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
