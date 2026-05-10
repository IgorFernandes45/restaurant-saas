'use client';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuthGuard } from '@/hooks/use-auth-guard';

type Category = { id: string; name: string; isActive?: boolean };
type Product = {
  id: string;
  categoryId: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  price: string | number;
  sector: 'KITCHEN' | 'BAR';
  isActive: boolean;
  isFeatured: boolean;
  category?: Category;
};

const initialForm = {
  id: '',
  categoryId: '',
  name: '',
  description: '',
  imageUrl: '',
  price: '',
  sector: 'KITCHEN',
  isActive: true,
  isFeatured: false,
};

function getApiErrorMessage(error: unknown, fallback: string) {
  const message = (error as any)?.response?.data?.message ?? (error as any)?.message ?? fallback;
  return Array.isArray(message) ? message.join(', ') : String(message);
}

function normalizePriceInput(value: string) {
  const cleaned = value.replace(/[^\d.,]/g, '');
  if (!cleaned) return '';

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  const separatorIndex = Math.max(lastComma, lastDot);

  let integerRaw = cleaned;
  let decimalRaw = '';

  if (separatorIndex >= 0) {
    integerRaw = cleaned.slice(0, separatorIndex);
    decimalRaw = cleaned.slice(separatorIndex + 1);
  }

  const integerDigits = integerRaw.replace(/\D/g, '');
  const integerFormatted = formatIntegerPart(integerDigits);
  const decimalDigits = decimalRaw.replace(/\D/g, '').slice(0, 2);

  if (separatorIndex >= 0) {
    return `${integerFormatted || '0'},${decimalDigits}`;
  }

  return integerFormatted;
}

function ensureTwoDecimals(value: string) {
  const normalized = normalizePriceInput(value);
  if (!normalized) return '';

  const [integerRaw = '0', decimalRaw = ''] = normalized.split(',');
  const integerDigits = integerRaw.replace(/\D/g, '');
  const integerFormatted = formatIntegerPart(integerDigits);
  const decimalDigits = (decimalRaw.replace(/\D/g, '') + '00').slice(0, 2);

  return `${integerFormatted || '0'},${decimalDigits}`;
}

function parsePrice(value: string) {
  const cleaned = value.trim();
  if (!cleaned) return Number.NaN;
  const normalized = cleaned.replace(/\./g, '').replace(',', '.');
  return Number(normalized);
}

function formatPrice(value: number) {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatIntegerPart(value: string) {
  if (!value) return '';
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) return '';
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(number);
}

export default function ProductsAdminPage() {
  useAuthGuard();

  const [error, setError] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<Product[]>([]);
  const [form, setForm] = useState(initialForm);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  async function load() {
    setLoading(true);
    setError('');

    try {
      const [productsRes, categoriesRes] = await Promise.all([
        api.get('/products'),
        api.get('/categories'),
      ]);

      const nextProducts: Product[] = Array.isArray(productsRes.data) ? productsRes.data : [];
      const nextCategories: Category[] = Array.isArray(categoriesRes.data)
        ? categoriesRes.data.filter((item: Category) => item.isActive !== false)
        : [];

      setItems(nextProducts);
      setCategories(nextCategories);
    } catch (err) {
      setItems([]);
      setCategories([]);
      setError(getApiErrorMessage(err, 'Erro ao carregar produtos'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const normalized = search.toLowerCase().trim();
    if (!normalized) return items;
    return items.filter((item) => item.name.toLowerCase().includes(normalized));
  }, [items, search]);

  async function submit() {
    setError('');

    if (!form.categoryId) {
      setError('Selecione uma categoria antes de salvar.');
      return;
    }

    if (!form.name.trim()) {
      setError('Informe o nome do produto.');
      return;
    }

    const parsedPrice = parsePrice(form.price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('Informe um preco valido.');
      return;
    }

    const payload = {
      categoryId: form.categoryId,
      name: form.name.trim(),
      description: form.description || undefined,
      imageUrl: form.imageUrl || undefined,
      price: parsedPrice,
      sector: form.sector,
      isActive: form.isActive,
      isFeatured: form.isFeatured,
      extras: [],
    };

    setSubmitting(true);
    try {
      if (form.id) {
        await api.patch(`/products/${form.id}`, payload);
      } else {
        await api.post('/products', payload);
      }

      setForm(initialForm);
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Erro ao salvar produto'));
    } finally {
      setSubmitting(false);
    }
  }

  async function remove(id: string) {
    setError('');
    try {
      await api.delete(`/products/${id}`);
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Erro ao desativar produto'));
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
        <section className="panel p-6">
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Admin · CRUD</p>
          <h1 className="mt-2 text-4xl font-black">Produtos</h1>
          <p className="mt-2 text-slate-400">Cadastre produtos com imagem, categoria, setor e destaque.</p>
          {error ? <p className="mt-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</p> : null}

          <div className="mt-6 space-y-3">
            <label className="field block">
              <span className="field-title">Categoria</span>
              <select className="input" value={form.categoryId} onChange={(e) => setForm((p) => ({ ...p, categoryId: e.target.value }))}>
                <option value="">Selecione a categoria</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </select>
            </label>
            <label className="field block">
              <span className="field-title">Nome do produto</span>
              <input className="input" placeholder="Nome do produto" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
            </label>
            <label className="field block">
              <span className="field-title">Descricao</span>
              <textarea className="input min-h-28" placeholder="Descricao" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
            </label>
            <label className="field block">
              <span className="field-title">URL da imagem</span>
              <input className="input" placeholder="URL da imagem" value={form.imageUrl} onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))} />
            </label>
            {form.imageUrl ? (
              <div className="h-40 overflow-hidden rounded-2xl border border-[#f1dfd2] bg-[#fff8f0]">
                <img src={form.imageUrl} alt="Preview" className="h-full w-full object-cover" />
              </div>
            ) : null}
            <label className="field block">
              <span className="field-title">Preco</span>
              <div className="rounded-2xl border border-[#f1d5c3] bg-white focus-within:border-[#e4572e] focus-within:ring-2 focus-within:ring-[#e4572e]/20">
                <input
                  className="w-full min-w-0 bg-transparent px-4 py-3 text-sm text-[#3a2619] outline-none"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  value={form.price}
                  onChange={(e) => setForm((p) => ({ ...p, price: normalizePriceInput(e.target.value) }))}
                  onBlur={() => {
                    const normalized = ensureTwoDecimals(form.price);
                    if (normalized) {
                      setForm((p) => ({ ...p, price: normalized }));
                    }
                  }}
                />
              </div>
            </label>
            <label className="field block">
              <span className="field-title">Setor</span>
              <select className="input" value={form.sector} onChange={(e) => setForm((p) => ({ ...p, sector: e.target.value as 'KITCHEN' | 'BAR' }))}>
                <option value="KITCHEN">Cozinha</option>
                <option value="BAR">Bar</option>
              </select>
            </label>

            <div className="field">
              <span className="field-title">Produto em destaque</span>
              <label className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm">
                <input type="checkbox" checked={form.isFeatured} onChange={(e) => setForm((p) => ({ ...p, isFeatured: e.target.checked }))} />
                Ativar destaque no cardapio
              </label>
            </div>

            <div className="flex gap-3">
              <button className="btn-primary flex-1 disabled:opacity-60" onClick={submit} disabled={submitting || loading}>
                {submitting ? 'Salvando...' : form.id ? 'Salvar' : 'Criar produto'}
              </button>
              <button className="btn-secondary" onClick={() => setForm(initialForm)}>Limpar</button>
            </div>
          </div>
        </section>

        <section className="panel p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Catalogo</p>
              <h2 className="text-2xl font-black">Produtos do banco</h2>
            </div>
            <label className="field block w-full max-w-xs">
              <span className="field-title">Buscar produto</span>
              <input className="input" placeholder="Buscar produto" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {loading ? (
              <div className="rounded-3xl border border-white/10 bg-white/5 p-4 text-slate-300">
                Carregando produtos...
              </div>
            ) : null}

            {!loading && filtered.length === 0 ? (
              <div className="rounded-3xl border border-white/10 bg-white/5 p-4 text-slate-300">
                Nenhum produto encontrado para este restaurante.
              </div>
            ) : null}

            {filtered.map((item) => (
              <article key={item.id} className="overflow-hidden rounded-3xl border border-white/10 bg-white/5">
                <div className="grid gap-4 p-4 md:grid-cols-[120px_1fr]">
                  <div className="relative h-28 overflow-hidden rounded-2xl bg-[#fff8f0]">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-slate-500">sem imagem</div>
                    )}
                  </div>
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-xl font-bold">{item.name}</h3>
                        <p className="mt-1 text-sm text-slate-400">{item.category?.name || 'Sem categoria'}</p>
                      </div>
                      <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs text-emerald-300">{item.sector}</span>
                    </div>
                    <p className="mt-3 text-sm text-slate-400">{item.description || 'Sem descricao'}</p>
                    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-lg font-black">R$ {formatPrice(Number(item.price))}</p>
                      <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
                        <button
                          className="btn-secondary w-full sm:w-auto"
                          onClick={() => setForm({
                            id: item.id,
                            categoryId: item.categoryId,
                            name: item.name,
                            description: item.description || '',
                            imageUrl: item.imageUrl || '',
                            price: formatPrice(Number(item.price)),
                            sector: item.sector,
                            isActive: item.isActive,
                            isFeatured: item.isFeatured,
                          })}
                        >
                          Editar
                        </button>
                        <button className="w-full rounded-2xl border border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-700 sm:w-auto" onClick={() => remove(item.id)}>Desativar</button>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
