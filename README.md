# Restaurant SaaS

Monorepo com:
- `apps/backend` (NestJS + Prisma)
- `apps/frontend` (Next.js)
- `apps/print-agent` (conector de impressao local)

## Ambiente local

1. Instale dependencias na raiz:

```bash
npm install
```

2. Configure variaveis:
- `apps/backend/.env`
- `apps/frontend/.env.local`

3. Rode o sistema:

```bash
npm run dev
```

## Producao

Guias disponiveis:

- [DEPLOY_PRODUCAO.md](./DEPLOY_PRODUCAO.md) (com Docker)
- [DEPLOY_SEM_DOCKER.md](./DEPLOY_SEM_DOCKER.md) (sem Docker, 24h com systemd + Nginx)

## Credenciais demo do seed

- SaaS owner: `owner@saas.com` / `123456`
- Restaurante demo: `restaurante-demo` + `admin@demo.com` / `123456`
- Segundo restaurante: `bistro-bravo` + `admin@bravo.com` / `123456`
