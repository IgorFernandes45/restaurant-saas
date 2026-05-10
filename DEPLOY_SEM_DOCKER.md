# Deploy Sem Docker (24h) - Ubuntu + systemd + Nginx

Este guia deixa o sistema rodando 24h em um servidor Linux sem Docker.

## 1) Preparar servidor

```bash
sudo apt update
sudo apt install -y nginx git curl
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

## 2) Publicar o projeto no servidor

```bash
sudo mkdir -p /var/www
cd /var/www
sudo git clone <URL_DO_REPOSITORIO> restaurant-saas
sudo chown -R $USER:$USER /var/www/restaurant-saas
cd /var/www/restaurant-saas
```

## 3) Criar `.env.production`

```bash
cp .env.production.example .env.production
nano .env.production
```

Campos obrigatorios:

- `DATABASE_URL` (Neon pooled)
- `DIRECT_URL` (Neon direct, sem `-pooler`)
- `REDIS_URL`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `JWT_PLATFORM_SECRET`
- `FRONTEND_PUBLIC_URL` (ex.: `https://app.seudominio.com`)
- `NEXT_PUBLIC_API_URL` (ex.: `https://api.seudominio.com/api`)
- `NEXT_PUBLIC_WS_URL` (ex.: `https://api.seudominio.com`)

## 4) Build e migracoes

```bash
cd /var/www/restaurant-saas
bash deploy/server/deploy-production.sh
```

Seed (somente primeira vez e APAGA dados existentes):

```bash
cd /var/www/restaurant-saas
RUN_SEED=1 bash deploy/server/seed-once.sh
```

## 5) Instalar servicos systemd

```bash
sudo cp deploy/systemd/restaurant-backend.service /etc/systemd/system/
sudo cp deploy/systemd/restaurant-frontend.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now restaurant-backend restaurant-frontend
sudo systemctl status restaurant-backend --no-pager
sudo systemctl status restaurant-frontend --no-pager
```

Logs:

```bash
journalctl -u restaurant-backend -f
journalctl -u restaurant-frontend -f
```

## 6) Configurar Nginx

1. Copie o template:

```bash
sudo cp deploy/nginx/restaurant-saas.conf.example /etc/nginx/sites-available/restaurant-saas.conf
```

2. Edite dominios:

```bash
sudo nano /etc/nginx/sites-available/restaurant-saas.conf
```

Troque:

- `APP_DOMAIN` por `app.seudominio.com`
- `API_DOMAIN` por `api.seudominio.com`

3. Ative o site:

```bash
sudo ln -s /etc/nginx/sites-available/restaurant-saas.conf /etc/nginx/sites-enabled/restaurant-saas.conf
sudo nginx -t
sudo systemctl reload nginx
```

## 7) SSL (Let's Encrypt)

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d app.seudominio.com -d api.seudominio.com
```

## 8) Validacao final

```bash
curl http://127.0.0.1:4000/api/health
curl -I https://app.seudominio.com
curl -I https://api.seudominio.com/api/health
```

## 9) Atualizacao de versao

```bash
cd /var/www/restaurant-saas
git pull
bash deploy/server/deploy-production.sh
sudo systemctl restart restaurant-backend restaurant-frontend
```
