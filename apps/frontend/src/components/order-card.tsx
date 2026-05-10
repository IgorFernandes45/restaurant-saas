import { Order } from '@/types';

export function OrderCard({ order }: { order: Order }) {
  return (
    <article className="rounded-3xl border border-[#f1dfd2] bg-white p-4 shadow-[0_8px_24px_rgba(85,52,32,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-[#d9480f]">Comanda {order.commandNumber ?? '--'}</p>
          <h3 className="text-2xl font-black text-[#2f1f14]">Pedido #{order.code}</h3>
          <p className="mt-1 text-sm text-[#7b5f4d]">
            Mesa {order.table?.number ?? '-'} · Lancado por {order.createdByUserName ?? 'Sistema'}
          </p>
        </div>
        <span className="rounded-full border border-[#ffd7c2] bg-[#fff1e6] px-3 py-1 text-sm font-semibold text-[#a1431f]">
          {order.status}
        </span>
      </div>
      <div className="mt-4 space-y-2">
        {order.items.map((item) => (
          <div key={item.id} className="rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold text-[#2f1f14]">
                {item.quantity}x {item.productName}
              </p>
              <span className="text-xs text-[#7b5f4d]">{item.status}</span>
            </div>
            {item.notes ? <p className="mt-1 text-sm text-[#9a4e2a]">Obs: {item.notes}</p> : null}
          </div>
        ))}
      </div>
    </article>
  );
}
