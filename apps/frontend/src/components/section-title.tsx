export function SectionTitle({ eyebrow, title, description }: { eyebrow: string; title: string; description?: string }) {
  return (
    <div className="max-w-3xl">
      <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">{eyebrow}</p>
      <h2 className="mt-4 text-4xl font-black leading-tight">{title}</h2>
      {description && <p className="mt-4 text-lg text-slate-400">{description}</p>}
    </div>
  );
}
