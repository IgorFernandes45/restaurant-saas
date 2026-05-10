export function FeaturePill({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border border-[#f1dfd2] bg-white px-4 py-2 text-sm text-[#6a4631]">
      {children}
    </span>
  );
}
