'use client';

import Link from 'next/link';
import { usePlatformAuthGuard } from '@/hooks/use-platform-auth-guard';

export default function SaasPlansPage() {
  usePlatformAuthGuard();

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <div className="panel p-8">
        <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">SaaS</p>
        <h1 className="mt-3 text-4xl font-black">Modulo de planos desativado</h1>
        <p className="mt-3 text-slate-400">
          Este sistema foi simplificado para trabalhar apenas com cadastro e gestao de restaurantes.
        </p>
        <Link href="/saas/restaurants" className="btn-primary mt-6 inline-flex">
          Ir para restaurantes
        </Link>
      </div>
    </main>
  );
}
