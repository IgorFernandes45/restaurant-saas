"use client";

import { useEffect, useRef, useState } from 'react';

type Props = {
  onScan: (decodedText: string) => void;
};

export function QrScanner({ onScan }: Props) {
  const readerRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let scanner: any;
    let mounted = true;

    async function start() {
      try {
        const mod = await import('html5-qrcode');
        if (!mounted || !readerRef.current) return;

        scanner = new mod.Html5Qrcode(readerRef.current.id);
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText: string) => {
            onScan(decodedText);
            scanner?.stop().catch(() => undefined);
          },
          () => undefined,
        );
      } catch (err: any) {
        setError(err?.message ?? 'Não foi possível iniciar a câmera.');
      }
    }

    start();

    return () => {
      mounted = false;
      if (scanner) {
        scanner.stop().catch(() => undefined);
      }
    };
  }, [onScan]);

  return (
    <div className="space-y-3">
      <div id="qr-reader" ref={readerRef} className="overflow-hidden rounded-3xl border border-white/10 bg-black/40 p-2" />
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      {!error ? <p className="text-sm text-slate-400">Aponte a câmera para o QR da mesa. O sistema abrirá a comanda automaticamente.</p> : null}
    </div>
  );
}
