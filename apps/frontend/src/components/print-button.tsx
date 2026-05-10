"use client";

export function PrintButton({ label = 'Imprimir notinha' }: { label?: string }) {
  return (
    <button className="btn-secondary" onClick={() => window.print()}>
      {label}
    </button>
  );
}
