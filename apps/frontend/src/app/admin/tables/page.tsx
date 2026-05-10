'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useRouter } from 'next/navigation';

type TableItem = {
  id: string;
  number: number;
  label?: string | null;
  isActive: boolean;
};

type TableQr = {
  tableId: string;
  number: number;
  url: string;
  dataUrl: string;
};

const initialForm = {
  id: '',
  number: 1,
  label: '',
  isActive: true,
};

export default function TablesAdminPage() {
  useAuthGuard();
  const router = useRouter();
  const [error, setError] = useState('');
  const [items, setItems] = useState<TableItem[]>([]);
  const [form, setForm] = useState(initialForm);
  const [selectedQr, setSelectedQr] = useState<TableQr | null>(null);
  const [loadingQrId, setLoadingQrId] = useState('');

  async function load() {
    const { data } = await api.get('/tables');
    setItems(data);
  }

  useEffect(() => {
    load();
  }, []);

  async function submit() {
    const payload = {
      number: Number(form.number),
      label: form.label || undefined,
      isActive: form.isActive,
    };

    if (form.id) {
      await api.patch(`/tables/${form.id}`, payload);
    } else {
      await api.post('/tables', payload);
    }

    setForm(initialForm);
    await load();
  }

  async function remove(id: string) {
    await api.delete(`/tables/${id}`);
    await load();
  }

  async function openQr(tableId: string) {
    setLoadingQrId(tableId);
    setError('');

    try {
      const { data } = await api.get(`/tables/${tableId}/qrcode`);
      setSelectedQr(data);
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao gerar QR da mesa';
      setError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setLoadingQrId('');
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <section className="panel p-6">
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Admin · CRUD</p>
          <h1 className="mt-2 text-4xl font-black">Mesas</h1>
          <p className="mt-2 text-slate-400">Gerencie numero da mesa, apelido interno e status.</p>

          <div className="mt-6 space-y-3">
            <label className="field block">
              <span className="field-title">Numero da mesa</span>
              <input className="input" type="number" value={form.number} onChange={(e) => setForm((p) => ({ ...p, number: Number(e.target.value) }))} placeholder="Numero da mesa" />
            </label>
            <label className="field block">
              <span className="field-title">Apelido interno</span>
              <input className="input" value={form.label} onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))} placeholder="Apelido interno" />
            </label>
            <div className="flex gap-3">
              <button className="btn-primary flex-1" onClick={submit}>{form.id ? 'Salvar' : 'Criar mesa'}</button>
              <button className="btn-secondary" onClick={() => setForm(initialForm)}>Limpar</button>
            </div>
          </div>
        </section>

        <section className="panel p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Operacao</p>
              <h2 className="text-2xl font-black">Mesas cadastradas</h2>
            </div>
            <span className="rounded-full bg-white/10 px-3 py-2 text-sm">{items.length} mesas</span>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => (
              <article key={item.id} className="rounded-3xl border border-white/10 bg-white/5 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm uppercase tracking-[0.2em] text-emerald-300">mesa</p>
                    <h3 className="mt-2 text-3xl font-black">{item.number}</h3>
                    <p className="mt-2 text-sm text-slate-400">{item.label || 'Sem apelido'}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs ${item.isActive ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/10 text-slate-400'}`}>{item.isActive ? 'ATIVA' : 'INATIVA'}</span>
                </div>

                <div className="mt-5 flex flex-wrap gap-3">
                  <button className="btn-secondary w-full sm:w-auto" onClick={() => setForm({ id: item.id, number: item.number, label: item.label || '', isActive: item.isActive })}>Editar</button>
                  <button className="btn-secondary w-full sm:w-auto" onClick={() => openQr(item.id)} disabled={loadingQrId === item.id}>
                    {loadingQrId === item.id ? 'Gerando...' : 'Gerar QR'}
                  </button>
                  <button className="w-full rounded-2xl border border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-700 sm:w-auto" onClick={() => remove(item.id)}>Desativar</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>

      {selectedQr ? (
        <section className="panel mt-6 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">qr da mesa</p>
              <h2 className="text-2xl font-black">Mesa {selectedQr.number}</h2>
            </div>
            <button className="btn-secondary" onClick={() => setSelectedQr(null)}>Fechar</button>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-[320px_1fr]">
            <div className="rounded-2xl bg-white p-4">
              <img src={selectedQr.dataUrl} alt={`QR da mesa ${selectedQr.number}`} className="h-72 w-72 object-contain" />
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <p className="text-sm text-slate-300">URL do cardapio da mesa:</p>
              <a className="mt-2 block break-all text-emerald-300" href={selectedQr.url} target="_blank" rel="noreferrer">
                {selectedQr.url}
              </a>
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}
