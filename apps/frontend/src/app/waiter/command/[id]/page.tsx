import Link from 'next/link';

const items = [
  { id: '1', name: 'Hamburguer Artesanal', qty: 2, price: 28.9, notes: 'Sem cebola', status: 'PREPARING' },
  { id: '2', name: 'Batata Frita', qty: 1, price: 18.5, notes: 'Bem crocante', status: 'READY' },
  { id: '3', name: 'Refrigerante Lata', qty: 2, price: 7.5, status: 'DELIVERED' },
];

export default async function WaiterCommandPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const total = items.reduce((acc, item) => acc + item.price * item.qty, 0);
  const received = 41.2;
  const pending = total - received;

  return (
    <main className="min-h-screen bg-[#fff8f0] p-4 text-[#2f1f14]">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">garcom</p>
            <h1 className="text-3xl font-black md:text-4xl">Comanda #{id}</h1>
            <p className="mt-2 text-slate-400">Mesa 8 · aberta por Carlos Garcom · pronta para editar ou fechar.</p>
          </div>
          <Link href="/waiter" className="btn-secondary">Voltar</Link>
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="space-y-4">
            <div className="panel p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">itens da comanda</p>
                  <h2 className="text-2xl font-black">Edicao rapida</h2>
                </div>
                <button className="btn-primary">Adicionar item</button>
              </div>

              <div className="mt-4 space-y-3">
                {items.map((item) => (
                  <article key={item.id} className="rounded-[24px] border border-white/10 bg-white/5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-bold">{item.qty}x {item.name}</h3>
                        <p className="mt-1 text-sm text-slate-400">{item.notes || 'Sem observacoes'}</p>
                        <p className="mt-2 text-xs uppercase tracking-[0.15em] text-emerald-300">{item.status}</p>
                      </div>
                      <p className="text-lg font-black">R$ {(item.qty * item.price).toFixed(2)}</p>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button className="btn-secondary">Editar</button>
                      <button className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 font-semibold text-red-200">Cancelar item</button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          <aside className="space-y-4">
            <div className="panel p-5">
              <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">resumo rapido</p>
              <h2 className="text-2xl font-black">Fechamento</h2>
              <div className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between"><span>Total</span><span>R$ {total.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>Recebido parcial</span><span>R$ {received.toFixed(2)}</span></div>
                <div className="flex justify-between text-xl font-black"><span>Saldo pendente</span><span>R$ {pending.toFixed(2)}</span></div>
              </div>

              <div className="mt-5 space-y-3">
                <label className="field block">
                  <span className="field-title">Forma de pagamento</span>
                  <select className="input">
                    <option>Pix</option>
                    <option>Dinheiro</option>
                    <option>Cartao debito</option>
                    <option>Cartao credito</option>
                  </select>
                </label>
                <label className="field block">
                  <span className="field-title">Valor do fechamento</span>
                  <input className="input" placeholder="Valor" defaultValue={pending.toFixed(2)} />
                </label>
                <button className="btn-primary w-full">Registrar fechamento</button>
              </div>
            </div>

            <div className="panel p-5">
              <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">divisao</p>
              <h3 className="text-xl font-black">Sugestoes</h3>
              <div className="mt-4 grid gap-3">
                {[2,3,4].map((people) => (
                  <div key={people} className="rounded-[22px] border border-white/10 bg-white/5 p-4 flex justify-between">
                    <span>{people} pessoas</span>
                    <strong>R$ {(total / people).toFixed(2)}</strong>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
