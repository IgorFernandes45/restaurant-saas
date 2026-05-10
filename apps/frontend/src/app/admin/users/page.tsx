'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useRouter } from 'next/navigation';

type UserItem = {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'WAITER' | 'KITCHEN' | 'BARMAN';
  isActive: boolean;
};

const initialForm = {
  id: '',
  name: '',
  email: '',
  password: '',
  role: 'WAITER',
  isActive: true,
};

export default function UsersAdminPage() {
  useAuthGuard();
  const router = useRouter();
  const [error, setError] = useState('');
  const [items, setItems] = useState<UserItem[]>([]);
  const [form, setForm] = useState(initialForm);

  async function load() {
    const { data } = await api.get('/users');
    setItems(data);
  }

  useEffect(() => {
    load();
  }, []);

  async function submit() {
    if (form.id) {
      await api.patch(`/users/${form.id}`, {
        name: form.name,
        role: form.role,
        isActive: form.isActive,
      });
    } else {
      await api.post('/users', {
        name: form.name,
        email: form.email,
        password: form.password,
        role: form.role,
      });
    }

    setForm(initialForm);
    await load();
  }

  async function remove(id: string) {
    await api.delete(`/users/${id}`);
    await load();
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <section className="panel p-6">
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Admin · CRUD</p>
          <h1 className="mt-2 text-4xl font-black">Usuarios</h1>
          <p className="mt-2 text-slate-400">Cadastre garcons, cozinha, bar e admins com um painel simples.</p>

          <div className="mt-6 space-y-3">
            <label className="field block">
              <span className="field-title">Nome</span>
              <input className="input" placeholder="Nome" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
            </label>
            <label className="field block">
              <span className="field-title">E-mail</span>
              <input className="input" placeholder="Email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} />
            </label>
            {!form.id ? (
              <label className="field block">
                <span className="field-title">Senha inicial</span>
                <input className="input" type="password" placeholder="Senha inicial" value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} />
              </label>
            ) : null}
            <label className="field block">
              <span className="field-title">Perfil</span>
              <select className="input" value={form.role} onChange={(e) => setForm((p) => ({ ...p, role: e.target.value as UserItem['role'] }))}>
                <option value="ADMIN">Admin</option>
                <option value="WAITER">Garcom</option>
                <option value="KITCHEN">Cozinha</option>
                <option value="BARMAN">Barman</option>
              </select>
            </label>

            <div className="flex gap-3">
              <button className="btn-primary flex-1" onClick={submit}>{form.id ? 'Salvar' : 'Criar usuario'}</button>
              <button className="btn-secondary" onClick={() => setForm(initialForm)}>Limpar</button>
            </div>
          </div>
        </section>

        <section className="panel p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Equipe</p>
              <h2 className="text-2xl font-black">Usuarios cadastrados</h2>
            </div>
            <span className="rounded-full bg-white/10 px-3 py-2 text-sm">{items.length} usuarios</span>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {items.map((item) => (
              <article key={item.id} className="rounded-3xl border border-white/10 bg-white/5 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-bold">{item.name}</h3>
                    <p className="mt-2 text-sm text-slate-400">{item.email}</p>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs text-emerald-300">{item.role}</span>
                </div>

                <div className="mt-5 flex gap-3">
                  <button className="btn-secondary" onClick={() => setForm({ id: item.id, name: item.name, email: item.email, password: '', role: item.role, isActive: item.isActive })}>Editar</button>
                  <button className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 font-semibold text-red-200" onClick={() => remove(item.id)}>Desativar</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
