'use client';

import { useAuthGuard } from '@/hooks/use-auth-guard';

export default function OrdersAdminPage() {
  useAuthGuard();

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Admin</p>
          <h1 className="text-4xl font-black">Gestão de orders</h1>
        </div>
        <button className="btn-primary">Novo registro</button>
      </div>
      <div className="panel mt-8 overflow-hidden">
        <div className="grid grid-cols-4 gap-4 border-b border-white/10 px-5 py-4 text-sm text-slate-400">
          <span>Nome</span>
          <span>Status</span>
          <span>Tipo</span>
          <span>Ações</span>
        </div>
        <div className="grid grid-cols-4 gap-4 px-5 py-4 text-sm">
          <span>Exemplo orders</span>
          <span>Ativo</span>
          <span>Operacional</span>
          <span>Editar / Desativar</span>
        </div>
      </div>
    </main>
  );
}
