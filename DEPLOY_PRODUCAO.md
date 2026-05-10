# Deploy de Produção (SaaS Online)

Este guia sobe o sistema com frontend + backend em containers e banco/cache gerenciados.

## 1) Pré-requisitos

- Docker e Docker Compose instalados no servidor
- PostgreSQL gerenciado (RDS, Supabase, Neon, etc.)
- Redis gerenciado (ElastiCache, Upstash, etc.)
- Domínio com HTTPS para frontend e backend

## 2) Variáveis de produção

1. Copie o arquivo de exemplo:

```bash
cp .env.production.example .env.production
```

2. Preencha os valores reais em `.env.production`.
   - `DATABASE_URL`: URL pooled (host com `-pooler`) para runtime
   - `DIRECT_URL`: URL direta (sem `-pooler`) para migrações Prisma

## 3) Build e subida

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml build
docker compose --env-file .env.production -f docker-compose.prod.yml up -d
```

## 4) Migração de banco

As migrações já rodam no start do backend (`prisma migrate deploy`).

Para validar manualmente:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml logs backend
```

## 5) Seed (executar somente 1 vez)

Depois que o backend subir, rode seed apenas no primeiro provisionamento:

ATENCAO: o seed atual limpa dados existentes e recria dados demo.

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec backend npx ts-node prisma/seed.ts
```

## 6) Validação

- Health backend: `https://api.seudominio.com/api/health`
- Frontend: `https://app.seudominio.com`

## 7) Atualização de versão

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml pull
docker compose --env-file .env.production -f docker-compose.prod.yml build --no-cache
docker compose --env-file .env.production -f docker-compose.prod.yml up -d
```

## 8) Print Agent (no PC do restaurante)

No computador do restaurante:

1. Copie `apps/print-agent/config.example.json` para `config.json`
2. Preencha `apiUrl`, `restaurantSlug` e `pairingCode`
3. Rode `apps/print-agent/start-agent.cmd`

No primeiro start ele troca o `pairingCode` por token automaticamente.
