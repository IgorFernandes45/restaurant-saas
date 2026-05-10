'use client';

import { ProductionBoard } from '@/components/production-board';

export default function BarPage() {
  return (
    <ProductionBoard
      sector="BAR"
      endpoint="/production/bar"
      title="Painel do bar"
      subtitle="Pedidos enviados das comandas para o bar com atualizacao em tempo real."
      accentClassName="text-sky-500"
      readyButtonClassName="bg-sky-600"
      cardLabel="Ticket bar"
    />
  );
}

