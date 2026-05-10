export function MetricCard({ label, value, helper }: { label: string; value: string | number; helper?: string }) {
  return (
    <div className="panel p-6">
      <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">{label}</p>
      <p className="mt-3 text-4xl font-black">{value}</p>
      {helper && <p className="mt-2 text-sm text-slate-400">{helper}</p>}
    </div>
  );
}
