'use client';

import { ProductionBoard } from '@/components/production-board';

export default function KitchenPage() {
  return (
    <ProductionBoard
      sector="KITCHEN"
      endpoint="/production/kitchen"
      title="Painel da cozinha"
      subtitle="Pedidos enviados das comandas para a cozinha com atualizacao em tempo real."
      accentClassName="text-emerald-500"
      readyButtonClassName="bg-emerald-600"
      cardLabel="Ticket cozinha"
    />
  );
}

