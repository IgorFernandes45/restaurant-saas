'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { loginRequest, platformLoginRequest } from '@/lib/api';

function getErrorMessage(err: unknown, fallback: string) {
  const message =
    (err as any)?.response?.data?.message ||
    (err as any)?.message ||
    fallback;

  return Array.isArray(message) ? message.join(', ') : String(message);
}

export default function LoginPage() {
  const router = useRouter();

  const [tenant, setTenant] = useState({
    restaurantSlug: 'restaurante-demo',
    email: 'admin@demo.com',
    password: '123456',
  });
  const [platform, setPlatform] = useState({
    email: 'owner@saas.com',
    password: '123456',
  });
  const [tenantLoading, setTenantLoading] = useState(false);
  const [platformLoading, setPlatformLoading] = useState(false);
  const [tenantError, setTenantError] = useState('');
  const [platformError, setPlatformError] = useState('');

  async function handleTenantSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTenantError('');
    setTenantLoading(true);

    try {
      const data = await loginRequest(tenant);
      const normalizedUser = data?.user
        ? { ...data.user, id: data.user.id ?? data.user.sub ?? null }
        : null;
      localStorage.setItem('token', data.accessToken);
      localStorage.setItem('refreshToken', data.refreshToken);
      localStorage.setItem('user', JSON.stringify(normalizedUser ?? data.user));
      localStorage.setItem('restaurant', JSON.stringify(data.restaurant));
      const role = normalizedUser?.role ?? data?.user?.role;
      if (role === 'WAITER') {
        router.push('/waiter/scan');
      } else if (role === 'KITCHEN') {
        router.push('/kitchen');
      } else if (role === 'BARMAN') {
        router.push('/bar');
      } else {
        router.push('/admin/dashboard');
      }
    } catch (err) {
      setTenantError(getErrorMessage(err, 'Erro ao fazer login do restaurante.'));
    } finally {
      setTenantLoading(false);
    }
  }

  async function handlePlatformSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPlatformError('');
    setPlatformLoading(true);

    try {
      const data = await platformLoginRequest(platform);
      localStorage.setItem('platformToken', data.accessToken);
      localStorage.setItem('platformUser', JSON.stringify(data.user));
      router.push('/saas/dashboard');
    } catch (err) {
      setPlatformError(getErrorMessage(err, 'Erro ao fazer login global.'));
    } finally {
      setPlatformLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#fff8f0] px-4 py-10 text-[#2f1f14]">
      <div className="mx-auto max-w-6xl">
        <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">acesso ao sistema</p>
        <h1 className="mt-3 text-4xl font-black md:text-5xl">Escolha o tipo de login</h1>
        <p className="mt-3 max-w-3xl text-slate-400">
          Login global gerencia todos os restaurantes. Login do restaurante opera apenas o restaurante logado.
        </p>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <section className="rounded-[32px] border border-[#f1dfd2] bg-white p-8 shadow-[0_10px_28px_rgba(85,52,32,0.07)]">
            <p className="text-sm uppercase tracking-[0.2em] text-emerald-300">login restaurante</p>
            <h2 className="mt-2 text-3xl font-black">Painel do restaurante</h2>
            <p className="mt-2 text-sm text-slate-400">Acesso administrativo do tenant (comandas, mesas, cardapio, cozinha e bar).</p>

            <form onSubmit={handleTenantSubmit} className="mt-6 space-y-4">
              <label className="field block">
                <span className="field-title">Slug do restaurante</span>
                <input
                  type="text"
                  value={tenant.restaurantSlug}
                  onChange={(event) => setTenant((prev) => ({ ...prev, restaurantSlug: event.target.value }))}
                  placeholder="Slug do restaurante"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 outline-none"
                />
              </label>
              <label className="field block">
                <span className="field-title">E-mail</span>
                <input
                  type="email"
                  value={tenant.email}
                  onChange={(event) => setTenant((prev) => ({ ...prev, email: event.target.value }))}
                  placeholder="E-mail"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 outline-none"
                />
              </label>
              <label className="field block">
                <span className="field-title">Senha</span>
                <input
                  type="password"
                  value={tenant.password}
                  onChange={(event) => setTenant((prev) => ({ ...prev, password: event.target.value }))}
                  placeholder="Senha"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={tenantLoading}
                className="w-full rounded-2xl bg-emerald-500 px-5 py-3 text-lg font-bold text-black disabled:opacity-70"
              >
                {tenantLoading ? 'Entrando...' : 'Entrar no restaurante'}
              </button>
            </form>

            {tenantError ? <p className="mt-4 text-sm text-rose-300">{tenantError}</p> : null}
          </section>

          <section className="rounded-[32px] border border-[#f1dfd2] bg-white p-8 shadow-[0_10px_28px_rgba(85,52,32,0.07)]">
            <p className="text-sm uppercase tracking-[0.2em] text-cyan-300">login global</p>
            <h2 className="mt-2 text-3xl font-black">Painel SaaS</h2>
            <p className="mt-2 text-sm text-slate-400">Visao completa da plataforma com todos os restaurantes.</p>

            <form onSubmit={handlePlatformSubmit} className="mt-6 space-y-4">
              <label className="field block">
                <span className="field-title">E-mail global</span>
                <input
                  type="email"
                  value={platform.email}
                  onChange={(event) => setPlatform((prev) => ({ ...prev, email: event.target.value }))}
                  placeholder="E-mail global"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 outline-none"
                />
              </label>
              <label className="field block">
                <span className="field-title">Senha global</span>
                <input
                  type="password"
                  value={platform.password}
                  onChange={(event) => setPlatform((prev) => ({ ...prev, password: event.target.value }))}
                  placeholder="Senha global"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={platformLoading}
                className="w-full rounded-2xl bg-cyan-400 px-5 py-3 text-lg font-bold text-black disabled:opacity-70"
              >
                {platformLoading ? 'Entrando...' : 'Entrar no SaaS'}
              </button>
            </form>

            {platformError ? <p className="mt-4 text-sm text-rose-300">{platformError}</p> : null}
          </section>
        </div>
      </div>
    </main>
  );
}
