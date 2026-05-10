'use client';

import { FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { usePlatformAuthGuard } from '@/hooks/use-platform-auth-guard';

const defaults = {
  restaurantName: 'Brasa Prime Steakhouse',
  contactEmail: 'contato@brasaprime.com',
  contactPhone: '11988887777',
  adminName: 'Marina Gestora',
  adminEmail: 'marina@brasaprime.com',
  adminPassword: '123456',
  tableCount: 16,
  primaryColor: '#16a34a',
};

export default function GetStartedPage() {
  usePlatformAuthGuard();

  const [form, setForm] = useState(defaults);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    const response = await api.post('/saas/onboarding', form);
    setResult(response.data);
    setLoading(false);
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <div className="grid gap-8 lg:grid-cols-[1fr_0.9fr]">
        <section>
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Onboarding SaaS</p>
          <h1 className="mt-4 text-5xl font-black">Cadastre um novo restaurante em minutos</h1>
          <p className="mt-4 max-w-2xl text-lg text-slate-400">
            Este fluxo cria tenant, admin inicial, mesas com QR e menu inicial.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 grid gap-4 panel p-6">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="field">
                <span className="field-title">Nome do restaurante</span>
                <input
                  className="input"
                  value={form.restaurantName}
                  onChange={(e) => setForm({ ...form, restaurantName: e.target.value })}
                  placeholder="Nome do restaurante"
                />
              </label>
              <label className="field">
                <span className="field-title">E-mail comercial</span>
                <input
                  className="input"
                  value={form.contactEmail}
                  onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                  placeholder="E-mail comercial"
                />
              </label>
              <label className="field">
                <span className="field-title">Telefone comercial</span>
                <input
                  className="input"
                  value={form.contactPhone}
                  onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                  placeholder="Telefone"
                />
              </label>
              <label className="field">
                <span className="field-title">Nome do admin</span>
                <input
                  className="input"
                  value={form.adminName}
                  onChange={(e) => setForm({ ...form, adminName: e.target.value })}
                  placeholder="Nome do admin"
                />
              </label>
              <label className="field">
                <span className="field-title">E-mail do admin</span>
                <input
                  className="input"
                  value={form.adminEmail}
                  onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                  placeholder="E-mail do admin"
                />
              </label>
              <label className="field">
                <span className="field-title">Senha do admin</span>
                <input
                  className="input"
                  type="password"
                  value={form.adminPassword}
                  onChange={(e) => setForm({ ...form, adminPassword: e.target.value })}
                  placeholder="Senha do admin"
                />
              </label>
              <label className="field">
                <span className="field-title">Quantidade de mesas</span>
                <input
                  className="input"
                  value={String(form.tableCount)}
                  onChange={(e) => setForm({ ...form, tableCount: Number(e.target.value) })}
                  placeholder="Qtd. de mesas"
                />
              </label>
              <label className="field">
                <span className="field-title">Cor principal</span>
                <input
                  className="input"
                  value={form.primaryColor}
                  onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                  placeholder="#16a34a"
                />
              </label>
            </div>
            <button className="btn-primary w-full">{loading ? 'Criando...' : 'Criar restaurante agora'}</button>
          </form>
        </section>

        <aside className="panel p-6">
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Resultado</p>
          {result ? (
            <div className="mt-4 space-y-4 text-sm text-slate-300">
              <div className="panel-soft p-4">
                <p className="font-semibold">Tenant criado</p>
                <p className="mt-2">{result.restaurant.name}</p>
                <p className="text-slate-400">Slug: {result.restaurant.slug}</p>
              </div>

              <div className="panel-soft p-4">
                <p className="font-semibold">Admin criado</p>
                <p className="mt-2">{result.adminUser.name}</p>
                <p className="text-slate-400">{result.adminUser.email}</p>
              </div>

              <div className="panel-soft p-4">
                <p className="font-semibold">Preview</p>
                <a href={result.menuPreviewUrl} className="mt-2 block text-emerald-300">
                  {result.menuPreviewUrl}
                </a>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-3xl border border-dashed border-white/10 p-8 text-slate-400">
              Apos enviar o formulario, aqui aparece a resposta do onboarding com slug, admin e preview do menu.
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
