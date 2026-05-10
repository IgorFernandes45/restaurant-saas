'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuthGuard } from '@/hooks/use-auth-guard';

type CategoryCustomization = {
  meatPoints?: string[];
  sauces?: string[];
  ingredientAddons?: Array<{ name: string; price: number | string }>;
  flavorOptions?: Array<{ name: string; price: number | string }>;
  volumeOptions?: Array<{ name: string; price: number | string }>;
  sizeOptions?: Array<{ name: string; price: number | string }>;
  drinkOptions?: {
    allowIce?: boolean;
    allowLemon?: boolean;
    allowSugar?: boolean;
  };
};

type Category = {
  id: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  customizations?: CategoryCustomization;
  _count?: { products: number };
};

const initialForm = {
  id: '',
  name: '',
  description: '',
  sortOrder: 0,
  isActive: true,
  meatPointsText: '',
  saucesText: '',
  ingredientAddonsText: '',
  flavorOptionsText: '',
  volumeOptionsText: '',
  sizeOptionsText: '',
  allowIce: false,
  allowLemon: false,
  allowSugar: false,
};

function parseList(raw: string) {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parsePricedAddons(raw: string) {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(':');
      const name = parts[0]?.trim() || '';
      const priceRaw = parts.slice(1).join(':').replace(',', '.').trim();
      const price = Number(priceRaw || 0);
      if (!name || !Number.isFinite(price) || price < 0) return null;
      return { name, price };
    })
    .filter((item): item is { name: string; price: number } => !!item);
}

function listToText(list?: string[]) {
  return (list ?? []).join(', ');
}

function addonsToText(addons?: Array<{ name: string; price: number | string }>) {
  return (addons ?? []).map((addon) => `${addon.name}:${Number(addon.price).toFixed(2)}`).join('\n');
}

export default function CategoriesAdminPage() {
  useAuthGuard();

  const [error, setError] = useState('');
  const [items, setItems] = useState<Category[]>([]);
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/categories');
      setItems(Array.isArray(data) ? data : []);
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao carregar categorias.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function submit() {
    setError('');
    if (!form.name.trim()) {
      setError('Informe o nome da categoria.');
      return;
    }

    const payload = {
      name: form.name.trim(),
      description: form.description || undefined,
      sortOrder: Number(form.sortOrder),
      isActive: form.isActive,
      customizations: {
        meatPoints: parseList(form.meatPointsText),
        sauces: parseList(form.saucesText),
        ingredientAddons: parsePricedAddons(form.ingredientAddonsText),
        flavorOptions: parsePricedAddons(form.flavorOptionsText),
        volumeOptions: parsePricedAddons(form.volumeOptionsText),
        sizeOptions: parsePricedAddons(form.sizeOptionsText),
        drinkOptions: {
          allowIce: form.allowIce,
          allowLemon: form.allowLemon,
          allowSugar: form.allowSugar,
        },
      },
    };

    try {
      if (form.id) {
        await api.patch(`/categories/${form.id}`, payload);
      } else {
        await api.post('/categories', payload);
      }

      setForm(initialForm);
      await load();
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao salvar categoria.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    }
  }

  async function remove(id: string) {
    setError('');
    try {
      await api.delete(`/categories/${id}`);
      await load();
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao desativar categoria.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    }
  }

  return (
    <main className="mx-auto max-w-7xl bg-[#fff8f0] px-6 py-10 text-[#2f1f14]">
      <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
        <section className="rounded-[28px] border border-[#f1dfd2] bg-white p-6 shadow-[0_10px_28px_rgba(85,52,32,0.07)]">
          <p className="text-sm uppercase tracking-[0.2em] text-[#d9480f]">Admin · CRUD</p>
          <h1 className="mt-2 text-4xl font-black">Categorias</h1>
          <p className="mt-2 text-[#7b5f4d]">
            Configure categoria com ponto da carne, molhos, sabores, ml, tamanhos e adicionais com preco.
          </p>

          {error ? (
            <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
          ) : null}

          <div className="mt-6 space-y-3">
            <label className="field block">
              <span className="field-title">Nome da categoria</span>
              <input
                className="w-full rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                placeholder="Nome"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              />
            </label>
            <label className="field block">
              <span className="field-title">Descricao</span>
              <textarea
                className="w-full min-h-24 rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                placeholder="Descricao"
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              />
            </label>
            <label className="field block">
              <span className="field-title">Ordem de exibicao</span>
              <input
                className="w-full rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                type="number"
                placeholder="Ordem"
                value={form.sortOrder}
                onChange={(e) => setForm((p) => ({ ...p, sortOrder: Number(e.target.value) }))}
              />
            </label>

            <label className="field block">
              <span className="field-title">Pontos da carne</span>
              <textarea
                className="w-full min-h-20 rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                placeholder="Pontos da carne (separar por virgula) Ex: Mal passado, Ao ponto, Bem passado"
                value={form.meatPointsText}
                onChange={(e) => setForm((p) => ({ ...p, meatPointsText: e.target.value }))}
              />
            </label>
            <label className="field block">
              <span className="field-title">Molhos</span>
              <textarea
                className="w-full min-h-20 rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                placeholder="Molhos (separar por virgula) Ex: Barbecue, Maionese verde, Alho"
                value={form.saucesText}
                onChange={(e) => setForm((p) => ({ ...p, saucesText: e.target.value }))}
              />
            </label>
            <label className="field block">
              <span className="field-title">Adicionais com preco</span>
              <textarea
                className="w-full min-h-24 rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                placeholder={'Adicionais (1 por linha) no formato Nome:Preco\nEx:\nBacon:6.00\nCheddar:4.50'}
                value={form.ingredientAddonsText}
                onChange={(e) => setForm((p) => ({ ...p, ingredientAddonsText: e.target.value }))}
              />
            </label>
            <label className="field block">
              <span className="field-title">Sabores com preco</span>
              <textarea
                className="w-full min-h-24 rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                placeholder={'Sabores (1 por linha) no formato Nome:Preco\nEx:\nMorango:0.00\nMaracuja:1.50'}
                value={form.flavorOptionsText}
                onChange={(e) => setForm((p) => ({ ...p, flavorOptionsText: e.target.value }))}
              />
            </label>
            <label className="field block">
              <span className="field-title">Opcoes de ML com preco</span>
              <textarea
                className="w-full min-h-24 rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                placeholder={'Opcoes de ML (1 por linha) no formato Nome:Preco\nEx:\n300ml:0.00\n500ml:3.00'}
                value={form.volumeOptionsText}
                onChange={(e) => setForm((p) => ({ ...p, volumeOptionsText: e.target.value }))}
              />
            </label>
            <label className="field block">
              <span className="field-title">Tamanhos com preco</span>
              <textarea
                className="w-full min-h-24 rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                placeholder={'Tamanhos (1 por linha) no formato Nome:Preco\nEx:\nPequeno:0.00\nGrande:4.00'}
                value={form.sizeOptionsText}
                onChange={(e) => setForm((p) => ({ ...p, sizeOptionsText: e.target.value }))}
              />
            </label>

            <div className="rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] p-4">
              <p className="text-sm font-semibold text-[#5f4332]">Opcoes de bebida na categoria</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <div className="field">
                  <span className="field-title">Gelo</span>
                  <label className="flex items-center gap-2 text-sm text-[#6a4631]">
                    <input
                      type="checkbox"
                      checked={form.allowIce}
                      onChange={(e) => setForm((p) => ({ ...p, allowIce: e.target.checked }))}
                    />
                    Com/sem gelo
                  </label>
                </div>
                <div className="field">
                  <span className="field-title">Limao</span>
                  <label className="flex items-center gap-2 text-sm text-[#6a4631]">
                    <input
                      type="checkbox"
                      checked={form.allowLemon}
                      onChange={(e) => setForm((p) => ({ ...p, allowLemon: e.target.checked }))}
                    />
                    Com/sem limao
                  </label>
                </div>
                <div className="field">
                  <span className="field-title">Acucar</span>
                  <label className="flex items-center gap-2 text-sm text-[#6a4631]">
                    <input
                      type="checkbox"
                      checked={form.allowSugar}
                      onChange={(e) => setForm((p) => ({ ...p, allowSugar: e.target.checked }))}
                    />
                    Com/sem acucar
                  </label>
                </div>
              </div>
            </div>

            <div className="field">
              <span className="field-title">Status da categoria</span>
              <label className="flex items-center gap-3 rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] px-4 py-3 text-sm">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                Categoria ativa
              </label>
            </div>

            <div className="flex gap-3">
              <button className="flex-1 rounded-2xl bg-[#e4572e] px-4 py-3 font-semibold text-white" onClick={submit}>
                {form.id ? 'Salvar' : 'Criar categoria'}
              </button>
              <button
                className="rounded-2xl border border-[#efd8c8] bg-white px-4 py-3 font-semibold text-[#6a4631]"
                onClick={() => setForm(initialForm)}
              >
                Limpar
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-[28px] border border-[#f1dfd2] bg-white p-6 shadow-[0_10px_28px_rgba(85,52,32,0.07)]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm uppercase tracking-[0.2em] text-[#d9480f]">Lista</p>
              <h2 className="text-2xl font-black">Categorias cadastradas</h2>
            </div>
            <span className="rounded-full bg-[#fff2e8] px-3 py-2 text-sm text-[#8a3b1a]">{items.length} registros</span>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {loading ? (
              <p className="rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] p-4 text-sm text-[#7b5f4d]">Carregando...</p>
            ) : null}

            {!loading &&
              items.map((item) => (
                <article key={item.id} className="rounded-3xl border border-[#f1dfd2] bg-[#fffaf5] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-xl font-bold">{item.name}</h3>
                      <p className="mt-2 text-sm text-[#7b5f4d]">{item.description || 'Sem descricao'}</p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs ${
                        item.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-[#f3ece6] text-[#8b6b56]'
                      }`}
                    >
                      {item.isActive ? 'ATIVA' : 'INATIVA'}
                    </span>
                  </div>

                  <div className="mt-3 space-y-1 text-xs text-[#7c5a45]">
                    <p>Pontos da carne: {item.customizations?.meatPoints?.join(', ') || 'Nenhum'}</p>
                    <p>Molhos: {item.customizations?.sauces?.join(', ') || 'Nenhum'}</p>
                    <p>
                      Bebida:{' '}
                      {[
                        item.customizations?.drinkOptions?.allowIce ? 'gelo' : '',
                        item.customizations?.drinkOptions?.allowLemon ? 'limao' : '',
                        item.customizations?.drinkOptions?.allowSugar ? 'acucar' : '',
                      ]
                        .filter(Boolean)
                        .join(', ') || 'Sem opcoes'}
                    </p>
                    <p>
                      Adicionais:{' '}
                      {item.customizations?.ingredientAddons?.length
                        ? item.customizations.ingredientAddons
                            .map((addon) => `${addon.name} (R$ ${Number(addon.price).toFixed(2)})`)
                            .join(', ')
                        : 'Nenhum'}
                    </p>
                    <p>
                      Sabores:{' '}
                      {item.customizations?.flavorOptions?.length
                        ? item.customizations.flavorOptions
                            .map((option) => `${option.name} (R$ ${Number(option.price).toFixed(2)})`)
                            .join(', ')
                        : 'Nenhum'}
                    </p>
                    <p>
                      ML:{' '}
                      {item.customizations?.volumeOptions?.length
                        ? item.customizations.volumeOptions
                            .map((option) => `${option.name} (R$ ${Number(option.price).toFixed(2)})`)
                            .join(', ')
                        : 'Nenhum'}
                    </p>
                    <p>
                      Tamanhos:{' '}
                      {item.customizations?.sizeOptions?.length
                        ? item.customizations.sizeOptions
                            .map((option) => `${option.name} (R$ ${Number(option.price).toFixed(2)})`)
                            .join(', ')
                        : 'Nenhum'}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between text-sm text-[#7b5f4d]">
                    <span>Ordem {item.sortOrder}</span>
                    <span>{item._count?.products ?? 0} produtos</span>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button
                      className="w-full rounded-2xl border border-[#efd8c8] bg-white px-4 py-3 font-semibold text-[#6a4631] sm:w-auto"
                      onClick={() =>
                        setForm({
                          id: item.id,
                          name: item.name,
                          description: item.description || '',
                          sortOrder: item.sortOrder,
                          isActive: item.isActive,
                          meatPointsText: listToText(item.customizations?.meatPoints),
                          saucesText: listToText(item.customizations?.sauces),
                          ingredientAddonsText: addonsToText(item.customizations?.ingredientAddons),
                          flavorOptionsText: addonsToText(item.customizations?.flavorOptions),
                          volumeOptionsText: addonsToText(item.customizations?.volumeOptions),
                          sizeOptionsText: addonsToText(item.customizations?.sizeOptions),
                          allowIce: Boolean(item.customizations?.drinkOptions?.allowIce),
                          allowLemon: Boolean(item.customizations?.drinkOptions?.allowLemon),
                          allowSugar: Boolean(item.customizations?.drinkOptions?.allowSugar),
                        })
                      }
                    >
                      Editar
                    </button>
                    <button
                      className="w-full rounded-2xl border border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-700 sm:w-auto"
                      onClick={() => void remove(item.id)}
                    >
                      Desativar
                    </button>
                  </div>
                </article>
              ))}
          </div>
        </section>
      </div>
    </main>
  );
}
