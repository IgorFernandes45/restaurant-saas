import './globals.css';
import { QueryProvider } from '@/components/query-provider';

export const metadata = {
  title: 'Restaurant SaaS V2',
  description: 'SaaS multi-tenant para restaurantes com onboarding, billing e operação em tempo real',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
