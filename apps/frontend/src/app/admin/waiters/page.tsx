'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuthGuard } from '@/hooks/use-auth-guard';

type UserItem = {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'WAITER' | 'KITCHEN' | 'BARMAN';
  isActive: boolean;
};

type WaiterQr = {
  waiterId: string;
  waiterName: string;
  restaurantSlug: string;
  url: string;
  dataUrl: string;
};

const initialForm = {
  id: '',
  name: '',
  email: '',
  password: '',
  isActive: true,
};

export default function WaitersAdminPage() {
  useAuthGuard();
  const [items, setItems] = useState<UserItem[]>([]);
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [qrLoadingId, setQrLoadingId] = useState('');
  const [waiterQr, setWaiterQr] = useState<WaiterQr | null>(null);

  async function load() {
    const { data } = await api.get('/users');
    setItems((data as UserItem[]).filter((user) => user.role === 'WAITER'));
  }

  useEffect(() => {
    load();
  }, []);

  async function submit() {
    setError('');

    try {
      if (form.id) {
        await api.patch(`/users/${form.id}`, {
          name: form.name,
          isActive: form.isActive,
        });
      } else {
        await api.post('/users', {
          name: form.name,
          email: form.email,
          password: form.password,
          role: 'WAITER',
        });
      }

      setForm(initialForm);
      await load();
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao salvar garcom.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    }
  }

  async function remove(id: string) {
    setError('');
    try {
      await api.delete(`/users/${id}`);
      await load();
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao desativar garcom.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    }
  }

  async function generateWaiterQr(id: string) {
    setError('');
    setQrLoadingId(id);

    try {
      const { data } = await api.get(`/users/${id}/qrcode`);
      setWaiterQr(data);
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao gerar QR do garcom.';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setQrLoadingId('');
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <section className="panel p-6">
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Admin · Garcons</p>
          <h1 className="mt-2 text-4xl font-black">Garcons</h1>
          <p className="mt-2 text-slate-400">Cadastre os garcons e gere um QR individual para lancar pedidos.</p>

          {error ? (
            <p className="mt-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </p>
          ) : null}

          <div className="mt-6 space-y-3">
            <label className="field block">
              <span className="field-title">Nome do garcom</span>
              <input
                className="input"
                placeholder="Nome"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              />
            </label>
            <label className="field block">
              <span className="field-title">E-mail do garcom</span>
              <input
                className="input"
                placeholder="Email"
                value={form.email}
                onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
              />
            </label>
            {!form.id ? (
              <label className="field block">
                <span className="field-title">Senha inicial</span>
                <input
                  className="input"
                  type="password"
                  placeholder="Senha inicial"
                  value={form.password}
                  onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                />
              </label>
            ) : null}

            <div className="flex gap-3">
              <button className="btn-primary flex-1" onClick={submit}>
                {form.id ? 'Salvar' : 'Criar garcom'}
              </button>
              <button className="btn-secondary" onClick={() => setForm(initialForm)}>
                Limpar
              </button>
            </div>
          </div>
        </section>

        <section className="panel p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Equipe</p>
              <h2 className="text-2xl font-black">Garcons cadastrados</h2>
            </div>
            <span className="rounded-full bg-white/10 px-3 py-2 text-sm">{items.length} garcons</span>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {items.map((item) => (
              <article key={item.id} className="rounded-3xl border border-white/10 bg-white/5 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-bold">{item.name}</h3>
                    <p className="mt-2 text-sm text-slate-400">{item.email}</p>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs text-emerald-300">
                    {item.role}
                  </span>
                </div>

                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    className="btn-secondary"
                    onClick={() =>
                      setForm({
                        id: item.id,
                        name: item.name,
                        email: item.email,
                        password: '',
                        isActive: item.isActive,
                      })
                    }
                  >
                    Editar
                  </button>
                  <button
                    className="btn-primary"
                    onClick={() => generateWaiterQr(item.id)}
                    disabled={qrLoadingId === item.id}
                  >
                    {qrLoadingId === item.id ? 'Gerando QR...' : 'Gerar QR'}
                  </button>
                  <button
                    className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 font-semibold text-red-200"
                    onClick={() => remove(item.id)}
                  >
                    Desativar
                  </button>
                </div>
              </article>
            ))}
          </div>

          {waiterQr ? (
            <div className="mt-6 rounded-3xl border border-white/10 bg-white/5 p-5">
              <p className="text-sm uppercase tracking-[0.2em] text-emerald-300">QR do garcom</p>
              <h3 className="mt-2 text-2xl font-black">{waiterQr.waiterName}</h3>
              <p className="mt-2 break-all text-sm text-slate-300">{waiterQr.url}</p>
              <div className="mt-4 flex justify-center rounded-2xl bg-white p-4">
                <img src={waiterQr.dataUrl} alt={`QR ${waiterQr.waiterName}`} className="h-64 w-64 object-contain" />
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
